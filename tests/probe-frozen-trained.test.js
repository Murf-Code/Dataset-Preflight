import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluationDraws,standardizers,runFrozenTrained} from '../src/probe-frozen-trained.js';
import {parseFizgig} from '../src/probe-fizgig-comparison.js';
import {draw} from '../src/probe-shared.js';
const rows=Array.from({length:4},(_,i)=>({id:i,path:'image'+i+'.png',imageHash:'hash'+i,captionHash:'cap'+i,caption:'test'}));
const anchor={id:4,path:'holdout.png',imageHash:'hash4',captionHash:'cap4',caption:'test'};
const reference=parseFizgig(Array.from({length:8},(_,ep)=>rows.map((r,i)=>JSON.stringify({key:'image'+i,batch:1,epoch:ep+1,step:ep*4+i,t:.5,loss:.1+i*.1}))).flat().join('\n'));
function fixture(){let closed=0;return {get closed(){return closed},connect:async()=>({manifest:{test:true},encodeImage:async id=>({id}),encodeText:async()=>({token_count:1,truncated:false}),predict:async(image,ctx,t,seed)=>({t,seed,velocity:new Float32Array(2048).fill(.1+image.id*.05),target:new Float32Array(2048).fill(.7),features:new Float32Array(16384).fill(.1)}),close:async()=>{closed++}})}}
test('evaluation draws are deterministic, balanced and independent of training draws',()=>{
 const used=new Set([42,43,44].flatMap(s=>Array.from({length:16},(_,i)=>draw(s,0,i+1).seed))),a=evaluationDraws(42,0,used);
 assert.deepEqual(a,evaluationDraws(42,0,used));assert.equal(a.length,20);assert.equal(new Set(a.map(d=>d.seed)).size,20);
 assert.ok(a.every(d=>!used.has(d.seed)));for(let b=0;b<2;b++)for(let k=0;k<5;k++)assert.equal(a.filter(d=>d.bank===b&&d.band===k).length,2);
});
test('standardization uses frozen training scores only and floors zero variance',()=>{
 const records=[{evaluation:evaluationDraws(42,0).map(d=>({...d,frozen:2,trained:[999]}))}];
 for(const x of standardizers(records,0)){assert.equal(x.mean,2);assert.equal(x.sd,1e-6)}
});
test('11A shares paired samples across checkpoints and seeds, excludes holdout updates',async()=>{
 const f=fixture(),report={},progress=[];
 await runFrozenTrained({rows,pool:[...rows,anchor],reference,getFile:id=>id,signal:new AbortController().signal,report,steps:4,connect:f.connect,yieldFn:async()=>{},onProgress:(...a)=>progress.push(a)});
 assert.equal(report.error,undefined);assert.equal(report.complete,true);assert.equal(f.closed,1);
 assert.deepEqual(report.config.training_seeds,[42,43,44]);assert.equal(report.config.adaptive,false);
 assert.equal(report.calls.optimizer,48);assert.equal(report.calls.train_denoiser,48);assert.equal(report.calls.eval_denoiser,100);assert.equal(report.records.length,4);assert.equal(report.holdouts.length,1);
 assert.equal(report.heads.length,3);assert.equal(report.comparisons.length,2);assert.equal(progress.at(-1)[1],progress.at(-1)[2]);
 for(const r of [...report.records,...report.holdouts]){assert.equal(r.evaluation.length,20);assert.ok(r.evaluation.every(d=>d.trained.length===3));assert.ok(Number.isFinite(r.loss_reduction));assert.ok(Math.abs(r.baseline_loss-r.final_loss-r.loss_reduction)<1e-12);}
});
test('cancellation closes runtime and never marks partial data complete',async()=>{
 const controller=new AbortController(),f=fixture(),report={};
 await runFrozenTrained({rows,pool:rows,reference,getFile:id=>id,signal:controller.signal,report,steps:4,connect:f.connect,yieldFn:async()=>controller.abort()});
 assert.equal(report.complete,false);assert.ok(report.error);assert.equal(f.closed,1);
});
