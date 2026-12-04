import {probePersistence,persistenceLabel} from './storage-probe.js';
import {createActivity} from './local-activity.js';
import {renderCapabilities} from './capability-ui.js';
import {LOCAL_MODELS,localModelProfile,createLocalEngine,browserCapabilities,colorProbeAnswer,RUNTIME_VERSION} from './local-vision.js';
import {makeVisionChallenge} from './vision-diagnostic.js';
import {sha} from './core.js';
export function setupLocalVision({save,getBusy=()=>false}){
 const $=id=>document.getElementById(id),enginePromise=createLocalEngine();let caps=null,checkedAt=null,challenge=null,busy=false,records=[],storageProbe=null,previewUrl=null;
 function showPreview(){const synthetic=$('local-source').value==='synthetic',file=$('local-file').files[0];$('local-preview').hidden=!synthetic||!challenge;const image=$('local-file-preview');if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null}image.removeAttribute('src');image.hidden=true;if(!synthetic&&file){previewUrl=URL.createObjectURL(file);image.src=previewUrl;image.hidden=false}}

 const status=s=>$('local-vision-status').textContent=s;
 const activity=createActivity({render:view=>{
  const panel=$('local-activity');panel.hidden=!view;if(!view)return;
  for(const [id,value] of Object.entries({'local-activity-title':view.title,'local-activity-time':view.clock,'local-activity-detail':view.detail,'local-activity-note':view.note})){if($(id).textContent!==value)$(id).textContent=value}
  const bar=$('local-activity-progress');if(view.percent===null){bar.removeAttribute('value');bar.removeAttribute('aria-valuenow')}else{bar.value=view.percent;bar.setAttribute('aria-valuenow',String(view.percent))}
  const label=view.transfer+(view.percent===null?'':(view.transfer?' · ':'')+view.percent+'%');if($('local-activity-percent').textContent!==label)$('local-activity-percent').textContent=label;
 }});

 function sync(){
  const spec=LOCAL_MODELS[$('local-model').value],profile=localModelProfile($('local-model').value,$('local-device').value);for(const o of $('local-task').options)o.disabled=!spec.tasks.includes(o.value);
  if(!spec.tasks.includes($('local-task').value))$('local-task').value='caption';
  $('local-question').disabled=busy||$('local-task').value!=='question'||$('local-source').value==='synthetic';
  $('local-file').disabled=busy||$('local-source').value==='synthetic';
  for(const id of ['local-model','local-task','local-device','local-source','local-consent','local-probe','local-storage-probe'])$(id).disabled=busy;
  $('local-run').disabled=busy||!$('local-consent').checked;$('local-run').textContent=busy?'Working…':'Run one local test';$('local-release').disabled=busy;$('local-report').disabled=busy||(!caps&&!records.length&&!storageProbe);
  $('local-size').textContent=profile.label+' · approximately '+profile.weightMB+' MB of weights, plus runtime and metadata. Cache reuse is not guaranteed.';
 }
 $('local-storage-probe').onclick=async()=>{if(busy||getBusy())return;busy=true;sync();const panel=$('local-storage-results');panel.hidden=false;panel.textContent='Checking storage permissions…';try{storageProbe=await probePersistence();const head=document.createElement('strong');head.textContent=storageProbe.originType==='opaque'?'Sandboxed browser origin':storageProbe.originType==='named'?'Named browser origin':'Origin type unknown';const grid=document.createElement('dl');grid.className='capability-grid';for(const [key,label] of [['cacheStorage','Cache Storage'],['indexedDB','IndexedDB'],['opfs','Private file storage (OPFS)'],['localStorage','Local storage (small data)']]){const result=storageProbe.methods[key],row=document.createElement('div'),name=document.createElement('dt'),value=document.createElement('dd');row.className='capability-row';name.className='capability-label';name.textContent=label;value.className='capability-value';value.textContent=persistenceLabel(result);value.dataset.tone=['written','retained'].includes(result.state)?'yes':'no';row.append(name,value);grid.append(row)}const note=document.createElement('small');note.className='capability-note';note.textContent='Tiny marker only. Refresh normally, then run this test again to check whether the marker was retained. A successful marker is not proof that hundreds of MB of model weights can be stored.';panel.replaceChildren(head,grid,note)}catch(e){panel.textContent='Storage check failed: '+String(e.message)}finally{busy=false;sync()}};
 $('local-probe').onclick=async()=>{if(busy||getBusy())return;busy=true;sync();try{caps=await browserCapabilities();checkedAt=new Date().toISOString();renderCapabilities($('local-capabilities'),caps);status('Browser capability probe finished.')}catch(e){status(String(e.message))}finally{busy=false;sync()}};
 for(const id of ['local-model','local-task','local-source','local-device','local-consent'])$(id).onchange=sync;
 $('local-source').onchange=()=>{sync();showPreview()};$('local-file').onchange=showPreview;
 $('local-run').onclick=async()=>{
  if(busy||getBusy()||!$('local-consent').checked)return;
  busy=true;sync();let entry=null;activity.start();$('local-output').textContent='';status('Local test running · no Buzz used');
  try{
   caps=await browserCapabilities();checkedAt=new Date().toISOString();renderCapabilities($('local-capabilities'),caps);
   const key=$('local-model').value,task=$('local-task').value,device=$('local-device').value,synthetic=$('local-source').value==='synthetic';
   let blob,expected=null,prompt=$('local-question').value;
   if(synthetic){if(!challenge){challenge=await makeVisionChallenge($('local-preview'));$('local-preview').hidden=false}blob=new Blob([challenge.bytes],{type:'image/png'});expected=challenge.expected;if(task==='question')prompt='What color is the upper shape? Reply with only the color.'}
   else{blob=$('local-file').files[0];if(!blob)throw Error('Choose a local image first')}showPreview();
   // Decode and bound input before model load; no image is sent to a remote service.
   const bmp=await createImageBitmap(blob);try{if(bmp.width*bmp.height>16*1024*1024)throw Error('Pilot supports images up to 16 megapixels')}finally{bmp.close()}
   entry={at:new Date().toISOString(),model:LOCAL_MODELS[key].id,revision:LOCAL_MODELS[key].revision,task,device,source:synthetic?'synthetic':'local-file',imageHash:await sha(await blob.arrayBuffer()),expected,prompt:task==='question'?prompt:undefined,capabilities:caps};
   status('Loading model or reusing cached weights…');const engine=await enginePromise;
   const result=await engine.run({key,task,device,blob,prompt,consent:true,capabilities:caps,progress:e=>activity.file(e),onStage:stage=>activity.stage(stage)});
   Object.assign(entry,result,{stages:activity.events});if(synthetic&&task==='question')entry.colorProbe=colorProbeAnswer(result.output,expected.upper_color);
   records.push(entry);$('local-output').textContent=result.output;
   status('Completed · '+(result.warm?'warm in-memory':'model initialization')+' '+result.loadMs+' ms · inference '+result.inferenceMs+' ms'+(entry.colorProbe?' · color probe '+entry.colorProbe.outcome:''));
  }catch(e){const error=String(e?.message??e).slice(0,1000);records.push({...entry,at:new Date().toISOString(),error,diagnostic:e?.localDiagnostic??null,stages:activity.events});status('Local pilot failed: '+error+' (no remote fallback).')}finally{activity.finish();busy=false;sync()}
 };
 $('local-release').onclick=async()=>{if(busy)return;try{await (await enginePromise).release();status('Released model memory. Browser weight cache is unchanged.')}catch(e){status(e.message)}};
 $('local-report').onclick=()=>{if(!busy&&(caps||records.length||storageProbe))return save({schema:'preflight-local-vision-v1',runtimeVersion:RUNTIME_VERSION,capabilities:caps,capabilitiesCheckedAt:checkedAt,records,storageProbe},'preflight-local-vision.json').catch(e=>status(e.message))};
 renderCapabilities($('local-capabilities'),caps);sync();
}
