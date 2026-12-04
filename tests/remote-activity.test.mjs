import test from 'node:test';
import assert from 'node:assert/strict';
import {remoteActivityView,createRemoteActivity} from '../src/remote-activity.js';
test('host state is explicit and elapsed time is not a guessed inference percentage',()=>{
 const v=remoteActivityView({stage:'processing',elapsedMs:75000,idleMs:32000,detail:'test model'});
 assert.equal(v.title,'AI assessing image');assert.equal(v.clock,'1:15');assert.equal(v.batch,null);assert.match(v.note,/32s/);assert.match(v.note,/may be slow or stalled/);
 assert.match(remoteActivityView({stage:'pending'}).title,/Waiting in queue/);
 assert.match(remoteActivityView({stage:'quote'}).note,/No assessment submitted/);
});
test('queue counts measure completed requests and stop preserves pending activity',()=>{
 let time=0,tick,cleared=0;const views=[];
 const a=createRemoteActivity({render:v=>views.push(v),now:()=>time,schedule:f=>{tick=f;return 1},unschedule:()=>cleared++});
 a.start();a.batch({done:3,total:12,rated:2,unrated:1,spent:7});a.stage('submit','model');time=32000;tick();
 assert.equal(views.at(-1).batch.percent,25);assert.match(views.at(-1).note,/32s/);
 a.stop();assert.equal(views.at(-1).title,'Stopping after current operation');assert.match(views.at(-1).note,/may still finish and cost Buzz/);
 a.stage('processing');assert.match(views.at(-1).title,/Stopping/);a.finish();assert.equal(cleared,1);assert.equal(views.at(-1),null);const n=views.length;tick();assert.equal(views.length,n);
});
