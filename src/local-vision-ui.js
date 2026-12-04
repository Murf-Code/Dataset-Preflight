import {renderCapabilities} from './capability-ui.js';
import {LOCAL_MODELS,createLocalEngine,browserCapabilities,colorProbeAnswer,RUNTIME_VERSION} from './local-vision.js';
import {makeVisionChallenge} from './vision-diagnostic.js';
import {sha} from './core.js';
export function setupLocalVision({save,getBusy=()=>false}){
 const $=id=>document.getElementById(id),enginePromise=createLocalEngine();let caps=null,checkedAt=null,challenge=null,busy=false,records=[];
 const status=s=>$('local-vision-status').textContent=s;
 function sync(){
  const spec=LOCAL_MODELS[$('local-model').value];for(const o of $('local-task').options)o.disabled=!spec.tasks.includes(o.value);
  if(!spec.tasks.includes($('local-task').value))$('local-task').value='caption';
  $('local-question').disabled=busy||$('local-task').value!=='question'||$('local-source').value==='synthetic';
  $('local-file').disabled=busy||$('local-source').value==='synthetic';
  for(const id of ['local-model','local-task','local-device','local-source','local-consent','local-probe'])$(id).disabled=busy;
  $('local-run').disabled=busy||!$('local-consent').checked;$('local-release').disabled=busy;$('local-report').disabled=busy||(!caps&&!records.length);
  $('local-size').textContent='Selected weights approximately '+spec.weightMB+' MB, plus runtime and metadata. Cache reuse is not guaranteed.';
 }
 $('local-probe').onclick=async()=>{if(busy||getBusy())return;busy=true;sync();try{caps=await browserCapabilities();checkedAt=new Date().toISOString();renderCapabilities($('local-capabilities'),caps);status('Browser capability probe finished.')}catch(e){status(String(e.message))}finally{busy=false;sync()}};
 for(const id of ['local-model','local-task','local-source','local-consent'])$(id).onchange=sync;
 $('local-run').onclick=async()=>{
  if(busy||getBusy()||!$('local-consent').checked)return;
  busy=true;sync();let entry=null;
  try{
   caps=await browserCapabilities();checkedAt=new Date().toISOString();renderCapabilities($('local-capabilities'),caps);
   const key=$('local-model').value,task=$('local-task').value,device=$('local-device').value,synthetic=$('local-source').value==='synthetic';
   let blob,expected=null,prompt=$('local-question').value;
   if(synthetic){if(!challenge){challenge=await makeVisionChallenge($('local-preview'));$('local-preview').hidden=false}blob=new Blob([challenge.bytes],{type:'image/png'});expected=challenge.expected;if(task==='question')prompt='What color is the upper shape? Reply with only the color.'}
   else{blob=$('local-file').files[0];if(!blob)throw Error('Choose a local image first')}
   // Decode and bound input before model load; no image is sent to a remote service.
   const bmp=await createImageBitmap(blob);try{if(bmp.width*bmp.height>16*1024*1024)throw Error('Pilot supports images up to 16 megapixels')}finally{bmp.close()}
   entry={at:new Date().toISOString(),model:LOCAL_MODELS[key].id,revision:LOCAL_MODELS[key].revision,task,device,source:synthetic?'synthetic':'local-file',imageHash:await sha(await blob.arrayBuffer()),expected,prompt:task==='question'?prompt:undefined,capabilities:caps};
   status('Loading model or reusing cached weights…');const engine=await enginePromise;
   const result=await engine.run({key,task,device,blob,prompt,consent:true,capabilities:caps,progress:e=>status(e.file+' · '+e.status+(e.total&&e.loaded!==null?' · '+Math.round(e.loaded/e.total*100)+'%':''))});
   Object.assign(entry,result);if(synthetic&&task==='question')entry.colorProbe=colorProbeAnswer(result.output,expected.upper_color);
   records.push(entry);$('local-output').textContent=result.output;
   status('Completed · '+(result.warm?'warm in-memory':'model initialization')+' '+result.loadMs+' ms · inference '+result.inferenceMs+' ms'+(entry.colorProbe?' · color probe '+entry.colorProbe.outcome:''));
  }catch(e){const error=String(e?.message??e).slice(0,1000);records.push({...entry,at:new Date().toISOString(),error});status('Local pilot failed: '+error+' (no remote fallback).')}finally{busy=false;sync()}
 };
 $('local-release').onclick=async()=>{if(busy)return;try{await (await enginePromise).release();status('Released model memory. Browser weight cache is unchanged.')}catch(e){status(e.message)}};
 $('local-report').onclick=()=>{if(!busy&&(caps||records.length))return save({schema:'preflight-local-vision-v1',runtimeVersion:RUNTIME_VERSION,capabilities:caps,capabilitiesCheckedAt:checkedAt,records},'preflight-local-vision.json').catch(e=>status(e.message))};
 renderCapabilities($('local-capabilities'),caps);sync();
}
