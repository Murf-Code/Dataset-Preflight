// Download callbacks arrive concurrently for different files. Aggregate observed bytes,
// not the last callback's percentage, and render at a fixed cadence.
const STAGES={
 prepare:['Preparing test','Checking browser and selected image.'],
 runtime:['Starting local runtime','Loading the browser inference engine.'],
 processor:['Loading image processor','Preparing model configuration and tokenizer.'],
 model:['Loading and initializing model','Waiting for model weights and inference sessions to initialize.'],
 image:['Processing image','Preparing image tensors for the model.'],
 inference:['Analyzing image','Waiting for the model to generate its answer.'],
 decode:['Finishing result','Decoding the model response.']
};
const bytes=n=>Number.isFinite(n)&&n>=0?n:null;
const fmt=n=>(n/1e6).toFixed(1)+' MB';
export function mergeDownloadFile(previous,event){
 const total=bytes(event.total)??previous?.total??null;
 const loaded=bytes(event.loaded)??previous?.loaded??null;
 const status=previous?.status==='done'?'done':event.status;
 return {file:event.file,status,total,loaded:status==='done'&&total!==null?total:total!==null&&loaded!==null?Math.min(total,Math.max(previous?.loaded??0,loaded)):loaded};
}
export function activityView(stage,files,elapsedMs,idleMs){
 const [title,detail]=STAGES[stage]||STAGES.prepare;
 const seconds=Math.max(0,Math.floor(elapsedMs/1000)),clock=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
 const observed=Array.isArray(files)?files:files?[files]:[];
 const active=observed.filter(f=>['initiate','download','progress'].includes(f.status));
 const done=observed.filter(f=>f.status==='done').length;
 const known=observed.filter(f=>bytes(f.total)!==null&&f.total>0);
 const total=known.reduce((n,f)=>n+f.total,0);
 const loaded=known.reduce((n,f)=>n+(f.status==='done'?f.total:Math.min(f.total,bytes(f.loaded)??0)),0);
 const unknown=observed.length-known.length;
 const downloading=active.length>0;
 const selected=downloading?active[Math.floor(seconds/2)%active.length]:null;
 const percent=downloading&&!unknown&&total>0?Math.round(100*loaded/total):null;
 const transfer=downloading?(total>0?fmt(loaded)+' / '+fmt(total)+' of known files':'Waiting for file sizes'):'';
 return {title:downloading?'Downloading model files':title,detail:downloading?'Downloading '+selected.file:detail,clock,percent,transfer,
 note:idleMs>=30000?'No new runtime update for '+Math.floor(idleMs/1000)+'s. The operation has not returned; it may be slow or stalled.':downloading?active.length+' active · '+done+' of '+observed.length+' discovered files ready. Totals may grow as files are discovered.':done?'All discovered files ready. Waiting for initialization or the next stage.':'Time shown is elapsed, not an estimate of time remaining.'};
}
export function createActivity({render,now=()=>performance.now(),schedule=(f)=>setInterval(f,250),unschedule=id=>clearInterval(id)}){
 let started=null,updated=0,stage='prepare',timer=null,events=[],files=new Map();
 const emit=()=>{if(started!==null)render(activityView(stage,[...files.values()],now()-started,now()-updated))};
 return {
  start(){if(timer!==null)unschedule(timer);started=updated=now();stage='prepare';files.clear();events=[{stage,elapsedMs:0}];emit();timer=schedule(emit)},
  stage(value){if(started===null||!Object.hasOwn(STAGES,value))return;stage=value;files.clear();updated=now();events.push({stage,elapsedMs:Math.round(updated-started)});emit()},
  file(value){if(started===null||!value?.file)return;files.set(value.file,mergeDownloadFile(files.get(value.file),value));updated=now();},
  finish(){if(timer!==null)unschedule(timer);timer=null;started=null;files.clear();render(null);return events.slice()},
  get events(){return events.slice()}
 }
}
