// Experiment 11A: paired frozen/trained diagnostic, not a removal policy.
import {adapter,evaluate,LEVELS} from './probe-math.js';
import {optimizerState,selectAnchors} from './probe-calibration.js';
import {draw,epochPlan,weightedUpdate} from './probe-shared.js';
import {imageKey,replayReference,spearman} from './probe-fizgig-comparison.js';
import {connectProbe} from './probe-runtime.js';
import {yieldBrowser} from './mirage-scheduler.js';
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const copy=w=>({a:w.a.slice(),b:w.b.slice()});
const ident=r=>({image:r.path,sha256:r.imageHash,caption_sha256:r.captionHash});
export const SCHEMA='preflight-frozen-trained-v1';
// Fixed five bands, two noise draws each. The same sample is evaluated at every
// checkpoint and across all training seeds; no evaluation bank enters training.
export function evaluationDraws(seed,index,used=new Set()){
 const seen=new Set(used),out=[];
 for(let bank=0;bank<2;bank++)for(let band=0;band<LEVELS.length;band++)for(let j=0;j<2;j++){
  let noise=(seed^0xa73f921b^Math.imul(index+1,0x45d9f3b)^Math.imul(bank+1,0x85ebca6b)^Math.imul(band*2+j+1,0x9e3779b9))>>>0;
  while(seen.has(noise))noise=(noise+1)>>>0;
  seen.add(noise);out.push({bank,band,t:LEVELS[band],seed:noise});
 }return out;
}
export function standardizers(records,bank){
 return LEVELS.map((_,band)=>{
  const values=records.flatMap(r=>r.evaluation.filter(x=>x.bank===bank&&x.band===band).map(x=>x.frozen));
  const mean=avg(values),sd=Math.max(1e-6,Math.sqrt(avg(values.map(x=>(x-mean)**2))));
  return {mean,sd};
 });
}
function metrics(scores,ref){
 const ranked=scores.map((score,i)=>({score,i})).sort((a,b)=>b.score-a.score||a.i-b.i),n=ranked.length,positives=ref.filter(r=>r.verdict==='stuck').length;
 // Average precision with tied scores grouped (no filename-order credit).
 let hits=0,ap=0;
 for(let i=0;i<n;){let j=i+1;while(j<n&&ranked[j].score===ranked[i].score)j++;
  const found=ranked.slice(i,j).filter(x=>ref[x.i].verdict==='stuck').length;hits+=found;ap+=found*hits/j;i=j}
 return {difficulty_spearman:spearman(scores,ref.map(r=>r.mean_residual)),average_precision:positives?ap/positives:null,prevalence:positives/n};
}
export async function runFrozenTrained({rows,pool,reference,getFile,signal,status=()=>{},onRecord=()=>{},onProgress=()=>{},report,seed=42,steps=8,lr=.001,connect=connectProbe,yieldFn=yieldBrowser}){
 const started=performance.now(),calls={image:0,text:0,train_denoiser:0,eval_denoiser:0,optimizer:0},trainingSeeds=[seed,(seed+1)>>>0,(seed+2)>>>0],epochs=[4,8,16].filter(e=>e<=steps);
 report.calls=calls;report.records=[];report.holdouts=[];report.training=[];report.comparisons=[];report.complete=false;
 report.config={mode:'11a',seed,training_seeds:trainingSeeds,steps,checkpoints:[0,...epochs],lr,optimizer:'adamw',weight_decay:0,adaptive:false,banks:2,draws_per_band:2,resolution:64,rank:4};
 report.protocol={purpose:'Does training add predictive information over frozen denoising?',evaluation:'Two independent fixed noise banks; same samples for all checkpoints and seeds; frozen band normalization fitted on training cohort separately per bank (exploratory)',reference:'Historical labels and loss used only after training/evaluation; filename identity only; replayed verdicts are not causal harm labels',validation:'Extra imported images outside matched training membership; exact/fingerprint duplicate filter, source-group independence not verified',selection:'No removal or automatic classification',checkpoint_evaluation:'One forward per sample, evaluate all saved heads',improvement:'positive frozen minus trained loss; failure score is its negative'};
 let engine;
 try{
  if(!reference||rows.length!==reference.keys.length||rows.some((r,i)=>imageKey(r.path)!==reference.keys[i])||![4,8,16].includes(steps)||!Number.isFinite(lr)||lr<=0||lr>.1)throw Error('Invalid 11A configuration or reference membership');
  const anchors=selectAnchors(pool,rows,seed),all=[...rows,...anchors],encoded=new Map(),heads=[];
  report.holdout_status=anchors.length?'candidate holdouts; source independence unverified':'No separate holdouts available; training-cohort diagnostic only';
  engine=await connect(status,signal);report.model=engine.manifest;
  for(const [i,r] of all.entries()){signal.throwIfAborted();status('Encoding '+(i+1)+' / '+all.length);const image=await engine.encodeImage(getFile(r.id));calls.image++;const text=await engine.encodeText(r.caption);calls.text++;encoded.set(r.id,{image,text,index:i});await yieldFn()}
  let progress=0;const total=trainingSeeds.length*steps+all.length;
  for(const s of trainingSeeds){
   const w=adapter(s),state=optimizerState(w);
   for(let ep=1;ep<=steps;ep++){
    const losses=[];
    for(const [j,{row:r}] of epochPlan(rows,rows,ep,s).entries()){
     signal.throwIfAborted();const e=encoded.get(r.id),d=draw(s,e.index,ep);if(j%16===0)status('Seed '+s+' · epoch '+ep+'/'+steps+' · '+(j+1)+'/'+rows.length);
     const sample=await engine.predict(e.image,e.text,d.t,d.seed);calls.train_denoiser++;losses.push(weightedUpdate(sample,w,state,lr,1,'adamw').loss);calls.optimizer++;await yieldFn();
    }
    report.training.push({seed:s,epoch:ep,mean_online_loss:avg(losses)});
    if(epochs.includes(ep))heads.push({seed:s,epoch:ep,w:copy(w)});
    onProgress('11a',++progress,total);
   }
  }
  for(const [i,r] of all.entries()){
   signal.throwIfAborted();status('Paired evaluation '+(i+1)+' / '+all.length);const e=encoded.get(r.id),used=new Set();
   if(i<rows.length)for(const s of trainingSeeds)for(let ep=1;ep<=steps;ep++)used.add(draw(s,i,ep).seed);
   const evaluation=[];
   for(const d of evaluationDraws(seed,i,used)){
    signal.throwIfAborted();const sample=await engine.predict(e.image,e.text,d.t,d.seed);calls.eval_denoiser++;
    evaluation.push({...d,frozen:evaluate(sample,null).loss,trained:heads.map(h=>evaluate(sample,h.w).loss)});await yieldFn();
   }
   const record={...ident(r),status:'measured',caption_tokens:e.text.token_count,caption_truncated:e.text.truncated,evaluation};
   (i<rows.length?report.records:report.holdouts).push(record);onProgress('11a',++progress,total);
  }
  report.heads=heads.map(({seed,epoch})=>({seed,epoch}));
  report.normalization=[0,1].map(bank=>standardizers(report.records,bank));
  const normalize=(r,bank,head)=>{
   const z=report.normalization[bank],samples=r.evaluation.filter(x=>x.bank===bank);
   return {raw:avg(samples.map(x=>head===null?x.frozen:x.trained[head])),standardized:avg(samples.map(x=>((head===null?x.frozen:x.trained[head])-z[x.band].mean)/z[x.band].sd))};
  };
  const replay=replayReference(reference),ref=rows.map(r=>replay.final[imageKey(r.path)]);
  report.reference={name:reference.filename,sha256:reference.sha256,complete_epochs:reference.complete,images:rows.length,observations:reference.count};
  const records=[...report.records,...report.holdouts];
  for(const r of records){
   r.banks=[0,1].map(bank=>{const frozen=normalize(r,bank,null),trained=heads.map((h,j)=>{const x=normalize(r,bank,j);return {...report.heads[j],...x,paired_change:frozen.raw-x.raw,standardized_change:frozen.standardized-x.standardized}});return {bank,frozen,trained}});
   const latest=r.banks.map(b=>b.trained.filter(h=>h.epoch===steps));
   r.baseline_loss=avg(r.banks.map(b=>b.frozen.raw));r.final_loss=avg(latest.flat().map(h=>h.raw));r.loss_reduction=r.baseline_loss-r.final_loss;r.relative_reduction=r.baseline_loss?r.loss_reduction/r.baseline_loss:null;r.confirmation_reduction=avg(latest[1].map(h=>h.paired_change));r.mean_residual=avg(latest.flat().map(h=>h.standardized));
  }
  for(const bank of [0,1]){
   const frozen=report.records.map(r=>r.banks[bank].frozen.standardized),frozen_raw=report.records.map(r=>r.banks[bank].frozen.raw);
   for(const epoch of epochs){
    const get=r=>r.banks[bank].trained.filter(h=>h.epoch===epoch),trained=report.records.map(r=>avg(get(r).map(h=>h.standardized))),failure=report.records.map(r=>-avg(get(r).map(h=>h.standardized_change)));
    const other=report.records.map(r=>avg(r.banks[1-bank].trained.filter(h=>h.epoch===epoch).map(h=>h.standardized)));
    const per_seed=trainingSeeds.map(s=>{const scores=report.records.map(r=>get(r).find(h=>h.seed===s));return {seed:s,trained:metrics(scores.map(x=>x.standardized),ref),failure:metrics(scores.map(x=>-x.standardized_change),ref)}});
    report.comparisons.push({bank,epoch,frozen:metrics(frozen,ref),frozen_raw:metrics(frozen_raw,ref),trained:metrics(trained,ref),failure:metrics(failure,ref),frozen_trained_rho:spearman(frozen,trained),bank_repeatability:spearman(trained,other),per_seed,holdout_mean_change:report.holdouts.length?avg(report.holdouts.map(r=>avg(get(r).map(h=>h.paired_change)))):null});
   }
  }
  for(const r of report.records)onRecord(r);report.complete=true;
 }catch(e){report.error=String(e?.message??e)}
 finally{try{await engine?.close()}catch(e){report.cleanup_error=String(e);report.complete=false}report.wall_ms=Math.round(performance.now()-started);report.finished_utc=new Date().toISOString()}
 return report;
}
