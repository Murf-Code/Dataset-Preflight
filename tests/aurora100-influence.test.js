import test from 'node:test';
import assert from 'node:assert/strict';
import {outputGradient,unit,selectReferences,scoreBank,fence,verdict,cosine} from '../src/aurora100-influence-math.js';
import {analyzeInfluence} from '../src/aurora100-influence.js';
import {matchAnalysis,reviewExplanation} from '../src/local-analysis-results.js';
test('full gradient matches finite difference for channel-major residual and spatial-major features',()=>{
 const h=Float32Array.of(1,2,3,4,5,6),e=Float32Array.of(.5,-.2,.7,-.6,.1,.8),g=outputGradient(h,e,2,2,3);
 const loss=(c,f,d)=>Array.from(e,(v,j)=>(v+(Math.floor(j/3)===c?d*h[(j%3)*2+f]:0))**2).reduce((a,b)=>a+b,0)/6;
 for(let c=0;c<2;c++)for(let f=0;f<2;f++)assert.ok(Math.abs(g[c*2+f]-(loss(c,f,1e-4)-loss(c,f,-1e-4))/2e-4)<1e-6);
});
test('robust references reject low-coherence rows and exclude identical images',()=>{
 const fs=Array.from({length:14},(_,i)=>unit(i<11?[1,0]:[0,1])),hashes=fs.map((_,i)=>String(i===1?0:i));
 const refs=selectReferences(fs,hashes,0);assert.ok(refs.every(j=>j!==0&&j!==1&&j<11));assert.equal(new Set(refs.map(j=>hashes[j])).size,refs.length);
 const sample=fs.map(feature=>({feature,gradient:feature,loss:1})),out=scoreBank(sample,sample,hashes);
 assert.ok(out[0].score>.99);assert.ok(out[12].score<.01);
});
test('provisional evidence requires independent agreement and does not force a red quota',()=>{
 assert.equal(verdict(-.5,-.6,-.1,-.1,true).status,'red');assert.equal(verdict(-.5,.5,-.1,-.1,true).status,'yellow');
 assert.equal(verdict(.4,.5,-.1,-.1,true).status,'green');assert.equal(verdict(-.5,-.5,-.1,-.1,false).status,'yellow');
 assert.equal(fence(Array(10).fill(1)),null);assert.equal(cosine([0],[1]),null);
});
test('frozen scan uses four disjoint banks, no training, retains manual keep and exact hashes',async()=>{
 const rows=Array.from({length:10},(_,i)=>({path:String(i),imageHash:(i+1).toString(16).padEnd(64,'0'),captionHash:'a'.repeat(64),caption:'pattern',decision:i===0?'keep':'auto',file:i}));
 const features=new Float32Array(131072),residual=new Float32Array(32768),block12=new Float32Array(512);features.fill(.1);residual.fill(.1);block12[0]=1;
 const seen=new Map();let released=false;
 const engine={influence:true,backend:'cpu',encodeImage:async f=>f,encodeText:async()=>({original_tokens:1,retained_tags:1,total_tags:1}),finishEncoding:async()=>{released=true},predict:async(i,text,t,seed)=>{assert.ok(released);if(!seen.has(i))seen.set(i,new Set());seen.get(i).add(seed);return {features,residual,block12}}};
 const report=await analyzeInfluence({rows,engine,signal:new AbortController().signal});
 assert.equal(report.calls.denoiser,80);assert.equal(report.calls.optimizer,0);assert.equal(report.calls.text,10);assert.ok([...seen.values()].every(s=>s.size===8));assert.ok(report.records.every(r=>r.status==='yellow'&&r.reference_images.every(bank=>!bank.includes(r.sha256))));assert.equal(rows[0].decision,'keep');assert.equal(matchAnalysis(report,rows).length,10);assert.match(reviewExplanation(report.records[0]),/Insufficient/);
 await assert.rejects(analyzeInfluence({rows,engine:{...engine,influence:false},signal:new AbortController().signal}),/version 2/);
});

test('automatic scan runs targeted null inference and protects kept images without extra target draws',async()=>{
 const rows=Array.from({length:20},(_,i)=>({path:String(i).padStart(2,'0'),imageHash:(i+1).toString(16).padStart(8,'0').padEnd(64,'0'),captionHash:'b'.repeat(64),caption:'pattern',decision:i===19?'keep':'auto',file:i}));
 const features=new Float32Array(131072),residual=new Float32Array(32768),block12=new Float32Array(512);
 features[0]=1;
 const nullContext={},seen=[];
 const engine={influence:true,backend:'cpu',nullContext,encodeImage:async f=>f,encodeText:async()=>({original_tokens:1,retained_tags:1,total_tags:1}),predict:async(i,text,t,seed)=>{
  seen.push({i,visual:text===nullContext,t,seed});
  residual[0]=i>=18?-1:1;
  residual[256]=i<18?i/50:0;
  block12[0]=i<18?1:0;
  block12[1]=i<18?0:1;
  return {features,residual,block12};
 }};
 const report=await analyzeInfluence({rows,engine,conditioning:'adaptive',signal:new AbortController().signal});
 assert.equal(report.method,'frozen-influence-adaptive-v1');
 assert.equal(report.calls.optimizer,0);
 assert.equal(seen.filter(c=>!c.visual).length,160);
 assert.equal(report.reference_summary.eligible_for_confirmation,1);
 assert.equal(report.reference_summary.visually_measured,1);
 assert.equal(report.records[18].evidence,'gradient-opposition');
 assert.equal(report.records[19].evidence,'protected');
 assert.equal(report.records[19].visual_bank_scores,null);
 assert.equal(rows[19].decision,'keep');
 assert.ok(seen.filter(c=>c.i===18&&c.visual).every(c=>seen.some(d=>d.i===c.i&&!d.visual&&d.seed===c.seed)));
});

test('a coherent minority can score poorly globally and strongly against its own peers',()=>{
 const hashes=Array.from({length:16},(_,i)=>String(i));
 const samples=hashes.map((_,i)=>({
  feature:unit(i<12?[1,0]:[0,1]),
  gradient:unit(i<12?[1,0]:[0,1]),
  loss:1
 }));
 const result=scoreBank(samples,samples,hashes,()=>{},undefined,true);
 assert.equal(result[12].score,0);
 assert.equal(result[12].peerScore,1);
 assert.deepEqual(result[12].peers,[13,14,15]);
});
