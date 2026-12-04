import {IQA_MODELS,IQA_PENDING,IQA_REV,createIqaModel,rankRows} from './iqa-benchmark.js';
import {createActivity} from './local-activity.js';
import {sha} from './core.js';
export function setupIqa({save,getBusy=()=>false,setBusy=()=>{}}){
 const $=id=>document.getElementById(id);let busy=false,stop=false,records=[],cohort=null;
 const status=t=>$('iqa-status').textContent=t;
 for(const [key,m] of Object.entries(IQA_MODELS)){const o=document.createElement('option');o.value=key;o.textContent=m.name+' · ~'+m.mb+' MB';$('iqa-model').append(o)}
 for(const p of IQA_PENDING){const li=document.createElement('li');li.textContent=p;$('iqa-pending').append(li)}
 const activity=createActivity({render:v=>{$('iqa-activity').hidden=!v;if(!v)return;$('iqa-stage').textContent=v.title;$('iqa-time').textContent=v.clock;$('iqa-detail').textContent=v.detail;$('iqa-note').textContent=v.note;const p=$('iqa-progress');if(v.percent===null)p.removeAttribute('value');else p.value=v.percent;$('iqa-transfer').textContent=v.transfer||''}});
 function sync(){for(const id of ['iqa-model','iqa-device','iqa-files','iqa-consent','iqa-reset'])$(id).disabled=busy;$('iqa-run').disabled=busy||!$('iqa-consent').checked||(!$('iqa-files').files.length&&!cohort);$('iqa-stop').hidden=!busy;$('iqa-report').disabled=busy||!records.length;const selected=$('iqa-model').value;$('iqa-size').textContent=selected==='all'?'All seven ONNX candidates · ~2.21 GB total weights. Models load one at a time.':('Selected weights ~'+IQA_MODELS[selected].mb+' MB.');}
 function render(){const root=$('iqa-results');root.replaceChildren();for(const key of Object.keys(IQA_MODELS)){const rows=records.filter(r=>r.model===key&&r.device===$('iqa-device').value);if(!rows.length)continue;const group=document.createElement('details');group.open=true;const h=document.createElement('summary');h.textContent=IQA_MODELS[key].name+' · '+rows.filter(r=>Number.isFinite(r.score)).length+' scored';group.append(h);for(const r of [...rankRows(rows),...rows.filter(r=>!Number.isFinite(r.score))]){const row=document.createElement('div');row.className='capability-row';const n=document.createElement('span');n.textContent=r.name||'Model initialization';const v=document.createElement('strong');v.textContent=Number.isFinite(r.score)?r.score.toFixed(4)+' · '+(r.inferenceMs/1000).toFixed(2)+' s':r.error;row.append(n,v);group.append(row)}root.append(group)}}
 $('iqa-files').onchange=()=>{cohort=null;records=[];render();sync()};
 for(const id of ['iqa-model','iqa-consent'])$(id).onchange=sync;
 $('iqa-device').onchange=()=>{render();sync()};
 $('iqa-reset').onclick=()=>{if(busy)return;cohort=null;records=[];$('iqa-files').value='';render();sync();status('Choose a new comparison set.')};
 $('iqa-stop').onclick=()=>{stop=true;status('Stopping after current operation; no next model or image will start.')};
 $('iqa-report').onclick=()=>save({schema:'preflight-iqa-benchmark-v1',revision:IQA_REV,records,cohort:cohort?.map(({name,hash})=>({name,hash}))},'preflight-iqa-benchmark.json').catch(e=>status(e.message));
 $('iqa-run').onclick=async()=>{if(busy||getBusy()||!$('iqa-consent').checked)return;busy=true;stop=false;sync();setBusy(true);let done=0;try{
 if(!cohort){const files=[...$('iqa-files').files];if(!files.length||files.length>30)throw Error('Select 1–30 test images');const next=[];for(const file of files){if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>20*1024*1024)throw Error('Use PNG, JPEG or WebP under 20 MiB');next.push({name:file.name,hash:await sha(await file.arrayBuffer()),file})}cohort=next}
 const keys=$('iqa-model').value==='all'?Object.keys(IQA_MODELS):[$('iqa-model').value],device=$('iqa-device').value;
 for(const key of keys){if(stop)break;let model;activity.start();status('Loading '+IQA_MODELS[key].name+' · no Buzz');const started=performance.now();try{model=await createIqaModel(key,{device,progress:e=>activity.file(e),stage:s=>activity.stage(s)});const loadMs=Math.round(performance.now()-started);for(const item of cohort){if(stop)break;status(IQA_MODELS[key].name+' · '+item.name);const t=performance.now();let result;try{result=await model.score(item.file)}catch(e){result={error:String(e.message).slice(0,400)}}records=records.filter(r=>!(r.model===key&&r.hash===item.hash&&r.name===item.name&&r.device===device));records.push({model:key,device,name:item.name,hash:item.hash,loadMs,inferenceMs:Math.round(performance.now()-t),...result});done++;render()}}catch(e){records.push({model:key,device,error:String(e.message).slice(0,400)});render()}finally{try{await model?.dispose()}finally{activity.finish()}}}
 status((stop?'Stopped':'Finished')+' · '+done+' image assessments attempted. Raw scores are model-specific; lower means worse within each model. No dataset decisions changed.');
 }catch(e){status(String(e.message))}finally{busy=false;setBusy(false);sync()}};
 sync()
}
