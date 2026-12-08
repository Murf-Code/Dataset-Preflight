import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeLoss100,groupWatchers,lossStatus,scanPlan,WATCH_PROTOCOL} from '../src/aurora100-loss-watch.js';
import {LossWatch} from '../src/probe-loss-watch.js';
import {matchAnalysis,reviewExplanation} from '../src/local-analysis-results.js';
test('whole dataset first, group replay exactly matches a watcher for identical membership',()=>{
 const histories=Array.from({length:12},(_,i)=>Array.from({length:10},(_,j)=>({epoch:j+1,t:.5125,raw_loss:i===11?2:.1})));
 const g=new LossWatch();for(let ep=1;ep<=10;ep++){for(let i=0;i<12;i++)g.observe(String(i),ep,.5125,histories[i][ep-1].raw_loss);g.boundary(ep)}
 const [same]=groupWatchers([histories.map((_,i)=>i)],histories,10);assert.deepEqual(same.latest,g.latest);
 assert.equal(lossStatus(same.latest['11'],12).status,'red');
 assert.equal(lossStatus(same.latest['11'],3).status,'yellow');
 const split=groupWatchers([[0,1,2,3,4,5],[6,7,8,9,10,11]],histories,10);
 assert.notEqual(split[1].latest['11'].mean_residual,g.latest['11'].mean_residual);
 assert.equal(lossStatus({...same.latest['11'],release_votes:1},12).status,'yellow');
});
test('real training loop uses every image each epoch, no folds, no extra denoiser draws, grouping only after initial epochs',async()=>{
 const rows=Array.from({length:10},(_,i)=>({path:String(i),imageHash:String(i).padStart(64,'0'),captionHash:'a'.repeat(64),caption:'cat',decision:i===0?'keep':'auto',file:{id:i}}));
 const h=new Float32Array(131072),e=new Float32Array(32768),bad=new Float32Array(32768).fill(1);
 const phases=[],seen=[];let released=false;
 const engine={backend:'cpu',backend_detail:'fixture',encodeImage:async f=>f.id,encodeText:async()=>({original_tokens:1,retained_tags:1,total_tags:1}),finishEncoding:async()=>{released=true},predict:async(i,_c,t,s)=>{assert.ok(released);seen.push([i,t,s]);return {features:h,residual:i===9?bad:e}}};
 const report=await analyzeLoss100({rows,engine,mode:'quick',signal:new AbortController().signal,progress:p=>phases.push(p)});
 assert.equal(report.method,WATCH_PROTOCOL);assert.equal(report.complete,true);assert.equal(report.records.length,10);assert.equal(report.calls.denoiser,160);assert.equal(report.calls.optimizer,160);assert.equal(report.calls.control_optimizer,160);assert.equal(report.protocol.rank,16);assert.equal(report.protocol.adapter_parameters,10240);assert.ok(report.records.every(r=>r.epoch_history.every(e=>Number.isFinite(e.frozen_loss)&&Number.isFinite(e.control_loss))));assert.ok(report.checkpoints.some(c=>c.epoch===16));assert.equal(report.protocol.validation,'none');assert.equal(report.groups.length,1);assert.equal(report.grouping_control.groups.length,1);
 assert.equal(phases.find(p=>p.phase==='Discovering compatible groups').n,100);
 assert.ok(phases.slice(0,phases.findIndex(p=>p.phase==='Discovering compatible groups')).every(p=>p.phase!=='Group-aware training'));
 for(let ep=0;ep<16;ep++)assert.equal(new Set(seen.slice(ep*10,(ep+1)*10).map(x=>x[0])).size,10);
 assert.ok(report.records.every(r=>r.epoch_history.length===16&&r.epoch_history.slice(0,9).every(x=>!x.group)));
 assert.ok(report.records.every(r=>r.global_verdict===r.verdict&&r.global_mean_residual===r.mean_residual));
 assert.ok(report.records.every(r=>JSON.stringify(r.global_stats)===JSON.stringify(r.group_stats)));
 assert.equal(matchAnalysis(report,rows).length,10);assert.equal(rows[0].decision,'keep');assert.equal(scanPlan('deep').epochs,32);
 assert.match(reviewExplanation(report.records[9]),/difficulty|improvement|loss|training/i);
});
