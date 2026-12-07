import {STAGES,chooseImages,runStage} from './mirage-gauntlet.js';
import {OPT_STAGES,runOptimizedStage,timingSummary} from './mirage-optimized.js';
import {CAL_STAGES,runCalibrationStage} from './mirage-calibration.js';
import {GUIDED_STAGES,runGuidedStage} from './mirage-guided.js';
import {HYBRID_STAGES,runHybridStage,splitCaption} from './mirage-hybrid.js';
import {distance} from './review.js';
import {MULTI_STAGES,runMultiExperiment,baselineIndex} from './multi-vision-experiment.js';
import {SCREEN_STAGES,runScreen} from './semantic-screen.js';
import {setupLocalResults} from './local-results.js';
import {yieldBrowser} from './mirage-scheduler.js';
import {imageContext,technical,variant,degrade,rasterTechnical,hybridTechnical,regionEvidence,blankRaster} from './mirage-images.js';
import {clearModelCache,MODEL} from './mirage-runtime.js';
import {connectMirage} from './mirage-client.js';
export function setupMirage({getRows,getFile,getPicked,isBusy,setBusy,renderApp,save,openResearchReview,inspect,openResults}){
 const $=id=>document.getElementById(id),start=$('mirage-start'),stop=$('mirage-stop'),exp=$('mirage-export'),clear=$('mirage-clear'),msg=$('mirage-status'),list=$('mirage-results'),count=$('mirage-count'),bar=$('mirage-progress'),caption=$('mirage-caption'),seed=$('mirage-seed'),sample=$('mirage-sample'),random=$('mirage-random'),method=$('mirage-method'),mode=$('mirage-mode'),extra=$('mirage-extra'),trigger=$('mirage-trigger'),quick=$('mirage-cal-quick'),review=$('mirage-cal-review'),calOptions=$('mirage-cal-options'),size=$('mirage-size'),guideHelp=$('mirage-guided-help'),calHelp=$('mirage-cal-help'),labelHelp=$('mirage-label-help'),hybridHelp=$('mirage-hybrid-help'),reviewButton=$('mirage-review-sample'),importLabels=$('mirage-import-labels'),multiHelp=$('mirage-multi-help'),multiMirage=$('mirage-multi-mirage'),multiClip=$('mirage-multi-clip'),multiCaptioner=$('mirage-multi-captioner'),baselineStatus=$('mirage-baseline-status');
 let priorHybrid=null,priorMulti=null;
 const results=setupLocalResults({getRows,isBusy,inspect,save}),viewResults=$('mirage-view-results'),adaptive=$('mirage-adaptive'),screenHelp=$('mirage-screen-help');
 viewResults.onclick=()=>openResults();
 const labels=new Map();let reviewKey='';
 const labelKey=r=>r.path+'\0'+r.imageHash;
 const humanLabel=r=>labels.get(labelKey(r))||(r.decision==='keep'?'good':r.decision==='poor'?'poor':'unlabeled');
 function renderLabels(selected){const active=['calibration','guided','hybrid','multi','screen'].includes(method.value);calOptions.hidden=!active;calHelp.hidden=method.value!=='calibration';guideHelp.hidden=method.value!=='guided';hybridHelp.hidden=method.value!=='hybrid';multiHelp.hidden=!['multi','screen'].includes(method.value);screenHelp.hidden=method.value!=='screen';adaptive.disabled=running||isBusy();multiCaptioner.closest('label').hidden=method.value==='screen';for(const el of [multiMirage,multiClip,multiCaptioner])el.disabled=running||isBusy();if(['multi','screen'].includes(method.value)){const index=baselineIndex(priorHybrid,trigger.value.trim(),caption.checked),matched=selected.filter(r=>index.has(r.path+'\0'+r.imageHash+'\0'+(caption.checked?r.captionHash:null))).length;baselineStatus.textContent=method.value==='screen'&&priorMulti?'Experiment 6 report loaded; compatible technical and Mirage records will be reused.':matched?matched+' / '+selected.length+' matching Experiment 5 records available for reuse.':'Import Experiment 5 JSON to reuse matching Mirage and technical evidence.';}if(!active)return;const n=selected.filter(r=>humanLabel(r)!=='unlabeled').length;labelHelp.textContent=n+' / '+selected.length+' labeled · Research labels only; dataset decisions unchanged.';reviewButton.disabled=running||isBusy()||!selected.length;importLabels.disabled=running||isBusy()||!selected.length;reviewButton.textContent=n?'Continue Quick Review Sample':'Quick Review Sample'}
 reviewButton.onclick=()=>{if(running||isBusy())return;openResearchReview(selection(),humanLabel,(r,v)=>{labels.set(labelKey(r),v)})};
 importLabels.onchange=async e=>{const file=e.target.files?.[0];e.target.value='';if(!file||running||isBusy())return;try{if(file.size>100*1024*1024)throw Error('Report exceeds 100 MiB');const b=JSON.parse(await file.text());if(!/^preflight-mirage-browser-v[34567]$/.test(b.schema)||!Array.isArray(b.selected)||!Array.isArray(b.records))throw Error('Not a compatible Mirage report');const caps=new Map(b.records.map(r=>[r.image+'\0'+r.sha256,r.caption_sha256])),map=new Map(b.selected.map(r=>[r.image+'\0'+r.sha256,r.human_label]));if(b.schema==='preflight-mirage-browser-v5')priorHybrid=b;if(b.schema==='preflight-mirage-browser-v6')priorMulti=b;if(['preflight-mirage-browser-v6','preflight-mirage-browser-v7'].includes(b.schema)){results.setReport(b);viewResults.hidden=false;}let n=0;for(const r of getRows()){const k=labelKey(r),v=map.get(k);if(['good','poor','uncertain','unlabeled'].includes(v)&&caps.get(k)===r.captionHash){labels.set(k,v);n++}}render();say('Imported '+n+' research labels with matching image and caption hashes. Dataset decisions unchanged.')}catch(err){say('Label import failed: '+err.message)}};


 let report=null,controller=null,running=false;
 const seedValue=()=>Number.isInteger(Number(seed.value))&&seed.value!==''?Number(seed.value)>>>0:42;
 function pool(){const picked=getPicked();return getRows().filter(r=>!r.error&&(sample.value!=='selected'||picked.has(r.id)))}
 const sampleSize=()=>size.value==='all'?Math.min(1000,pool().length):Number(size.value);
 function selection(){return sampleSize()?chooseImages(pool(),seedValue(),sampleSize()):[]}
 function render(){const selected=selection(),n=selected.length;start.disabled=isBusy()||running||!n||n!==sampleSize();results.render();viewResults.disabled=running||isBusy();stop.disabled=!running;clear.disabled=running||isBusy();exp.disabled=running||!report;for(const el of [caption,seed,sample,random,method,mode,extra,trigger,quick,size])el.disabled=running||isBusy();mode.disabled=mode.disabled||method.value!=='optimized';extra.disabled=extra.disabled||method.value!=='optimized';trigger.disabled=trigger.disabled||method.value==='deep';count.textContent=n+' / '+sampleSize()+' test images · '+pool().length+' available · '+(sample.value==='selected'?'selected rows only':'random sample from whole dataset')+(['guided','hybrid','multi','screen'].includes(method.value)?' · '+selected.filter(r=>String(r.caption||'').trim()).length+' with captions'+(!caption.checked?' · caption access off (guided stages unavailable)':''):'');renderLabels(selected);if(!running)start.textContent=method.value==='screen'?'Run Experiment 7 · '+sampleSize()+' images':method.value==='multi'?'Run Experiment 6 · '+sampleSize()+' images':method.value==='hybrid'?'Run Experiment 5 · '+sampleSize()+' images':method.value==='guided'?'Run Experiment 4 · '+sampleSize()+' images':method.value==='calibration'?'Run Experiment 3 · '+sampleSize()+' images':method.value==='deep'?'Run original '+sampleSize()+'-image gauntlet':'Run optimized '+sampleSize()+'-image test'}
 const say=s=>{msg.textContent=s};
 function showStage(r){const details=document.createElement('details'),title=document.createElement('summary');title.textContent=r.image+' · '+r.stage.replaceAll('_',' ')+' · '+r.status+' · '+r.elapsed_ms+' ms';details.append(title);details.addEventListener('toggle',()=>{if(details.open&&!details.querySelector('pre')){const pre=document.createElement('pre');pre.textContent=JSON.stringify(r.summary,null,2);details.append(pre)}});list.append(details)}
 function progress(p){if(p.phase==='download')say('Downloading Mirage '+(p.loaded/1e6).toFixed(1)+' / '+(p.total/1e6).toFixed(1)+' MB');else if(p.phase==='cache')say('Verified cached model');else if(p.phase==='engine')say('Loading browser WebAssembly engine…');else if(p.phase==='fallback')say('Worker unavailable; using main-thread inference. Keep this tab visible.');else say('Loading Mirage weights…')}
 start.onclick=async()=>{
  if(running||isBusy())return;const selected=selection();if(!selected.length||selected.length!==sampleSize())return;
  if(method.value==='screen'){
   const started=Date.now(),enabled={mirage:multiMirage.checked,clip:multiClip.checked};
   controller=new AbortController();const signal=controller.signal;running=true;setBusy(true);renderApp();render();list.replaceChildren();bar.max=selected.length*SCREEN_STAGES.length;bar.value=0;
   report={schema:'preflight-mirage-browser-v7',experiment:'semantic-screen',started_utc:new Date(started).toISOString(),seed:seedValue(),sampling:sample.value,pool_count:pool().length,sample_size:selected.length,caption_access:caption.checked,config:{trigger:trigger.value.trim(),enabled,adaptive:adaptive.checked},selected:selected.map(r=>({image:r.path,sha256:r.imageHash,caption_sha256:caption.checked?r.captionHash:null,manual_decision:r.decision,human_label:humanLabel(r)})),records:[],complete:false};
   try{await runScreen({selected,allRows:getRows().filter(r=>!r.error),getFile,humanLabel,captionAccess:caption.checked,trigger:trigger.value.trim(),seed:seedValue(),baseline:priorHybrid,priorMulti,enabled,adaptive:adaptive.checked,signal,onStatus:say,onRecord:r=>{showStage(r);bar.value=report.records.length},report});const failed=Object.entries(report.model_runs??{}).filter(([,r])=>['unavailable','partial'].includes(r.status)).map(([k])=>k);say((report.complete?'Experiment 7 finished. ':signal.aborted?'Stopped. ':'Incomplete. ')+report.records.length+'/'+bar.max+' records'+(failed.length?' · unavailable/partial: '+failed.join(', '):'')+'. Open Results or export JSON.')}
   catch(e){report.error=String(e?.message||e);say('Experiment interrupted: '+report.error+' · Export partial JSON.')}
   finally{running=false;controller=null;setBusy(false);results.setReport(report);viewResults.hidden=false;renderApp();render()}
   return;
  }
  if(method.value==='multi'){
   const started=Date.now(),enabled={mirage:multiMirage.checked,clip:multiClip.checked,captioner:multiCaptioner.checked};
   if(!enabled.mirage&&!enabled.clip&&!enabled.captioner){say('Select at least one local AI model.');return}
   controller=new AbortController();const signal=controller.signal;running=true;setBusy(true);renderApp();render();list.replaceChildren();bar.max=selected.length*MULTI_STAGES.length;bar.value=0;
   report={schema:'preflight-mirage-browser-v6',experiment:'multi-model',started_utc:new Date(started).toISOString(),seed:seedValue(),sampling:sample.value,pool_count:pool().length,sample_size:selected.length,caption_access:caption.checked,config:{trigger:trigger.value.trim()},selected:selected.map(r=>({image:r.path,sha256:r.imageHash,caption_sha256:caption.checked?r.captionHash:null,manual_decision:r.decision,human_label:humanLabel(r)})),records:[],complete:false,visibility_events:[]};
   const vis=()=>report.visibility_events.push({at_ms:Date.now()-started,state:document.visibilityState});vis();document.addEventListener('visibilitychange',vis);
   try{await runMultiExperiment({selected,allRows:getRows().filter(r=>!r.error),getFile,humanLabel,captionAccess:caption.checked,trigger:trigger.value.trim(),seed:seedValue(),baseline:priorHybrid,enabled,signal,onStatus:say,onRecord:r=>{showStage(r);bar.value=report.records.length},report});const failed=Object.entries(report.model_runs??{}).filter(([,r])=>r.status==='unavailable').map(([k])=>k);say((report.complete?'Experiment 6 finished. ':signal.aborted?'Stopped. ':'Incomplete. ')+report.records.length+'/'+bar.max+' records'+(failed.length?' · unavailable: '+failed.join(', '):'')+'. Export JSON.')}
   catch(e){report.error=String(e?.message||e);say('Experiment interrupted: '+report.error+' · Export partial JSON.')}
   finally{document.removeEventListener('visibilitychange',vis);running=false;controller=null;setBusy(false);results.setReport(report);viewResults.hidden=false;renderApp();render()}
   return;
  }
  const deep=method.value==='deep',cal=method.value==='calibration',guided=method.value==='guided',hybrid=method.value==='hybrid',stages=deep?STAGES:cal?CAL_STAGES:guided?GUIDED_STAGES:hybrid?HYBRID_STAGES:OPT_STAGES,config={mode:mode.value,extra:extra.checked,trigger:trigger.value.trim(),...(cal?{quick:quick.checked,seed:seedValue()}: guided||hybrid?{seed:seedValue(),control_count:Math.min(hybrid?20:10,selected.length),blank_count:hybrid?Math.min(10,selected.length):0}:{})};const total=stages.length*selected.length,started=performance.now();const controls=new Set(guided||hybrid?chooseImages(selected,seedValue()^0x8a9f7321,config.control_count).map(r=>r.id):[]),blanks=new Set(hybrid?chooseImages(selected,seedValue()^0x82f73115,config.blank_count).map(r=>r.id):[]);
  controller=new AbortController();const signal=controller.signal;running=true;setBusy(true);renderApp();render();list.replaceChildren();bar.max=total;bar.value=0;
  report={schema:hybrid?'preflight-mirage-browser-v5':guided?'preflight-mirage-browser-v4':cal?'preflight-mirage-browser-v3':'preflight-mirage-browser-v2',experiment:deep?'original':cal?'calibration':guided?'caption-guided':hybrid?'hybrid':'optimized',model:MODEL,started_utc:new Date().toISOString(),seed:seedValue(),sampling:sample.value,pool_count:pool().length,sample_size:selected.length,caption_access:caption.checked,config:deep?null:config,stages,selected:selected.map(r=>({image:r.path,sha256:r.imageHash,manual_decision:r.decision,...(cal||guided||hybrid?{human_label:humanLabel(r)}:{}),...(guided||hybrid?{control:controls.has(r.id)}:{}),...(hybrid?{blank_control:blanks.has(r.id)}:{})})),records:[],complete:false,visibility_events:[]};
  const vis=()=>report.visibility_events.push({at_ms:Math.round(performance.now()-started),state:document.visibilityState});vis();document.addEventListener('visibilitychange',vis);
  let engine;
  try{
   engine=await connectMirage(progress,signal);report.runtime=engine.metadata;say('Model ready ('+engine.metadata.mode+', cache '+engine.metadata.cache+').');
   const api={technical,variant,degrade,rasterTechnical,hybridTechnical:ctx=>hybridTechnical(ctx,getFile(ctx.row.id)),region:(ctx,s,raw)=>regionEvidence(ctx,s,raw,getFile(ctx.row.id)),blank:blankRaster,other:r=>imageContext(getFile(r.id),r,''),describe:(image,options,keywords=null)=>engine.describe({rgb:image.rgb.slice(0),width:image.width,height:image.height,options,keywords})};
   if(hybrid){const all=getRows().filter(r=>!r.error),freq=new Map();if(caption.checked)for(const r of all)for(const tag of splitCaption(r.caption))freq.set(tag,(freq.get(tag)||0)+1);report.dataset_context={pool_count:all.length,nearest:selected.map(r=>({image:r.path,sha256:r.imageHash,neighbors:all.filter(o=>o.id!==r.id&&o.finger&&r.finger).map(o=>({image:o.path,sha256:o.imageHash,distance:distance(r.finger,o.finger)})).sort((a,b)=>a.distance-b.distance).slice(0,3),tag_frequencies:caption.checked?splitCaption(r.caption).map(tag=>({tag,count:freq.get(tag)})):null})),note:'Existing perceptual fingerprint distance and caption prevalence are descriptive, not rejection rules.'}}
   for(let i=0;i<selected.length;i++){
    signal.throwIfAborted();const r=selected[i],key={image:r.path,sha256:r.imageHash,caption_sha256:caption.checked?r.captionHash:null,manual_decision:r.decision,...(cal||guided||hybrid?{human_label:humanLabel(r)}:{}),...(guided||hybrid?{control:controls.has(r.id)}:{}),...(hybrid?{blank_control:blanks.has(r.id)}:{})};let ctx,error;
    try{ctx=await imageContext(getFile(r.id),r,caption.checked?r.caption:'')}catch(e){error=String(e?.message||e)}
    const ordered=cal&&i%2===1?[stages[0],stages[2],stages[1],...stages.slice(3)]:stages;
    for(const name of ordered){
     signal.throwIfAborted();say('Image '+(i+1)+'/'+selected.length+' · '+name.replaceAll('_',' '));if(deep||cal||guided||hybrid)await yieldBrowser();
     const result=error?{stage:name,status:'unavailable',summary:{reason:error},calls:[],elapsed_ms:0}:deep?await runStage(name,ctx,api,signal):cal?await runCalibrationStage(name,ctx,api,signal,config):guided?await runGuidedStage(name,ctx,api,signal,{...config,control:controls.has(r.id)}):hybrid?await runHybridStage(name,ctx,api,signal,{...config,control:controls.has(r.id),blank:blanks.has(r.id),other:selected.length>1?selected[(i+Math.floor(selected.length/2))%selected.length]:null}):await runOptimizedStage(name,ctx,api,signal,config);
     const record={...key,...result};report.records.push(record);showStage(record);bar.value=report.records.length;
    }
    await yieldBrowser();
   }
   report.complete=!signal.aborted&&report.records.length===total;
   const stats=timingSummary(report.records,Math.round(performance.now()-started));
   say('Test finished: '+report.records.length+'/'+total+' stage records · '+stats.call_count+' calls · '+(stats.wall_ms/1000).toFixed(1)+' s. Export JSON for calibration.');
  }catch(e){report.error=String(e?.message||e);say((signal.aborted?'Stopped. ':'Mirage unavailable: ')+report.error+' · '+report.records.length+' stage records available for export.')}
  finally{document.removeEventListener('visibilitychange',vis);try{engine?.close()}catch(e){report.cleanup_error=String(e)}report.finished_utc=new Date().toISOString();report.timing=timingSummary(report.records,Math.round(performance.now()-started));running=false;controller=null;setBusy(false);renderApp();render()}
 };
 stop.onclick=()=>{controller?.abort();say('Stopping Mirage…')};
 exp.onclick=()=>{if(report&&!running)save(report,'preflight-mirage-'+report.experiment+'.json').catch(e=>say('Export failed: '+e.message))};
 clear.onclick=async()=>say(await clearModelCache()?'Mirage model cache cleared.':'No persistent Mirage cache available or present.');
 random.onclick=()=>{const v=new Uint32Array(1);crypto.getRandomValues(v);seed.value=String(v[0]);render()};
 for(const el of [seed,sample,size,caption,trigger,multiMirage,multiClip,multiCaptioner,adaptive])el.onchange=render;
 method.onchange=()=>{size.value=['guided','hybrid','multi','screen'].includes(method.value)?'50':'10';render()};
 return {render}
}
