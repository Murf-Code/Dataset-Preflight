import test from 'node:test';
import assert from 'node:assert/strict';
import {captionFrequencies,prioritizeCaption} from '../src/aurora100-runtime.js';
import {head,cloneHead,lossGradient,train,update} from '../src/aurora100-head.js';
import {conservativeGroups,foldsFor,normalize,thresholds} from '../src/aurora100-groups.js';
import {analyze100,classify} from '../src/aurora100-analysis.js';
import {runLocalWorker} from '../src/aurora100-runner.js';
import {matchAnalysis} from '../src/local-analysis-results.js';
test('frequency counts image presence not repeated tags, prioritizes whole tags, keeps original order',()=>{
 const rows=[{caption:'cat, cat, hat'},{caption:'cat, dog'},{caption:'cat, dog'}];
 const f=captionFrequencies(rows),tok=s=>s?Array(s.split(', ').length*2).fill(1):[];
 assert.equal(f.get('cat'),3);assert.equal(f.get('hat'),1);
 const x=prioritizeCaption('hat, cat, dog',f,tok,4);assert.equal(x.text,'cat, dog');assert.equal(x.ids.length,4);
 assert.equal(prioritizeCaption('hat, cat',f,tok,4).text,'hat, cat');
 assert.deepEqual(rows,[{caption:'cat, cat, hat'},{caption:'cat, dog'},{caption:'cat, dog'}]);
});
test('rank-four output head finite difference, isolated updates and momentum-only control',()=>{
 const h=new Float32Array(512*256),e=new Float32Array(128*256);for(let p=0;p<256;p++){h[p*512]=1;e[p]=.4}
 const sample={features:h,residual:e},w=head(42),g=lossGradient(sample,w,true);
 assert.ok(g.ga.every(v=>v===0));const ix=0,plus=cloneHead(w),minus=cloneHead(w);plus.b[ix]+=.001;minus.b[ix]-=.001;
 const fd=(lossGradient(sample,plus).loss-lossGradient(sample,minus).loss)/.002;
 assert.ok(Math.abs(fd-g.gb[ix])<1e-7);
 const a=cloneHead(w);train(a,sample);assert.equal(w.step,0);assert.ok(a.b.some(x=>x!==0));assert.ok(lossGradient(sample,a).loss<g.loss);
 const sham=cloneHead(a);update(sham,null);assert.equal(sham.step,2);assert.notDeepEqual(sham.b,a.b);assert.equal(a.step,1);
});
test('conservative grouping accepts distinct independent directions and rejects spurious subdivisions',()=>{
 const a=Array.from({length:16},(_,i)=>normalize([i<8?1:-1, .001*(i%3)])),b=a.map(v=>v.slice());
 const result=conservativeGroups(a,b);assert.equal(result.groups.length,2);
 assert.ok(result.decisions[0].accepted);assert.ok(thresholds(5)[0]>thresholds(3)[0]);
 const same=Array.from({length:16},()=>normalize([1,0]));assert.equal(conservativeGroups(a,same).groups.length,1);
 const rows=a.map((_,i)=>({imageHash:i===15?'0':String(i)})),folds=foldsFor(rows,result.groups);assert.equal(folds[0],folds[15]);
});
test('colors are evidence-driven and red confirmation requires both passes; no forced removal',()=>{
 const make=(pass,delta,vs_sham=delta)=>[42,43].flatMap(seed=>[0,1].flatMap(candidate_bank=>[0,1].map(eval_bank=>({pass,seed,candidate_bank,eval_bank,delta,vs_sham}))));
 assert.equal(classify(make(0,.001)).status,'green');
 assert.equal(classify(make(0,-.001)).status,'red');
 assert.equal(classify([...make(0,-.001),...make(1,.0001)],true).status,'yellow');
 assert.equal(classify([...make(0,-.001),...make(1,-.001)],true).status,'red');
 assert.equal(classify([]).status,'yellow');
});
test('cross-fold runner excludes candidate and peer images from core; reports insufficient peers rather than red quota',async()=>{
 const rows=Array.from({length:10},(_,i)=>({path:String(i),imageHash:String(i).padStart(64,'0'),captionHash:'a'.repeat(64),caption:'cat',decision:i===0?'keep':'auto',file:{id:i}}));
 const sample={features:new Float32Array(131072),residual:new Float32Array(32768)};for(let p=0;p<256;p++){sample.features[p*512]=1;sample.residual[p]=.1}
 const engine={backend:'cpu',backend_detail:'test fixture',encodeImage:async f=>f.id,encodeText:async()=>({original_tokens:1,retained_tags:1,total_tags:1}),predict:async()=>sample};
 const report=await analyze100({rows,engine,mode:'quick',signal:new AbortController().signal});
 assert.equal(report.complete,true);assert.equal(report.records.length,10);assert.ok(report.records.every(r=>r.status==='yellow'));assert.equal(report.calls.denoiser,100);
 for(const f of report.folds)for(const name of f.candidates)assert.ok(!f.core.includes(name)&&!f.validation.includes(name));
 assert.equal(matchAnalysis(report,rows).length,10);
});
test('worker cancellation terminates immediately and does not fabricate completion',async()=>{
 let worker;class FakeWorker{constructor(){worker=this}postMessage(x){this.message=x}terminate(){this.terminated=true}}
 const controller=new AbortController(),promise=runLocalWorker({manifest:{},rows:[],device:'cpu',mode:'quick',signal:controller.signal,WorkerClass:FakeWorker});
 assert.equal(worker.message.type,'run');controller.abort();await assert.rejects(promise);assert.equal(worker.terminated,true);
});
