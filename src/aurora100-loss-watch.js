// Whole-dataset shared training first, then group-aware Fizgig-style loss watching.
// The adapter is never reset or split. Group discovery reuses early training draws.
import {captionFrequencies} from './aurora100-runtime.js';
import {head,lossGradient,update,frozenLoss} from './aurora100-head.js';
import {normalize,conservativeGroups} from './aurora100-groups.js';
import {LossWatch,BUCKETS} from './probe-loss-watch.js';
import {draw} from './probe-shared.js';
import {rng} from './probe-math.js';
import {GradientBank} from './aurora100-fingerprints.js';
import {spearman} from './probe-fizgig-comparison.js';
export const WATCH_PROTOCOL='fizgig-group-loss-v1';
export const scanPlan=mode=>mode==='deep'?{epochs:32,initialEpochs:16}:{epochs:16,initialEpochs:10};
const mean=a=>a.reduce((s,x)=>s+x,0)/Math.max(1,a.length);
const identity=r=>r.imageHash+'\0'+r.captionHash;
const counts=stats=>Object.values(stats).reduce((a,v)=>(a[v.verdict]=(a[v.verdict]??0)+1,a),{});
function shuffle(n,seed){const a=Array.from({length:n},(_,i)=>i),r=rng(seed);for(let i=n-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
export function lossStatus(s,size){
 if(!s||s.trend_epochs<4)return {status:'yellow',reason:'Not enough training history to assess this image.'};
 if(s.verdict==='stuck')return size<10||s.release_votes>0?{status:'yellow',reason:size<10?'Persistent difficulty, but the compatible group is too small for a reliable red flag.':'Previously stuck; the watcher is now gathering clearance evidence.'}:{status:'red',reason:'Persistently above the group difficulty fence without sufficient improvement. Review the image and caption; not proof of harm.'};
 if(['suspect','watch'].includes(s.verdict))return {status:'yellow',reason:'Unusually difficult or still awaiting persistent confirmation.'};
 if(s.verdict==='exhausted')return {status:'green',reason:'Previously improved substantially and has now plateaued; evidence of learnability, not a recommendation to repeat it more.'};
 if(s.good_run||s.improving||s.verdict==='easy')return {status:'green',reason:s.good_run||s.improving?'The loss trajectory shows improvement at comparable noise levels.':'Low relative training difficulty; not direct evidence of improving other images.'};
 return {status:'yellow',reason:'No confirmed persistent problem, but insufficient positive learning evidence.'};
}
// Reconstruct local state from the original epoch order, rather than starting a
// watcher with a partially filled history. Global state is kept independently.
export function groupWatchers(groups,histories,through){
 return groups.map(members=>{
  const w=new LossWatch();
  for(let ep=1;ep<=through;ep++){
   for(const i of members){const r=histories[i][ep-1];if(!r||r.epoch!==ep)throw Error('Incomplete initial training history');w.observe(String(i),ep,r.t,r.raw_loss)}
   w.boundary(ep);
  }
  return w;
 });
}
export async function analyzeLoss100({rows,engine,mode='quick',signal,progress=()=>{},capacity='paired'}={}){
 if(!['paired','baseline'].includes(capacity))throw Error('Invalid adapter capacity mode');
 const paired=capacity==='paired',rank=paired?16:4,started=performance.now(),{epochs,initialEpochs}=scanPlan(mode);
 const unique=new Map();for(const r of rows){if(r.decision==='poor'||r.error)continue;const k=identity(r);if(!unique.has(k)||r.decision==='keep')unique.set(k,r)}
 rows=[...unique.values()].sort((a,b)=>a.path.localeCompare(b.path)||identity(a).localeCompare(identity(b)));
 if(rows.length<10)throw Error('At least ten distinct eligible image/caption pairs are required.');
 const n=rows.length,report={schema:'preflight-local-analysis-v1',method:WATCH_PROTOCOL,complete:false,model:'AuroraIMG2-100M',mode,backend:engine.backend,backend_detail:engine.backend_detail,fallback:engine.fallback??null,backend_self_test:engine.selfTest??null,started_utc:new Date().toISOString(),records:[],epochs:[],calls:{encode:0,text:0,denoiser:0,optimizer:0,control_optimizer:0},protocol:{model:'AuroraIMG2-100M',watcher:'Fizgig numerical loss-watcher port (926d50f8); 40 buckets, cumulative normalization, persistent votes',method:WATCH_PROTOCOL,training:'One shared rank-'+rank+' output adapter; unweighted Adam-style updates, LR .001, clip norm 1, no weight decay; every unique eligible pair once per epoch',rank,adapter_parameters:640*rank,capacity,control:paired?'Separate rank-4 adapter, identical order/draws and optimizer, no influence on primary updates; paired pre-update loss vs frozen model on each training sample.':'Rank-4 baseline only; frozen pre-update comparison.',grouping:paired?'Whole dataset first; rank-16 frozen projection, unit-normalized gradients and separate 8-bin timestep centering per bank. Rank-4 original fingerprint kept as a comparison, not used to select primary splits. No extra denoiser calls.':'Original rank-4 frozen gradient sums from disjoint early training draws.',scoring:'Global watcher runs throughout. Group-local watchers replay initial raw losses at the split, then continue with the same training observations. Groups below ten members cannot trigger red. No fixed color quota.',validation:'none',epochs,initial_whole_dataset_epochs:initialEpochs,group_draws_per_bank:initialEpochs/2,buckets:BUCKETS,seed:42,limits:'Uncalibrated 100M output-head proxy; fixed Fizgig numerical thresholds may not transfer to this loss scale; retrospective grouping is exploratory, not independent validation. No caption repair, automatic exclusion or adaptive weighting. Keep is a protected manual decision, not a training weight or group anchor.'}};
 const encoded=[],frequencies=captionFrequencies(rows),histories=rows.map(()=>[]);
 const phase=(phase,n,total,detail)=>progress({phase,n,total,detail,calls:{...report.calls}});
 for(let i=0;i<n;i++){signal.throwIfAborted();phase('Encoding images and captions',i,n,rows[i].path);const z=await engine.encodeImage(rows[i].file);report.calls.encode++;const text=await engine.encodeText(rows[i].caption,frequencies);report.calls.text++;encoded.push({z,text})}
 await engine.finishEncoding?.();
 const global=new LossWatch(),w=head(42,rank),frozen=head(42),control=paired?head(42):null,controlWatch=paired?new LossWatch():null,wideFrozen=paired?head(42,16):null;
 let wideBanks=paired?[new GradientBank(n),new GradientBank(n)]:null;
 let grouping=null,locals=null;
 // Same denoiser features used for the live adapter update and fixed-head
 // gradient fingerprints. The two banks contain distinct timestep/noise draws.
 let banks=Array.from({length:2},()=>Array.from({length:n},()=>new Float32Array(512)));
 for(let ep=1;ep<=epochs;ep++){
  signal.throwIfAborted();const order=shuffle(n,(42^Math.imul(ep,0x9e3779b9))>>>0),raw=[],frozenRaw=[],controlRaw=[];
  for(let j=0;j<n;j++){
   signal.throwIfAborted();const i=order[j],d=draw(42,i,ep),e=encoded[i];
   phase(ep<=initialEpochs?'Whole-dataset training':'Group-aware training',(ep-1)*n+j,epochs*n,'Epoch '+ep+'/'+epochs+' · image '+(j+1)+'/'+n+' · '+rows[i].path);
   const sample=await engine.predict(e.z,e.text,d.t,d.seed);report.calls.denoiser++;
   if(ep<=initialEpochs){const g=lossGradient(sample,frozen,true).gb,b=banks[(ep-1)%2][i];for(let k=0;k<b.length;k++)b[k]+=g[k];if(paired)wideBanks[(ep-1)%2].add(i,d.t,lossGradient(sample,wideFrozen,true).gb)}
   const base=frozenLoss(sample),g=lossGradient(sample,w,true);update(w,g);report.calls.optimizer++;
   let c=null;if(control){c=lossGradient(sample,control,true);update(control,c);controlWatch.observe(String(i),ep,d.t,c.loss);report.calls.control_optimizer++;controlRaw.push(c.loss)}frozenRaw.push(base);
   global.observe(String(i),ep,d.t,g.loss);if(locals&&locals[0]!==global)locals[grouping.labels[i]-1].observe(String(i),ep,d.t,g.loss);
   histories[i].push({epoch:ep,t:d.t,seed:d.seed,bucket:Math.min(39,Math.floor(d.t*BUCKETS)),raw_loss:g.loss,frozen_loss:base,...(c?{control_loss:c.loss}:{})});raw.push(g.loss);
  }
  const g=global.boundary(ep),cg=controlWatch?.boundary(ep);
  for(let i=0;i<n;i++){const h=histories[i].at(-1);h.global=g[String(i)]??null;if(control)h.control=cg[String(i)]??null}
  if(ep===initialEpochs){
   phase('Discovering compatible groups',ep*n,epochs*n,'Comparing initial training fingerprints');
   const original=conservativeGroups(...banks.map(bank=>bank.map(normalize)));banks=null;
   grouping=paired?conservativeGroups(...wideBanks.map(b=>b.finish())):original;wideBanks=null;
   if(paired)report.grouping_control={method:'original rank-4 gradient sums',groups:original.groups.map(a=>a.length),split_decisions:original.decisions};
   locals=grouping.groups.length===1?[global]:groupWatchers(grouping.groups,histories,ep);
   report.split_decisions=grouping.decisions;report.groups=grouping.groups.map((a,i)=>({group:i+1,count:a.length,keep:a.filter(j=>rows[j].decision==='keep').length}));
  }else if(locals&&locals[0]!==global)for(const watcher of locals)watcher.boundary(ep);
  if(locals)for(let i=0;i<n;i++)histories[i].at(-1).group=locals[grouping.labels[i]-1].latest[String(i)]??null;
  report.epochs.push({epoch:ep,phase:ep<=initialEpochs?'whole-dataset':'group-aware',mean_raw_loss:mean(raw),mean_frozen_loss:mean(frozenRaw),mean_paired_gain:mean(frozenRaw)-mean(raw),...(control?{mean_control_loss:mean(controlRaw),mean_control_gain:mean(frozenRaw)-mean(controlRaw),mean_capacity_gain:mean(controlRaw)-mean(raw)}:{}),global_verdict_counts:counts(g),group_verdict_counts:locals?counts(Object.assign({},...locals.map(x=>x.latest))):null});
 }
 for(let i=0;i<n;i++){
  const r=rows[i],h=histories[i],globalStats=global.latest[String(i)],groupStats=locals[grouping.labels[i]-1].latest[String(i)],size=grouping.groups[grouping.labels[i]-1].length;
  const result=lossStatus(groupStats,size),initial=lossStatus(h[initialEpochs-1].global,n),globalResult=lossStatus(globalStats,n);
  report.records.push({image:r.path,sha256:r.imageHash,caption_sha256:r.captionHash,method:WATCH_PROTOCOL,group:grouping.labels[i],group_size:size,...result,first_status:initial.status,global_status:globalResult.status,verdict:groupStats.verdict,global_verdict:globalStats.verdict,mean_residual:groupStats.mean_residual,global_mean_residual:globalStats.mean_residual,group_stats:groupStats,global_stats:globalStats,baseline_loss:mean(h.slice(0,3).map(x=>x.raw_loss)),final_loss:mean(h.slice(-5).map(x=>x.raw_loss)),caption_tokens:encoded[i].text.original_tokens,retained_tags:encoded[i].text.retained_tags,total_tags:encoded[i].text.total_tags,manual_keep:r.decision==='keep',mean_paired_gain:mean(h.map(x=>x.frozen_loss-x.raw_loss)),...(control?{control_stats:controlWatch.latest[String(i)],control_status:lossStatus(controlWatch.latest[String(i)],n).status,mean_control_gain:mean(h.map(x=>x.frozen_loss-x.control_loss)),mean_capacity_gain:mean(h.map(x=>x.control_loss-x.raw_loss))}:{}),epoch_history:h});
 }
 const final=report.records.map(r=>r.global_stats.mean_residual);
 report.checkpoints=[5,8,10,16,24,32].filter(ep=>ep<=epochs).map(ep=>{
  const snapshot=histories.map(h=>h[ep-1].global),status=snapshot.map(s=>lossStatus(s,n).status),last=report.records.map(r=>r.global_status);
  return {epoch:ep,global_difficulty_spearman:spearman(snapshot.map(s=>s.mean_residual),final),global_color_agreement:status.filter((v,i)=>v===last[i]).length/n,red_at_epoch:status.filter(v=>v==='red').length,final_red:last.filter(v=>v==='red').length,red_overlap:status.filter((v,i)=>v==='red'&&last[i]==='red').length};
 });
 report.capacity_summary={rank,control_rank:control?4:null,mean_paired_gain:mean(report.records.map(r=>r.mean_paired_gain)),final_eight_epoch_gain:mean(report.epochs.slice(-8).map(e=>e.mean_paired_gain)),...(control?{mean_capacity_gain:mean(report.records.map(r=>r.mean_capacity_gain)),final_eight_epoch_capacity_gain:mean(report.epochs.slice(-8).map(e=>e.mean_capacity_gain)),global_rank_agreement:spearman(report.records.map(r=>r.control_stats.mean_residual),final),control_red:report.records.filter(r=>r.control_status==='red').length,primary_global_red:report.records.filter(r=>r.global_status==='red').length,red_overlap:report.records.filter(r=>r.control_status==='red'&&r.global_status==='red').length}:{})};
 report.complete=true;report.wall_ms=Math.round(performance.now()-started);report.finished_utc=new Date().toISOString();phase('Analysis complete',epochs*n,epochs*n,'All eligible images assessed');return report;
}
