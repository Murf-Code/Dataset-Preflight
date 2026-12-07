import {adapter,evaluate,rng,LEVELS,summarize} from './probe-math.js';
import {optimizerState,evalSeed,selectAnchors} from './probe-calibration.js';
import {connectProbe} from './probe-runtime.js';
import {yieldBrowser} from './mirage-scheduler.js';
import {LossWatch} from './probe-loss-watch.js';
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const ident=r=>({image:r.path,sha256:r.imageHash,caption_sha256:r.captionHash});
function shuffle(a,seed){const b=[...a],r=rng(seed);for(let i=b.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[b[i],b[j]]=[b[j],b[i]]}return b}
export function draw(seed,index,epoch,extra=0){const block=Math.floor((epoch-1)/40),p=shuffle(Array.from({length:40},(_,i)=>i),(seed^Math.imul(index+1,0x9e3779b9)^Math.imul(block+1,0x85ebca6b))>>>0),bin=p[(epoch-1)%40];return {t:(bin+.5)/40,seed:(seed^0x6fab3412^Math.imul(index+1,0x45d9f3b)^Math.imul(epoch,0x9e3779b9)^Math.imul(extra,0x85ebca6b))>>>0}}
// Scale the raw loss gradient BEFORE clipping and optimizer moments, like Fizgig.
// Not an LR multiplication after Adam normalization.
export function weightedUpdate(sample,w,state,lr,mult,optimizer='adamw'){
 const g=evaluate(sample,w,true),raw=Math.hypot(...g.ga,...g.gb),weighted=raw*mult,scale=Math.min(1,1/Math.max(weighted,1e-12));if(!Number.isFinite(weighted)||mult<=0)throw Error('Invalid weighted gradient');
 state.n++;
 for(const [name,grad,m,v] of [['a',g.ga,state.ma,state.va],['b',g.gb,state.mb,state.vb]])for(let i=0;i<grad.length;i++){const d=grad[i]*mult*scale;let delta=d;if(optimizer==='adamw'){m[i]=.9*m[i]+.1*d;v[i]=.999*v[i]+.001*d*d;delta=(m[i]/(1-.9**state.n))/(Math.sqrt(v[i]/(1-.999**state.n))+1e-8)}w[name][i]-=lr*delta;if(!Number.isFinite(w[name][i]))throw Error('Nonfinite adapter weight')}
 return {loss:g.loss,gradient_norm:raw,weighted_gradient_norm:weighted,clip_scale:scale,multiplier:mult}
}
export function epochPlan(all,retained,epoch,seed){
 const order=shuffle(all,(seed^Math.imul(epoch,0x9e3779b9))>>>0),keep=new Set(retained.map(r=>r.id)),active=order.filter(r=>keep.has(r.id));if(!active.length)throw Error('No retained training images');
 // Same number of optimizer updates. Preserve retained-image order and original draws;
 // replace omitted slots with cyclic retained images using distinct extra draws.
 let j=0;const extra=new Map();return order.map(r=>{if(keep.has(r.id))return {row:r,extra:0};const x=active[j++%active.length],n=(extra.get(x.id)??0)+1;extra.set(x.id,n);return {row:x,extra:n}})
}
export async function runShared({rows,pool,getFile,signal,status,onRecord,onProgress=()=>{},report,seed=42,seeds=4,steps=32,lr=.001,optimizer='adamw',connect=connectProbe,yieldFn=yieldBrowser}){
 const start=performance.now(),encoded=new Map(),evalBanks=new Map(),cache=new Map(),calls={image:0,text:0,denoiser:0,optimizer:0,cache_hits:0};let engine,cacheBytes=0;const cap=96*1024*1024;report.calls=calls;report.arms={};report.records=[];
 const predict=async(e,t,s)=>{signal.throwIfAborted();calls.denoiser++;const v=await engine.predict(e.image,e.text,t,s);await yieldFn();return v};
 try{
 if(![32,64,128].includes(steps)||!Number.isFinite(lr)||lr<=0||lr>.1||!['adamw','sgd'].includes(optimizer)||![1,2,4,8,16].includes(seeds))throw Error('Invalid shared training settings');
 const anchors=selectAnchors(pool,rows,seed);if(rows.length<4)throw Error('At least four training images required');if(!anchors.length)throw Error('Reserve validation images: select fewer than the imported pool (42 of 50 recommended)');
 report.validation=anchors.map(ident);report.protocol={source:'Fizgig 926d50f8 PerImageLossWatch',epochs:steps,buckets:40,train_draw:'per-image permuted 40-bin cycles; independent noise per epoch',watch:'raw pre-update velocity MSE, cumulative bucket means, exact Fizgig default thresholds',holdout:'fixed separate images; fingerprint exclusion as available',optimizer,weight_decay:0,clip_norm:1,matched_updates:rows.length*steps,cache_limit_bytes:cap,selection:'final baseline confirmed stuck only; no automatic dataset edits'};
 engine=await connect(status,signal);report.model=engine.manifest;
 const all=[...rows,...anchors];for(let i=0;i<all.length;i++){const r=all[i];signal.throwIfAborted();status('Encoding '+(i+1)+' / '+all.length);calls.image++;const image=await engine.encodeImage(getFile(r.id));calls.text++;const text=await engine.encodeText(r.caption);encoded.set(r.id,{image,text})}
 // A fixed independent validation bank, never used for updates or verdicts.
 for(const r of anchors){status('Preparing validation · '+r.path);const bank=[];for(const t of LEVELS)for(let j=0;j<seeds;j++)bank.push(await predict(encoded.get(r.id),t,evalSeed(seed,j,2)));evalBanks.set(r.id,bank)}
 const indices=new Map(rows.map((r,i)=>[r.id,i]));
 const trainSample=async(r,ep,extra)=>{const i=indices.get(r.id),k=i+':'+ep+':'+extra;if(cache.has(k)){calls.cache_hits++;return cache.get(k)}const d=draw(seed,i,ep,extra),s=await predict(encoded.get(r.id),d.t,d.seed),bytes=s.velocity.byteLength+s.features.byteLength+s.target.byteLength;if(cacheBytes+bytes<=cap){cache.set(k,s);cacheBytes+=bytes}return s};
 const validate=w=>anchors.map(r=>({...ident(r),...summarize(evalBanks.get(r.id),w)}));
 const runArm=async(name,retained,adaptive)=>{
  const w=adapter(seed),state=optimizerState(w),watch=new LossWatch(),arm={name,adaptive,retained:retained.map(ident),removed:rows.filter(r=>!retained.some(x=>x.id===r.id)).map(ident),epochs:[],history:Object.fromEntries(rows.map(r=>[r.id,[]])),updates:0,complete:false};report.arms[name]=arm;
  const initial=validate(w);arm.validation=[{epoch:0,mean:avg(initial.map(x=>x.mean)),images:initial}];
  for(let ep=1;ep<=steps;ep++){
   signal.throwIfAborted();const plan=epochPlan(rows,retained,ep,seed),raw=[],weighted=[];
   for(let j=0;j<plan.length;j++){signal.throwIfAborted();const {row:r,extra}=plan[j],s=await trainSample(r,ep,extra),mult=adaptive?watch.multiplier(r.id):1,g=weightedUpdate(s,w,state,lr,mult,optimizer);watch.observe(r.id,ep,s.t,g.loss);raw.push(g.loss);weighted.push(g.loss*mult);arm.updates++;calls.optimizer++;if(j===0||j%8===0)status(name+' · epoch '+ep+' / '+steps+' · image '+(j+1)+' / '+plan.length);await yieldFn()}
   const verdicts=watch.boundary(ep);for(const r of retained){const own=watch.records.filter(x=>x.key===r.id&&x.epoch===ep),s=verdicts[r.id];arm.history[r.id].push({epoch:ep,raw_loss:avg(own.map(x=>x.loss)),observations:own.map(x=>({bucket:x.b,loss:x.loss})),...(s??{verdict:'warmup',multiplier:1})})}
   arm.epochs.push({epoch:ep,mean_raw_loss:avg(raw),mean_weighted_loss:avg(weighted),verdict_counts:Object.values(verdicts).reduce((a,s)=>(a[s.verdict]=(a[s.verdict]??0)+1,a),{})});
   if(ep%4===0||ep===steps){status(name+' · validation epoch '+ep);const v=validate(w);arm.validation.push({epoch:ep,mean:avg(v.map(x=>x.mean)),images:v})}onProgress(name,ep,steps);await yieldFn()
  }
  arm.complete=true;arm.final_verdicts=watch.latest;arm.final_validation=arm.validation.at(-1).mean;return arm
 };
 const baseline=await runArm('baseline',rows,false);const stuck=rows.filter(r=>baseline.final_verdicts[r.id]?.verdict==='stuck');report.confirmed_stuck=stuck.map(ident);
 await runArm('adaptive',rows,true);
 if(stuck.length&&stuck.length<rows.length){const blocked=new Set(stuck.map(r=>r.id)),random=shuffle(rows,seed^0x8f23a1).slice(0,stuck.length),randomIds=new Set(random.map(r=>r.id));await runArm('filtered',rows.filter(r=>!blocked.has(r.id)),false);await runArm('random',rows.filter(r=>!randomIds.has(r.id)),false)}
 else{report.arms.filtered={status:'skipped',reason:'No nonempty confirmed-stuck removal contrast'};report.arms.random={status:'skipped',reason:'No matched removal count'}}
 for(const r of rows){const history=baseline.history[r.id],last=history.at(-1),ah=report.arms.adaptive.history[r.id],first=avg(history.slice(0,3).map(x=>x.raw_loss)),end=avg(history.slice(-5).map(x=>x.raw_loss)),v={...ident(r),status:'measured',caption_tokens:encoded.get(r.id).text.token_count,caption_truncated:encoded.get(r.id).text.truncated,probe_preview:encoded.get(r.id).image.preview,baseline_loss:first,final_loss:end,loss_reduction:first-end,relative_reduction:first>0?(first-end)/first:null,verdict:last.verdict,mean_residual:last.mean_residual,adaptive_verdict:ah.at(-1).verdict,adaptive_multiplier:ah.at(-1).multiplier,epoch_history:history,adaptive_history:ah};report.records.push(v);onRecord(v)}
 report.complete=true;
 }catch(e){report.error=String(e?.message??e);report.complete=false}finally{report.cache_bytes=cacheBytes;try{await engine?.close()}catch(e){report.cleanup_error=String(e)}report.wall_ms=Math.round(performance.now()-start);report.finished_utc=new Date().toISOString()}return report
}
