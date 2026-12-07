import {LossWatch} from './probe-loss-watch.js';
import {adapter} from './probe-math.js';
import {optimizerState} from './probe-calibration.js';
import {draw,epochPlan,weightedUpdate} from './probe-shared.js';
import {connectProbe} from './probe-runtime.js';
import {yieldBrowser} from './mirage-scheduler.js';
const ident=r=>({image:r.path,sha256:r.imageHash,caption_sha256:r.captionHash});
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const milestones=[8,16,30,32,64,128];
export function imageKey(path){return String(path).replace(/\\/g,'/').split('/').at(-1).replace(/\.(png|jpe?g|webp|bmp|gif|avif|tiff?)$/i,'').normalize('NFC').toLowerCase()}
export function parseFizgig(text){
 const epochs=new Map(),names=new Map();let count=0,lastEpoch=0,lastStep=-Infinity;
 for(const [i,line] of String(text).split(/\r?\n/).entries()){
 if(!line.trim())continue;let r;try{r=JSON.parse(line)}catch{throw Error('Invalid JSONL at line '+(i+1))}
 if(typeof r.key!=='string'||!r.key.trim()||r.key.includes('|')||r.batch!==1||!Number.isInteger(r.epoch)||r.epoch<1||!Number.isInteger(r.step)||r.step<0||!Number.isFinite(r.loss)||r.loss<0||!Number.isFinite(r.t)||r.t<0||r.t>1)throw Error('Expected individual Fizgig loss observation at line '+(i+1));
 if(r.epoch<lastEpoch||r.step<lastStep)throw Error('Non-monotonic run history; import a single complete run');
 lastEpoch=r.epoch;lastStep=r.step;const key=imageKey(r.key);if(!key)throw Error('Empty image identity');
 if(names.has(key)&&names.get(key)!==r.key)throw Error('Ambiguous normalized log identity: '+r.key);names.set(key,r.key);
 const computed=Math.min(39,Math.floor(r.t*40)),bucket=r.t_bucket??computed;if(!Number.isInteger(bucket)||bucket<0||bucket>39||r.t<bucket/40-0.0000051||r.t>(bucket+1)/40+0.0000051)throw Error('Logged bucket disagrees with timestep at line '+(i+1));
 if(!epochs.has(r.epoch))epochs.set(r.epoch,new Map());const e=epochs.get(r.epoch);
 if(e.has(key))throw Error('Repeated image within epoch; this protocol expects one observation per image per epoch');
 e.set(key,{key,epoch:r.epoch,t:r.t,bucket,loss:r.loss});count++;
 }
 const sorted=[...epochs.keys()].sort((a,b)=>a-b);
 if(!sorted.length||sorted[0]!==1||sorted.some((e,i)=>e!==i+1))throw Error('Reference must start at epoch 1 with consecutive epochs');
 const first=epochs.get(1),keys=[...first.keys()].sort();
 if(keys.length<4)throw Error('Reference has fewer than four images');
 let complete=0;for(const e of sorted){const rows=epochs.get(e),exact=rows.size===keys.length&&keys.every(k=>rows.has(k));if(!exact){if(e!==sorted.at(-1)||[...rows.keys()].some(k=>!first.has(k)))throw Error('Reference image membership changed or an internal epoch is incomplete');break}complete=e}
 if(complete<8)throw Error('At least eight complete reference epochs are required');
 return {epochs,keys,names,complete,count,ignored_partial:sorted.length-complete}
}
export function matchFizgig(pool,ref){
 if(!ref)return {error:'Import the historical Fizgig JSONL backup first.'};
 const by=new Map();for(const row of pool){const k=imageKey(row.path);if(!ref.names.has(k))continue;if(by.has(k))return {error:'Ambiguous imported image stem: '+k};by.set(k,row)}
 const missing=ref.keys.filter(k=>!by.has(k));
 if(missing.length)return {error:missing.length+' logged image names missing (e.g. '+missing.slice(0,3).join(', ')+')'};
 return {rows:ref.keys.map(k=>by.get(k)),extra:pool.length-ref.keys.length}
}
// Same default numerical watcher for both models; reconstructed, not saved historical verdicts.
export function replayReference(ref){const w=new LossWatch(),snapshots={},counts=[];for(let ep=1;ep<=ref.complete;ep++){const rows=[...ref.epochs.get(ep).values()];for(const r of rows)w.observe(r.key,ep,(r.bucket+.5)/40,r.loss);const s=w.boundary(ep);counts.push({epoch:ep,mean_raw_loss:avg(rows.map(r=>r.loss)),verdict_counts:verdictCounts(s)});if(milestones.includes(ep)||ep===ref.complete)snapshots[ep]=s}return {snapshots,counts,final:snapshots[ref.complete]}}
function verdictCounts(s){return Object.values(s).reduce((a,x)=>(a[x.verdict]=(a[x.verdict]??0)+1,a),{})}
export function ranks(values){const sorted=values.map((v,i)=>({v,i})).sort((a,b)=>a.v-b.v||a.i-b.i),out=Array(values.length);for(let i=0;i<sorted.length;){let j=i+1;while(j<sorted.length&&sorted[j].v===sorted[i].v)j++;const rank=(i+j+1)/2;for(let k=i;k<j;k++)out[sorted[k].i]=rank;i=j}return out}
export function spearman(a,b){if(a.length!==b.length||a.length<3||a.some(x=>!Number.isFinite(x))||b.some(x=>!Number.isFinite(x)))return null;const x=ranks(a),y=ranks(b),mx=avg(x),my=avg(y),sx=x.reduce((s,v)=>s+(v-mx)**2,0),sy=y.reduce((s,v)=>s+(v-my)**2,0);return sx&&sy?x.reduce((s,v,i)=>s+(v-mx)*(y[i]-my),0)/Math.sqrt(sx*sy):null}
function ratio(n,d){return d?n/d:null}
export function compareStats(aurora,reference){
 const keys=Object.keys(reference).filter(k=>aurora[k]&&Number.isFinite(aurora[k].mean_residual)&&Number.isFinite(reference[k].mean_residual)).sort(),a=keys.map(k=>aurora[k]),b=keys.map(k=>reference[k]);const rank=(s)=>[...keys].sort((x,y)=>s[y].mean_residual-s[x].mean_residual||x.localeCompare(y));const ar=rank(aurora),br=rank(reference);
 const confusion={tp:0,fp:0,fn:0,tn:0};let exact=0,improving=0;for(const k of keys){const x=aurora[k],y=reference[k];if(x.verdict===y.verdict)exact++;if(x.improving===y.improving)improving++;const p=x.verdict==='stuck',q=y.verdict==='stuck';confusion[p?(q?'tp':'fp'):(q?'fn':'tn')]++}
 return {matched:keys.length,difficulty_spearman:spearman(a.map(x=>x.mean_residual),b.map(x=>x.mean_residual)),slope_spearman:spearman(a.map(x=>x.slope),b.map(x=>x.slope)),trend_drop_spearman:spearman(a.map(x=>x.first-x.last),b.map(x=>x.first-x.last)),exact_verdict_agreement:ratio(exact,keys.length),improving_agreement:ratio(improving,keys.length),stuck:{...confusion,precision:ratio(confusion.tp,confusion.tp+confusion.fp),recall:ratio(confusion.tp,confusion.tp+confusion.fn),jaccard:ratio(confusion.tp,confusion.tp+confusion.fp+confusion.fn)},hardest:[.1,.2,.3].map(f=>{const k=Math.max(1,Math.ceil(keys.length*f)),set=new Set(br.slice(0,k)),overlap=ar.slice(0,k).filter(x=>set.has(x)).length;return {fraction:f,k,overlap,agreement:overlap/k,random_expected:k*k/keys.length}}),aurora_counts:verdictCounts(aurora),fizgig_counts:verdictCounts(reference)}
}
export async function runFizgigComparison({rows,reference,getFile,signal,status,onRecord,onProgress=()=>{},report,seed=42,steps=128,lr=.001,optimizer='adamw',adaptive=false,connect=connectProbe,yieldFn=yieldBrowser}){
 const started=performance.now(),watch=new LossWatch(),w=adapter(seed),state=optimizerState(w),encoded=new Map(),history=Object.create(null),snapshots={},calls={image:0,text:0,denoiser:0,optimizer:0};let engine;report.calls=calls;report.epochs=[];report.comparisons=[];report.records=[];report.protocol={watcher:'Fizgig 926d50f8 default numerical rules, no recaption/exclusion/warmup overrides',identity:'case-normalized unique filename stems only; original log has no content or caption hashes',reference:'reference losses not used for update, scheduling, or verdict selection; reconstructed historical verdicts',objective:'rectified-flow raw velocity MSE',adaptive,training:'one shared adapter, independent permuted 40-bin draws, one update/image/epoch',validation:'none: exact historical training membership; agreement experiment, not held-out quality test'};
 try{
 if(!reference||rows.length!==reference.keys.length||![8,16,32,64,128].includes(steps)||!Number.isFinite(lr)||lr<=0||lr>.1||!['adamw','sgd'].includes(optimizer))throw Error('Invalid comparison configuration');
 if(rows.some((r,i)=>imageKey(r.path)!==reference.keys[i]))throw Error('Reference membership/order mismatch');
 engine=await connect(status,signal);report.model=engine.manifest;
 for(let i=0;i<rows.length;i++){signal.throwIfAborted();const r=rows[i],k=imageKey(r.path);status('Encoding '+(i+1)+' / '+rows.length);calls.image++;const image=await engine.encodeImage(getFile(r.id));calls.text++;const text=await engine.encodeText(r.caption);encoded.set(k,{image,text,index:i});history[k]=[];await yieldFn()}
 // No historical loss data enters this loop. Only filename membership is fixed.
 for(let ep=1;ep<=steps;ep++){
 signal.throwIfAborted();const plan=epochPlan(rows,rows,ep,seed),raw=[];
 for(let j=0;j<plan.length;j++){signal.throwIfAborted();const r=plan[j].row,k=imageKey(r.path),e=encoded.get(k),d=draw(seed,e.index,ep);if(j%8===0)status('Epoch '+ep+' / '+steps+' · image '+(j+1)+' / '+plan.length);calls.denoiser++;const sample=await engine.predict(e.image,e.text,d.t,d.seed);const g=weightedUpdate(sample,w,state,lr,adaptive?watch.multiplier(k):1,optimizer);calls.optimizer++;watch.observe(k,ep,d.t,g.loss);raw.push(g.loss);history[k].push({epoch:ep,raw_loss:g.loss,t:d.t,seed:d.seed,applied_multiplier:g.multiplier});await yieldFn()}
 const s=watch.boundary(ep);for(const k of reference.keys)Object.assign(history[k].at(-1),s[k]??{verdict:'warmup',multiplier:1});
 report.epochs.push({epoch:ep,mean_raw_loss:avg(raw),verdict_counts:verdictCounts(s)});
 if(milestones.includes(ep)||ep===steps)snapshots[ep]=s;onProgress('comparison',ep,steps);await yieldFn()
 }
 report.complete=true;
 }catch(e){report.error=String(e?.message??e);report.complete=false}
 finally{
 // Historical ranking is reconstructed only after training has stopped.
 try{const replay=replayReference(reference);report.reference={name:reference.filename,sha256:reference.sha256,images:reference.keys.length,observations:reference.count,complete_epochs:reference.complete,ignored_partial:reference.ignored_partial,epochs:replay.counts,final_verdicts:replay.final};
 for(const [epoch,s] of Object.entries(snapshots)){const equal=replay.snapshots[epoch];report.comparisons.push({aurora_epoch:Number(epoch),reference_epoch:reference.complete,against_final:compareStats(s,replay.final),same_epoch:equal?compareStats(s,equal):null})}
 const last=report.epochs.at(-1)?.epoch??0;for(const r of rows){const k=imageKey(r.path),e=encoded.get(k),h=(history[k]??[]).filter(x=>x.epoch<=last);if(!e||!h.length)continue;const v=h.at(-1),f=replay.final[k],initial=avg(h.slice(0,3).map(x=>x.raw_loss)),end=avg(h.slice(-5).map(x=>x.raw_loss)),record={...ident(r),status:'measured',reference_key:reference.names.get(k),verdict:v.verdict,mean_residual:v.mean_residual,reference_verdict:f.verdict,reference_residual:f.mean_residual,reference_slope:f.slope,baseline_loss:initial,final_loss:end,loss_reduction:initial-end,relative_reduction:initial?(initial-end)/initial:null,caption_tokens:e.text.token_count,caption_truncated:e.text.truncated,epoch_history:h};report.records.push(record);onRecord(record)}
 }catch(e){report.comparison_error=String(e?.message??e);report.complete=false}
 try{await engine?.close()}catch(e){report.cleanup_error=String(e)}report.wall_ms=Math.round(performance.now()-started);report.finished_utc=new Date().toISOString()
 }return report
}
