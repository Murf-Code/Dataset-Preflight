import test from 'node:test';import assert from 'node:assert/strict';import {validateManifest,MODEL,probeGPU} from '../src/local-analysis-assets.js';import {matchAnalysis,groupSummary,reviewExplanation} from '../src/local-analysis-results.js';
const manifest={schema:'preflight-aurora100-assets-v1',model:MODEL,revision:'a'.repeat(40),files:['encoder.onnx','text.onnx','velocity.onnx','tokenizer.json'].map(name=>({name,bytes:123,sha256:'a'.repeat(64)}))};
test('asset manifest restricts paths, hashes, identity, size and required graphs',()=>{assert.equal(validateManifest(manifest).bytes,492);for(const patch of [{revision:'bad'},{model:'other'},{files:manifest.files.slice(1)},{files:[...manifest.files,{...manifest.files[0],name:'../file'}]},{files:[...manifest.files,manifest.files[0]]}])assert.throws(()=>validateManifest({...manifest,...patch}))});
test('adapter discovery never claims GPU execution',async()=>{assert.match(await probeGPU({requestAdapter:async()=>({})}),/unverified/);assert.match(await probeGPU({requestAdapter:async()=>null}),/unavailable/)});
const row={imageHash:'a'.repeat(64),captionHash:'b'.repeat(64),decision:'keep'},record={sha256:row.imageHash,caption_sha256:row.captionHash,status:'red',group:1},report={schema:'experiment-11b6-new-dataset-adaptive-v1',records:[record]};
test('report evidence matches both hashes, not names, does not alter manual Keep',()=>{const m=matchAnalysis(report,[row,{...row,captionHash:'c'.repeat(64)}]);assert.equal(m.length,1);assert.equal(row.decision,'keep');assert.equal(groupSummary(m)[0].red,1);assert.match(reviewExplanation(record),/Not proof/);assert.throws(()=>matchAnalysis({...report,records:[record,record]},[row]))});

test('an existing adaptive report can display repeated weakness without changing the saved verdict',async()=>{
 const {reviewStatus,relativeCompatibility,weakestCompatibilityFirst}=await import('../src/local-analysis-results.js');
 const method='frozen-influence-adaptive-v1';
 const record={status:'yellow',evidence:'repeated-low',bank_scores:[.02,.08],visual_bank_scores:[-.01,.01],peer_scores:[null,null]};
 assert.equal(reviewStatus(record,method),'orange');
 assert.equal(record.status,'yellow');
 assert.equal(reviewStatus({...record,evidence:'wider-review'},method),'orange');
 assert.equal(reviewStatus({...record,evidence:'compatible-peers'},method),'yellow');
 assert.equal(reviewStatus({...record,status:'red'},method),'red');
 assert.equal(reviewStatus(record,'frozen-influence-v1'),'yellow');
 assert.deepEqual(relativeCompatibility(record,{caption_medians:[.1,.2],visual_medians:[.05,.05]}),{
  initial:[.19999999999999998,.39999999999999997],visual:[-.19999999999999998,.19999999999999998],
  peers:null,pairedInitial:.39999999999999997
 });
 assert.equal(relativeCompatibility(record,{caption_medians:[.1,0]}).pairedInitial,null);
 assert.equal(weakestCompatibilityFirst(null,null),0);
 assert.ok(weakestCompatibilityFirst(.6,null)<0);
 assert.ok(weakestCompatibilityFirst(.4,.6)<0);
});
