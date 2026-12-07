// Experiment 8B: paired calibration of the same frozen-feature adapter used in 8A.
import {LEVELS,CHANNELS,FEATURES,RANK,PIXELS,rng,adapter,evaluate,summarize,cleanCaption} from './probe-math.js';
import {connectProbe} from './probe-runtime.js';
import {chooseImages} from './mirage-gauntlet.js';
import {distance} from './review.js';
import {yieldBrowser} from './mirage-scheduler.js';
const key=r=>r.path+'\0'+r.imageHash+'\0'+r.captionHash;
const recordKey=r=>r.image+'\0'+r.sha256+'\0'+r.caption_sha256;
const ident=r=>({image:r.path,sha256:r.imageHash,caption_sha256:r.captionHash});
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const norm=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0));
const checkpoints=[1,4,8,16,32,64,128];
export const SWEEP=[{optimizer:'sgd',lr:0},{optimizer:'sgd',lr:.01},{optimizer:'sgd',lr:.03},{optimizer:'sgd',lr:.1},{optimizer:'sgd',lr:.3},{optimizer:'adamw',lr:.001},{optimizer:'adamw',lr:.003}];
export function balancedSchedule(steps,seed=42,rotation=0){
 if(!Number.isInteger(steps)||steps<0||steps>128)throw Error('Invalid calibration update count');
 const random=rng(seed),out=[];while(out.length+5<=steps){const p=[...LEVELS];for(let i=4;i>0;i--){const j=Math.floor(random()*(i+1));[p[i],p[j]]=[p[j],p[i]]}out.push(...p)}
 const tail=LEVELS.map((_,i)=>LEVELS[(i+rotation)%5]).slice(0,steps-out.length);for(let i=tail.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[tail[i],tail[j]]=[tail[j],tail[i]]}return out.concat(tail)
}
export const evalSeed=(seed,j,bank=0)=>(seed^(bank===0?0x11f234:bank===1?0xf743d2:0x49cb78)^Math.imul(j+1,0x9e3779b9))>>>0;
export const trainSeed=(seed,j)=>(seed^0xc472219^Math.imul(j+1,0x85ebca6b))>>>0;
function shuffle(rows,seed){const a=[...rows].sort((x,y)=>x.path.localeCompare(y.path)),r=rng(seed);for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function duplicate(a,b){return a.imageHash===b.imageHash||!!(a.finger&&b.finger&&distance(a.finger,b.finger)<=4)}
export function calibrationSelection(pool,seed,n,prior){
 if(!n)return [];if(n>=pool.length)return chooseImages(pool,seed,n);
 const old=new Map((prior?.records??[]).filter(r=>r.status==='measured').map(r=>[recordKey(r),r])),ordered=shuffle(pool,seed).map((row,i)=>({row,i,r:old.get(key(row))}));
 // Seeded stratification on actual 8A loss and truncation if present, not labels.
 if(ordered.filter(x=>x.r).length<Math.min(n,pool.length))return chooseImages(pool,seed,n);
 const bins=[[],[]];for(const x of ordered)bins[x.r?.caption_truncated?1:0].push(x);for(const b of bins)b.sort((a,b)=>(a.r?.baseline_loss??Infinity)-(b.r?.baseline_loss??Infinity)||a.i-b.i);
 const result=[];const quotas=bins.map(b=>Math.min(b.length,Math.floor(n*b.length/pool.length)));while(quotas[0]+quotas[1]<n){const i=[0,1].sort((a,b)=>(bins[b].length-quotas[b])-(bins[a].length-quotas[a]))[0];quotas[i]++}
 for(let i=0;i<2;i++)for(let j=0;j<quotas[i];j++)result.push(bins[i][Math.floor((j+.5)*bins[i].length/quotas[i])].row);return result.sort((a,b)=>a.path.localeCompare(b.path))
}
export function selectAnchors(pool,rows,seed){
 const rest=pool.filter(r=>!rows.some(x=>x.id===r.id||duplicate(x,r))),out=[];if(!rest.length)return out;
 for(const a of shuffle(rest,seed^0x153482)){if(!out.some(x=>duplicate(x,a)))out.push(a);if(out.length===8)break}return out
}
export function pickShuffle(row,pool,encoded,seed){
 const e=encoded.get(row.id);if(!e)return null;const candidates=pool.filter(x=>x.id!==row.id&&!duplicate(x,row)&&encoded.has(x.id)&&cleanCaption(x.caption)&&cleanCaption(x.caption)!==cleanCaption(row.caption));
 if(!candidates.length)return null;const order=shuffle(candidates,seed);return order.sort((a,b)=>Math.abs(encoded.get(a.id).text.token_count-e.text.token_count)-Math.abs(encoded.get(b.id).text.token_count-e.text.token_count))[0]
}
export function optimizerState(w){return {n:0,ma:new Float64Array(w.a.length),va:new Float64Array(w.a.length),mb:new Float64Array(w.b.length),vb:new Float64Array(w.b.length)}}
export function update(sample,w,arm,state){
 const g=evaluate(sample,w,true),na=norm(g.ga),nb=norm(g.gb),total=Math.hypot(na,nb),scale=Math.min(1,1/Math.max(total,1e-12));if(!Number.isFinite(total))throw Error('Nonfinite gradient');
 if(!['sgd','adamw'].includes(arm.optimizer)||!Number.isFinite(arm.lr)||arm.lr<0||arm.lr>.3)throw Error('Invalid optimizer configuration');
 state.n++;for(const [name,grad,m,v] of [['a',g.ga,state.ma,state.va],['b',g.gb,state.mb,state.vb]])for(let i=0;i<grad.length;i++){const d=grad[i]*scale;let delta=d;if(arm.optimizer==='adamw'){m[i]=.9*m[i]+.1*d;v[i]=.999*v[i]+.001*d*d;delta=(m[i]/(1-.9**state.n))/(Math.sqrt(v[i]/(1-.999**state.n))+1e-8)}w[name][i]-=arm.lr*delta;if(!Number.isFinite(w[name][i]))throw Error('Nonfinite adapter weight')}
 return {loss:g.loss,gradient_norm:total,gradient_a:na,gradient_b:nb,clip_scale:scale}
}
export function movement(w,initial,bank){
 let matrix=0;const ba=new Float64Array(CHANNELS*FEATURES);for(let c=0;c<CHANNELS;c++)for(let k=0;k<FEATURES;k++){let v=0;for(let r=0;r<RANK;r++)v+=w.b[c*RANK+r]*w.a[r*FEATURES+k];ba[c*FEATURES+k]=v;matrix+=v*v}
 let sq=0,count=0;for(const s of bank)for(let c=0;c<CHANNELS;c++)for(let p=0;p<PIXELS;p++){let v=0;for(let k=0;k<FEATURES;k++)v+=ba[c*FEATURES+k]*s.features[k*PIXELS+p];sq+=v*v;count++}
 return {factor_a_delta:norm(Array.from(w.a,(v,i)=>v-initial.a[i])),factor_b_delta:norm(Array.from(w.b,(v,i)=>v-initial.b[i])),ba_frobenius:Math.sqrt(matrix),velocity_rms:count?Math.sqrt(sq/count):null}
}
function binGradients(bank,w){const vectors=LEVELS.map(t=>{const rows=bank.filter(s=>s.t===t),a=new Float64Array(RANK*FEATURES+CHANNELS*RANK);for(const s of rows){const g=evaluate(s,w,true);[...g.ga,...g.gb].forEach((v,i)=>{a[i]+=v/rows.length})}return a});return LEVELS.map((t,i)=>({t,norm:norm(vectors[i]),alignment:LEVELS.map((u,j)=>{const n=norm(vectors[i])*norm(vectors[j]);return {t:u,cosine:n?vectors[i].reduce((s,x,k)=>s+x*vectors[j][k],0)/n:null}})}))}
function delta(a,b){return {before:a.mean,after:b.mean,delta:a.mean-b.mean,by_noise:a.by_noise.map((x,i)=>({t:x.t,before:x.mean,after:b.by_noise[i].mean,delta:x.mean-b.by_noise[i].mean}))}}
function referenceMatch(prior,manifest,seed,seeds){return prior?.schema==='preflight-training-probe-v1'&&prior.config?.seed===seed&&prior.config?.seeds===seeds&&prior.config?.resolution===64&&prior.config?.rank===4&&prior.model?.revision===manifest.revision&&Object.keys(manifest.files).every(k=>prior.model?.files?.[k]===manifest.files[k])}
export async function runCalibration({rows,pool,getFile,signal,status,onRecord,report,prior,seed=42,seeds=4,steps=128,lr=.3,sweep=true,captionControls=true,connect=connectProbe,yieldFn=yieldBrowser}){
 let engine;const start=performance.now(),encoded=new Map(),anchors=new Map(),calls={image:0,text:0,denoiser:0,optimizer:0};report.calls=calls;report.transfer_anchors=[];report.records=[];report.protocol={schedule:'seeded five-bin permutations; rotated remainder',loss:'unweighted velocity MSE',clip_norm:1,init_std:.02,adamw_decay:0,caption_controls:'correct / empty / shuffled; identical corruption draws',evaluation_banks:['8A-compatible','independent confirmation'],anchor_scope:'outside scored candidates, fingerprint-filtered; relatedness not verified'};
 const predict=async(e,ctx,t,s)=>{signal.throwIfAborted();calls.denoiser++;const out=await engine.predict(e.image,ctx,t,s);await yieldFn();return out};
 const bank=async(e,ctx,ns,which=0)=>{const a=[];for(const t of LEVELS)for(let j=0;j<ns;j++)a.push(await predict(e,ctx,t,evalSeed(seed,j,which)));return a};
 const err=e=>String(e?.message??e),emit=r=>{report.records.push(r);onRecord(r)};
 try{
 engine=await connect(status,signal);report.model=engine.manifest;const matched=referenceMatch(prior,engine.manifest,seed,seeds),old=new Map(matched?prior.records.filter(r=>r.status==='measured').map(r=>[recordKey(r),r]):[]);report.baseline_comparison={compatible:!!matched,note:'Exact asset hashes, image/caption hashes, seed, evaluation draws, resolution and rank required; preprocessing retained.'};
 const held=selectAnchors(pool,rows,seed),needed=[...rows,...held];for(let i=0;i<needed.length;i++){signal.throwIfAborted();const r=needed[i];status('Encoding '+(i+1)+' / '+needed.length);try{calls.image++;const image=await engine.encodeImage(getFile(r.id));calls.text++;const text=await engine.encodeText(r.caption);encoded.set(r.id,{image,text})}catch(e){signal.throwIfAborted();if(rows.some(x=>x.id===r.id))emit({...ident(r),status:'error',error:err(e)});else report.anchor_error=(report.anchor_error??[]).concat({...ident(r),error:err(e)})}await yieldFn()}
 calls.text++;const empty=await engine.encodeText('');
 for(const a of held.filter(r=>encoded.has(r.id))){status('Preparing independent anchor '+(anchors.size+1)+' / '+held.length);try{const e=encoded.get(a.id),samples=await bank(e,e.text,4,2);anchors.set(a.id,{row:a,samples,base:summarize(samples,null)});report.transfer_anchors.push(ident(a))}catch(e){signal.throwIfAborted();report.anchor_error=(report.anchor_error??[]).concat({...ident(a),error:err(e)})}}
 const valid=rows.filter(r=>encoded.has(r.id));const controlRows=valid.length?chooseImages(valid,seed^0xd3a2,Math.min(10,valid.length)):[],controlIds=new Set(controlRows.map(r=>r.id));
 report.control_images=controlRows.map(ident);report.transfer_status=anchors.size?'measured_on_reserved_images':'unavailable_no_separate_anchors';report.transfer_note='Anchor images are not trained as candidates. Domain/relatedness and source groups have not been human-verified. No fallback to scored images.';
 for(let i=0;i<valid.length;i++){
  signal.throwIfAborted();const row=valid[i],e=encoded.get(row.id),started=performance.now();try{
  status('Image '+(i+1)+' / '+valid.length+' · evaluation banks');const historical=await bank(e,e.text,seeds,0),confirmation=await bank(e,e.text,seeds,1),base=summarize(historical,null),confirmBase=summarize(confirmation,null),priorRow=old.get(key(row)),isControl=controlIds.has(row.id),shuffled=captionControls&&isControl?pickShuffle(row,needed,encoded,seed^i):null;
  const contexts={correct:e.text};if(captionControls&&isControl){contexts.empty=empty;if(shuffled)contexts.shuffled=encoded.get(shuffled.id).text}
  const crossBanks={correct:historical};for(const [name,ctx] of Object.entries(contexts))if(name!=='correct')crossBanks[name]=await bank(e,ctx,seeds,0);
  const schedule=balancedSchedule(steps,seed^0x3fa811,i%5),train={};const buildTrain=async name=>{if(train[name])return train[name];const result=[];for(let j=0;j<steps;j++){status('Image '+(i+1)+' / '+valid.length+' · '+name+' features '+(j+1)+' / '+steps);result.push(await predict(e,contexts[name],schedule[j],trainSeed(seed,j)))}return train[name]=result};
  const runArm=async(arm,name,budget,initSeed=seed)=>{
    const w=adapter(initSeed),initial=adapter(initSeed),state=optimizerState(w),samples=await buildTrain(name),updates=[],curve=[{step:0,...base}],confirmCurve=[{step:0,...confirmBase}],transferCurve=[];
    const transfer=()=>[...anchors.values()].map(a=>({...ident(a.row),...delta(a.base,summarize(a.samples,w))}));
    if(budget===0)transferCurve.push({step:0,anchors:transfer()});
    for(let j=0;j<budget;j++){signal.throwIfAborted();status('Image '+(i+1)+' / '+valid.length+' · '+name+' '+arm.optimizer+' '+arm.lr+' · '+(j+1)+' / '+budget);const s=samples[j];updates.push({step:j+1,t:s.t,seed:s.seed,...update(s,w,arm,state)});calls.optimizer++;if(checkpoints.includes(j+1)||j+1===budget){curve.push({step:j+1,...summarize(historical,w)});confirmCurve.push({step:j+1,...summarize(confirmation,w)});if([8,32,64,128,budget].includes(j+1))transferCurve.push({step:j+1,anchors:transfer()})}await yieldFn()}
    const final=curve.at(-1),confirmationFinal=confirmCurve.at(-1),cross=Object.fromEntries(Object.entries(crossBanks).map(([k,b])=>[k,delta(summarize(b,null),summarize(b,w))])),gap=cross.shuffled?{base:cross.shuffled.before-cross.correct.before,after:cross.shuffled.after-cross.correct.after,change:(cross.shuffled.after-cross.correct.after)-(cross.shuffled.before-cross.correct.before)}:null;
    return {optimizer:arm.optimizer,lr:arm.lr,init_seed:initSeed,trained_caption:name,steps:budget,curve,confirmation_curve:confirmCurve,updates,transfer:transferCurve.at(-1)?.anchors??[],transfer_curve:transferCurve,loss_reduction:base.mean-final.mean,relative_reduction:base.mean>0?(base.mean-final.mean)/base.mean:null,confirmation_reduction:confirmBase.mean-confirmationFinal.mean,caption_crossover:cross,caption_gap:gap,movement:movement(w,initial,historical),by_noise_training:LEVELS.map(t=>{const us=updates.filter(u=>u.t===t);return {t,count:us.length,gradient_norm:mean(us.map(u=>u.gradient_norm)),gradient_a:mean(us.map(u=>u.gradient_a)),gradient_b:mean(us.map(u=>u.gradient_b)),clipped:us.filter(u=>u.clip_scale<1).length}})}
  };
  const primary=await runArm({optimizer:'sgd',lr},'correct',steps),arms={primary};
  // Calibration arms use the exact prefix of the same frozen train bank.
  if(sweep&&isControl){for(const a of SWEEP){const k=a.optimizer+'_'+a.lr;try{arms[k]=await runArm(a,'correct',Math.min(32,steps))}catch(e){signal.throwIfAborted();arms[k]={status:'error',error:err(e)}}}
    try{arms.confirm_init=await runArm({optimizer:'sgd',lr},'correct',steps,seed^0x9f6a42)}catch(e){signal.throwIfAborted();arms.confirm_init={status:'error',error:err(e)}}
  }
  if(captionControls&&isControl)for(const name of Object.keys(contexts).filter(n=>n!=='correct'))try{arms['train_'+name]=await runArm({optimizer:'sgd',lr},name,steps)}catch(e){signal.throwIfAborted();arms['train_'+name]={status:'error',error:err(e)}}
  const p=primary;emit({...ident(row),status:'measured',caption_tokens:e.text.token_count,caption_truncated:e.text.truncated,caption_input_ids:e.text.input_ids??null,probe_preview:e.image.preview,baseline_loss:base.mean,final_loss:p.curve.at(-1).mean,loss_reduction:p.loss_reduction,relative_reduction:p.relative_reduction,confirmation_reduction:p.confirmation_reduction,curve:p.curve,updates:p.updates,transfer:p.transfer,transfer_mean:mean(p.transfer.map(a=>a.delta)),caption_gap_change:p.caption_gap?.change??null,initial_gradient_alignment:binGradients(historical,adapter(seed)),arms,shuffled_caption:shuffled?{...ident(shuffled),tokens:encoded.get(shuffled.id).text.token_count,input_ids:encoded.get(shuffled.id).text.input_ids??null}:null,baseline_8a:priorRow?{initial_loss:priorRow.baseline_loss,loss_reduction:priorRow.loss_reduction,relative_reduction:priorRow.relative_reduction,initial_loss_difference:base.mean-priorRow.baseline_loss}:null,elapsed_ms:Math.round(performance.now()-started)});
  }catch(e){signal.throwIfAborted();emit({...ident(row),status:'error',error:err(e),elapsed_ms:Math.round(performance.now()-started)})}
 }
 report.complete=report.records.length===rows.length&&report.records.every(r=>r.status==='measured');report.control_errors=report.records.flatMap(r=>Object.entries(r.arms??{}).filter(([,a])=>a.status==='error').map(([arm,a])=>({image:r.image,arm,error:a.error})));
 }catch(e){report.error=err(e);report.complete=false}finally{try{await engine?.close()}catch(e){report.cleanup_error=err(e)}report.finished_utc=new Date().toISOString();report.wall_ms=Math.round(performance.now()-start)}return report
}
