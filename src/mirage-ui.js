import {STAGES,chooseImages,runStage} from './mirage-gauntlet.js';
import {imageContext,technical,variant} from './mirage-images.js';
import {clearModelCache,MODEL} from './mirage-runtime.js';
import {connectMirage} from './mirage-client.js';
export function setupMirage({getRows,getFile,getPicked,isBusy,setBusy,renderApp,save}){
 const $=id=>document.getElementById(id),start=$('mirage-start'),stop=$('mirage-stop'),exp=$('mirage-export'),clear=$('mirage-clear'),msg=$('mirage-status'),list=$('mirage-results'),count=$('mirage-count'),bar=$('mirage-progress'),caption=$('mirage-caption'),seed=$('mirage-seed');
 let report=null,controller=null,running=false;
 function selection(){const rows=getRows(),picked=getPicked();return chooseImages(picked.size?rows.filter(r=>picked.has(r.id)):rows,Number(seed.value)||42)}
 function render(){const n=selection().length;start.disabled=isBusy()||running||n!==10;stop.disabled=!running;clear.disabled=running||isBusy();exp.disabled=running||!report;caption.disabled=running;seed.disabled=running;count.textContent=n+' / 10 images available (selected images if any; otherwise seeded sample).'}
 const say=s=>{msg.textContent=s};
 function showStage(r){const details=document.createElement('details'),title=document.createElement('summary'),pre=document.createElement('pre');title.textContent=r.image+' · '+r.stage.replaceAll('_',' ')+' · '+r.status+' · '+r.elapsed_ms+' ms';pre.textContent=JSON.stringify(r.summary,null,2);details.append(title,pre);list.append(details)}
 function progress(p){if(p.phase==='download')say('Downloading Mirage '+(p.loaded/1e6).toFixed(1)+' / '+(p.total/1e6).toFixed(1)+' MB');else if(p.phase==='cache')say('Verified cached model');else if(p.phase==='engine')say('Loading browser WebAssembly engine…');else if(p.phase==='fallback')say('Worker unavailable; trying main-thread inference. '+p.reason);else say('Loading Mirage weights…')}
 start.onclick=async()=>{
  if(running||isBusy())return;const selected=selection();if(selected.length!==10)return;
  controller=new AbortController();const signal=controller.signal;running=true;setBusy(true);renderApp();render();list.replaceChildren();bar.value=0;
  report={schema:'preflight-mirage-browser-v1',model:MODEL,started_utc:new Date().toISOString(),seed:Number(seed.value)||42,caption_access:caption.checked,stages:STAGES,selected:selected.map(r=>({image:r.path,sha256:r.imageHash,manual_decision:r.decision})),records:[],complete:false};
  let engine;
  try{
   engine=await connectMirage(progress,signal);report.runtime=engine.metadata;say('Model ready ('+engine.metadata.mode+', cache '+engine.metadata.cache+').');
   const api={technical,variant,describe:(image,options)=>engine.describe({rgb:image.rgb.slice(0),width:image.width,height:image.height,options})};
   for(let i=0;i<selected.length;i++){
    signal.throwIfAborted();const r=selected[i],key={image:r.path,sha256:r.imageHash,caption_sha256:caption.checked?r.captionHash:null,manual_decision:r.decision};let ctx,error;
    try{ctx=await imageContext(getFile(r.id),r,caption.checked?r.caption:'')}catch(e){error=String(e?.message||e)}
    for(const name of STAGES){
     signal.throwIfAborted();say('Image '+(i+1)+'/10 · '+name.replaceAll('_',' '));await new Promise(r=>setTimeout(r,0));
     const result=error?{stage:name,status:'unavailable',summary:{reason:error},calls:[],elapsed_ms:0}:await runStage(name,ctx,api,signal);
     const record={...key,...result};report.records.push(record);showStage(record);bar.value=report.records.length;
    }
   }
   report.complete=!signal.aborted&&report.records.length===120;say('Gauntlet finished: '+report.records.length+'/120 stage records. Export the JSON for calibration.');
  }catch(e){report.error=String(e?.message||e);say((signal.aborted?'Stopped. ':'Mirage unavailable: ')+report.error+' · '+report.records.length+' stage records available for export.')}
  finally{try{engine?.close()}catch(e){report.cleanup_error=String(e)}report.finished_utc=new Date().toISOString();running=false;controller=null;setBusy(false);renderApp();render()}
 };
 stop.onclick=()=>{controller?.abort();say('Stopping Mirage…')};
 exp.onclick=()=>{if(report&&!running)save(report,'preflight-mirage-gauntlet.json').catch(e=>say('Export failed: '+e.message))};
 clear.onclick=async()=>say(await clearModelCache()?'Mirage model cache cleared.':'No persistent Mirage cache available or present.');
 seed.onchange=render;
 return {render}
}
