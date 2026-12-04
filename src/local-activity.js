// File percentages are measured; the overall job has no reliable percentage.
const STAGES={
 prepare:['Preparing test','Checking browser and selected image.'],
 runtime:['Starting local runtime','Loading the browser inference engine.'],
 processor:['Loading image processor','Preparing model configuration and tokenizer.'],
 model:['Loading and initializing model','Waiting for model weights and inference sessions to initialize.'],
 image:['Processing image','Preparing image tensors for the model.'],
 inference:['Analyzing image','Waiting for the model to generate its answer.'],
 decode:['Finishing result','Decoding the model response.']
};
export function activityView(stage,file,elapsedMs,idleMs){
 const [title,detail]=STAGES[stage]||STAGES.prepare;
 const ms=Math.max(0,Math.floor(elapsedMs/1000)),clock=Math.floor(ms/60)+':'+String(ms%60).padStart(2,'0');
 const downloading=file&&['initiate','download','progress'].includes(file.status);
 const percent=downloading&&Number.isFinite(file.loaded)&&Number.isFinite(file.total)&&file.total>0?Math.max(0,Math.min(100,Math.round(file.loaded/file.total*100))):null;
 const lastFile=file?.status==='done'?'Last file finished: '+file.file:null;
 return {title:downloading?'Downloading model files':title,detail:downloading?'Downloading '+file.file:detail,clock,percent,lastFile,note:idleMs>=30000?'No new runtime update for '+Math.floor(idleMs/1000)+'s. The operation has not returned; it may be slow or stalled.':lastFile||'Time shown is elapsed, not an estimate of time remaining.'};
}
export function createActivity({render,now=()=>performance.now(),schedule=(f)=>setInterval(f,250),unschedule=id=>clearInterval(id)}){
 let started=null,updated=0,stage='prepare',file=null,timer=null,events=[];
 const emit=()=>{if(started!==null)render(activityView(stage,file,now()-started,now()-updated))};
 return {
  start(){if(timer!==null)unschedule(timer);started=updated=now();stage='prepare';file=null;events=[{stage,elapsedMs:0}];emit();timer=schedule(emit)},
  stage(value){if(started===null||!Object.hasOwn(STAGES,value))return;stage=value;file=null;updated=now();events.push({stage,elapsedMs:Math.round(updated-started)});emit()},
  file(value){if(started===null)return;file=value;updated=now();emit()},
  finish(){if(timer!==null)unschedule(timer);timer=null;started=null;render(null);return events.slice()},
  get events(){return events.slice()}
 }
}
