import test from 'node:test';
import assert from 'node:assert/strict';
import {activityView,createActivity} from '../src/local-activity.js';
import {readFile} from 'node:fs/promises';
test('actual file percentage disappears once file completes; model remains active',()=>{
 const f={file:'model.onnx',status:'progress',loaded:42,total:100};
 const d=activityView('model',f,4200,0);assert.equal(d.title,'Downloading model files');assert.equal(d.percent,42);assert.equal(d.clock,'0:04');
 const init=activityView('model',{...f,status:'done',loaded:100},5000,0);assert.equal(init.percent,null);assert.match(init.title,/initializing model/);assert.match(init.note,/Last file finished/);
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
