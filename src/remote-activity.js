// UI-only telemetry: host states and settled queue counts, never estimated GPU progress.
const stages={
 prepare:['Preparing AI review','Checking request eligibility and permissions.'],
 upload:['Uploading image','Waiting for Civitai to accept the private image.'],
 quote:['Getting price quote','Waiting for Civitai pricing. No assessment submitted.'],
 submit:['Submitting request','Waiting for Civitai to acknowledge the authorized workflow.'],
 pending:['Waiting in queue','Civitai reports the workflow is pending.'],
 processing:['AI assessing image','Civitai reports the workflow is processing.'],
 retrieve:['Retrieving result','Waiting for the released assessment and payment status.'],
 validate:['Checking result','Validating the response and recording the outcome.'],
 recover:['Recovering workflow','Checking a previous request without submitting a new one.'],
 spacing:['Waiting between tests','Respecting the diagnostic request spacing.']
};
export function remoteActivityView({stage='prepare',detail='',elapsedMs=0,idleMs=0,batch=null,stopping=false}={}){
 const [title,description]=stages[stage]||stages.prepare;
 const seconds=Math.max(0,Math.floor(elapsedMs/1000));
 const clock=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
 const valid=batch&&Number.isInteger(batch.total)&&batch.total>0&&Number.isInteger(batch.done)&&batch.done>=0&&batch.done<=batch.total;
 return {title:stopping?'Stopping after current operation':title,detail:detail||description,clock,
 note:stopping?'No new submissions will start. An in-flight request may still finish and cost Buzz.':idleMs>=30000?'No new host update for '+Math.floor(idleMs/1000)+'s. The request is still awaiting a response; it may be slow or stalled.':description,
 batch:valid?{...batch,percent:Math.round(batch.done/batch.total*100)}:null};
}
export function createRemoteActivity({render,now=()=>performance.now(),schedule=f=>setInterval(f,500),unschedule=id=>clearInterval(id)}){
 let started=null,updated=0,timer=null,stage='prepare',detail='',batch=null,stopping=false;
 function emit(){if(started!==null)render(remoteActivityView({stage,detail,elapsedMs:now()-started,idleMs:now()-updated,batch,stopping}))}
 return {
 start(){if(timer!==null)unschedule(timer);started=updated=now();stage='prepare';detail='';batch=null;stopping=false;emit();timer=schedule(emit)},
 stage(value,text=''){if(started===null)return;stage=value;detail=text;updated=now();emit()},
 batch(value){if(started===null)return;batch={...value};emit()},
 stop(){if(started===null)return;stopping=true;emit()},
 finish(){if(timer!==null)unschedule(timer);timer=null;started=null;render(null)}
 };
}
