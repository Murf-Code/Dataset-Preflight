import test from 'node:test';
import assert from 'node:assert/strict';
import {activityView,createActivity,mergeDownloadFile} from '../src/local-activity.js';
import {readFile} from 'node:fs/promises';
test('actual file percentage disappears once file completes; model remains active',()=>{
 const f={file:'model.onnx',status:'progress',loaded:42,total:100};
 const d=activityView('model',f,4200,0);assert.equal(d.title,'Downloading model files');assert.equal(d.percent,42);assert.equal(d.clock,'0:04');
 const init=activityView('model',{...f,status:'done',loaded:100},5000,0);assert.equal(init.percent,null);assert.match(init.title,/initializing model/);assert.match(init.note,/All discovered files ready/);
 assert.equal(activityView('model',{...f,total:null},5000,0).percent,null);
});
test('waiting for model generation has no fabricated percentage or success state',()=>{const v=activityView('inference',null,65000,31000);assert.equal(v.title,'Analyzing image');assert.equal(v.clock,'1:05');assert.equal(v.percent,null);assert.match(v.note,/may be slow or stalled/)});
test('elapsed timer ticks independently of callbacks and cleans up on finish',()=>{
 let time=0,tick,cleared=0;const views=[];
 const a=createActivity({render:v=>views.push(v),now:()=>time,schedule:f=>{tick=f;return 7},unschedule:id=>{assert.equal(id,7);cleared++}});
 a.start();time=1000;a.stage('model');a.file({file:'model.onnx',status:'done'});time=40000;tick();assert.equal(views.at(-1).clock,'0:40');assert.match(views.at(-1).note,/39s/);
 a.stage('inference');assert.equal(views.at(-1).title,'Analyzing image');assert.equal(views.at(-1).percent,null);
 time=41000;const events=a.finish();assert.equal(cleared,1);assert.equal(views.at(-1),null);assert.deepEqual(events.map(e=>e.stage),['prepare','model','inference']);const n=views.length;tick();a.file({status:'done'});assert.equal(views.length,n);
});
test('activity UX is wired to runtime stage callbacks and cleaned up in finally',async()=>{
 const ui=await readFile(new URL('../src/local-vision-ui.js',import.meta.url),'utf8'),html=await readFile(new URL('../index.html',import.meta.url),'utf8'),engine=await readFile(new URL('../src/local-vision.js',import.meta.url),'utf8');
 assert.ok(ui.includes('progress:e=>activity.file(e),onStage:stage=>activity.stage(stage)'));assert.ok(ui.includes('finally{activity.finish();busy=false;sync()}'));assert.ok(html.includes('<progress id="local-activity-progress"'));assert.ok(engine.includes("onStage('inference');"));assert.ok(engine.includes("onStage('model');"));
});

test('parallel file callbacks combine bytes and rotate names on a fixed clock',()=>{const a={file:'encoder.onnx',status:'progress',loaded:20,total:100},b={file:'decoder.onnx',status:'progress',loaded:150,total:300};const first=activityView('model',[a,b],1000,0),second=activityView('model',[a,b],2200,0);assert.equal(first.detail,'Downloading encoder.onnx');assert.equal(second.detail,'Downloading decoder.onnx');assert.equal(first.percent,43);assert.equal(second.percent,43);assert.equal(activityView('model',[a,{...b,total:null}],2000,0).percent,null);assert.equal(activityView('model',[{...a,status:'done',loaded:100},b],2000,0).percent,63);assert.equal(mergeDownloadFile(a,{file:a.file,status:'done'}).loaded,100)});
test('rapid callbacks do not render until the next timer tick',()=>{const views=[];let time=0,tick;const a=createActivity({render:v=>views.push(v),now:()=>time,schedule:f=>{tick=f;return 1},unschedule:()=>{}});a.start();a.stage('model');const count=views.length;for(let i=1;i<=50;i++){a.file({file:'encoder.onnx',status:'progress',loaded:i,total:100});a.file({file:'decoder.onnx',status:'progress',loaded:2*i,total:200})}assert.equal(views.length,count);time=2000;tick();assert.equal(views.at(-1).percent,50);assert.equal(views.at(-1).detail,'Downloading decoder.onnx');a.finish()});
