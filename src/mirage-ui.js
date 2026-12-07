import {STAGES,chooseImages,runStage} from './mirage-gauntlet.js';
import {OPT_STAGES,runOptimizedStage,timingSummary} from './mirage-optimized.js';
import {CAL_STAGES,runCalibrationStage} from './mirage-calibration.js';
import {yieldBrowser} from './mirage-scheduler.js';
import {imageContext,technical,variant,degrade,rasterTechnical} from './mirage-images.js';
import {clearModelCache,MODEL} from './mirage-runtime.js';
import {connectMirage} from './mirage-client.js';
export function setupMirage({getRows,getFile,getPicked,isBusy,setBusy,renderApp,save}){
 const $=id=>document.getElementById(id),start=$('mirage-start'),stop=$('mirage-stop'),exp=$('mirage-export'),clear=$('mirage-clear'),msg=$('mirage-status'),list=$('mirage-results'),count=$('mirage-count'),bar=$('mirage-progress'),caption=$('mirage-caption'),seed=$('mirage-seed'),sample=$('mirage-sample'),random=$('mirage-random'),method=$('mirage-method'),mode=$('mirage-mode'),extra=$('mirage-extra'),trigger=$('mirage-trigger'),quick=$('mirage-cal-quick'),review=$('mirage-cal-review'),calOptions=$('mirage-cal-options');
 const labels=new Map();let reviewKey='';
 const labelKey=r=>r.path+'\0'+r.imageHash;
 const humanLabel=r=>labels.get(labelKey(r))||(r.decision==='keep'?'good':r.decision==='poor'?'poor':'unlabeled');
 function renderLabels(selected){const active=method.value==='calibration';calOptions.hidden=!active;if(!active)return;const k=selected.map(r=>labelKey(r)+'\0'+r.decision).join('\n');if(k!==reviewKey){reviewKey=k;review.replaceChildren();for(const r of selected){const box=document.createElement('label'),pic=document.createElement('img'),name=document.createElement('span'),sel=document.createElement('select');box.className='mirage-cal-label';if(r.thumb)pic.src=r.thumb;pic.alt='';pic.loading='lazy';name.textContent=r.path;for(const [value,title] of [['unlabeled','Unlabeled'],['good','Known good'],['poor','Known poor'],['uncertain','Uncertain']]){const o=document.createElement('option');o.value=value;o.textContent=title;sel.append(o)}sel.value=humanLabel(r);sel.onchange=()=>labels.set(labelKey(r),sel.value);box.append(pic,name,sel);review.append(box)}}for(const el of review.querySelectorAll('select'))el.disabled=running||isBusy()}

 let report=null,controller=null,running=false;
 const seedValue=()=>Number.isInteger(Number(seed.value))&&seed.value!==''?Number(seed.value)>>>0:42;
 function pool(){const picked=getPicked();return getRows().filter(r=>!r.error&&(sample.value!=='selected'||picked.has(r.id)))}
 function selection(){return chooseImages(pool(),seedValue())}
 function render(){const selected=selection(),n=selected.length;start.disabled=isBusy()||running||n!==10;stop.disabled=!running;clear.disabled=running||isBusy();exp.disabled=running||!report;for(const el of [caption,seed,sample,random,method,mode,extra,trigger,quick])el.disabled=running||isBusy();mode.disabled=mode.disabled||method.value!=='optimized';extra.disabled=extra.disabled||method.value!=='optimized';trigger.disabled=trigger.disabled||method.value==='deep';count.textContent=n+' / 10 test images · '+pool().length+' available · '+(sample.value==='selected'?'selected rows only':'random sample from whole dataset');renderLabels(selected);if(!running)start.textContent=method.value==='calibration'?'Run Experiment 3 · calibration':method.value==='deep'?'Run original 10-image gauntlet':'Run optimized 10-image test'}
 const say=s=>{msg.textContent=s};
 function showStage(r){const details=document.createElement('details'),title=document.createElement('summary');title.textContent=r.image+' · '+r.stage.replaceAll('_',' ')+' · '+r.status+' · '+r.elapsed_ms+' ms';details.append(title);details.addEventListener('toggle',()=>{if(details.open&&!details.querySelector('pre')){const pre=document.createElement('pre');pre.textContent=JSON.stringify(r.summary,null,2);details.append(pre)}});list.append(details)}
 function progress(p){if(p.phase==='download')say('Downloading Mirage '+(p.loaded/1e6).toFixed(1)+' / '+(p.total/1e6).toFixed(1)+' MB');else if(p.phase==='cache')say('Verified cached model');else if(p.phase==='engine')say('Loading browser WebAssembly engine…');else if(p.phase==='fallback')say('Worker unavailable; using main-thread inference. Keep this tab visible.');else say('Loading Mirage weights…')}
 start.onclick=async()=>{
  if(running||isBusy())return;const selected=selection();if(selected.length!==10)return;
  const deep=method.value==='deep',cal=method.value==='calibration',stages=deep?STAGES:cal?CAL_STAGES:OPT_STAGES,config={mode:mode.value,extra:extra.checked,trigger:trigger.value.trim(),...(cal?{quick:quick.checked,seed:seedValue()}: {})};const total=stages.length*selected.length,started=performance.now();
  controller=new AbortController();const signal=controller.signal;running=true;setBusy(true);renderApp();render();list.replaceChildren();bar.max=total;bar.value=0;
  report={schema:cal?'preflight-mirage-browser-v3':'preflight-mirage-browser-v2',experiment:deep?'original':cal?'calibration':'optimized',model:MODEL,started_utc:new Date().toISOString(),seed:seedValue(),sampling:sample.value,pool_count:pool().length,caption_access:caption.checked,config:deep?null:config,stages,selected:selected.map(r=>({image:r.path,sha256:r.imageHash,manual_decision:r.decision,...(cal?{human_label:humanLabel(r)}:{})})),records:[],complete:false,visibility_events:[]};
  const vis=()=>report.visibility_events.push({at_ms:Math.round(performance.now()-started),state:document.visibilityState});vis();document.addEventListener('visibilitychange',vis);
  let engine;
  try{
   engine=await connectMirage(progress,signal);report.runtime=engine.metadata;say('Model ready ('+engine.metadata.mode+', cache '+engine.metadata.cache+').');
   const api={technical,variant,degrade,rasterTechnical,describe:(image,options)=>engine.describe({rgb:image.rgb.slice(0),width:image.width,height:image.height,options})};
   for(let i=0;i<selected.length;i++){
    signal.throwIfAborted();const r=selected[i],key={image:r.path,sha256:r.imageHash,caption_sha256:caption.checked?r.captionHash:null,manual_decision:r.decision,...(cal?{human_label:humanLabel(r)}:{})};let ctx,error;
    try{ctx=await imageContext(getFile(r.id),r,caption.checked?r.caption:'')}catch(e){error=String(e?.message||e)}
    const ordered=cal&&i%2===1?[stages[0],stages[2],stages[1],...stages.slice(3)]:stages;
    for(const name of ordered){
     signal.throwIfAborted();say('Image '+(i+1)+'/10 · '+name.replaceAll('_',' '));if(deep||cal)await yieldBrowser();
     const result=error?{stage:name,status:'unavailable',summary:{reason:error},calls:[],elapsed_ms:0}:deep?await runStage(name,ctx,api,signal):cal?await runCalibrationStage(name,ctx,api,signal,config):await runOptimizedStage(name,ctx,api,signal,config);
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
 for(const el of [seed,sample,method])el.onchange=render;
 return {render}
}
