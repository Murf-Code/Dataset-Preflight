import test from 'node:test';import assert from 'node:assert/strict';import {pairFiles,sha,pixelStats,localPixelFlags,manifest,validateRatings,csvToBundle,select} from '../src/core.js';
const rows=Array.from({length:10},(_,i)=>({id:String(i),path:`${i}.png`,imageHash:`i${i}`,captionHash:`c${i}`,rating:i,decision:'auto'}));const bundle={schema:'preflight-ratings-v1',source:'test',items:rows.map(({id,imageHash,captionHash,rating})=>({id,imageHash,captionHash,rating}))};
test('pairs nested paths',()=>{const p=pairFiles([{name:'x.png',webkitRelativePath:'a/x.png'},{name:'x.txt',webkitRelativePath:'a/x.txt'},{name:'x.txt',webkitRelativePath:'b/x.txt'}]);assert.equal(p[0].captionFile.webkitRelativePath,'a/x.txt')});
test('duplicate paths rejected',()=>assert.throws(()=>pairFiles([{name:'a.png'},{name:'a.png'}])));
test('hash standard vector',async()=>assert.equal(await sha(new TextEncoder().encode('abc')),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'));
test('flat image diagnostics',()=>{const d=new Uint8Array(4*9).fill(255);assert(pixelStats(d,3,3).edgeEnergy<1e-12)});
test('complete matching ratings',()=>assert.equal(validateRatings(bundle,rows).size,10));
test('changed caption rejected',()=>assert.throws(()=>validateRatings(bundle,rows.map((r,i)=>i? r:{...r,captionHash:'changed'}))));
test('partial ratings rejected',()=>assert.throws(()=>validateRatings({...bundle,items:bundle.items.slice(1)},rows)));
test('CSV conversion',()=>assert.equal(validateRatings(csvToBundle('id,rating\n'+rows.map(r=>`${r.id},${r.rating}`).join('\n'),manifest(rows),'CSV'),rows).size,10));
test('random reproducible',()=>{assert.deepEqual(select(rows),select(rows));assert.equal(select(rows).size,8)});
test('manual decisions override',()=>{const rr=rows.map((r,i)=>({...r,decision:i===0?'keep':i===1?'exclude':'auto'}));const s=select(rr,{percent:20});assert(s.has('0'));assert(!s.has('1'));assert.equal(s.size,2)});
test('Gaussian selection requires full ratings',()=>assert.throws(()=>select(rows.map((r,i)=>i?r:{...r,rating:undefined}),{mode:'rating'})));
test('Gaussian exact count and reproducibility',()=>{const opts={mode:'rating',percent:50,seed:2};assert.equal(select(rows,opts).size,5);assert.deepEqual(select(rows,opts),select(rows,opts))});

test('caption matching case folded; ambiguous stems and unsupported image extensions rejected',()=>{assert.equal(pairFiles([{name:'Fox.PNG'},{name:'fox.txt'}])[0].captionFile.name,'fox.txt');assert.throws(()=>pairFiles([{name:'fox.png'},{name:'Fox.jpg'}]),/Ambiguous/);assert.throws(()=>pairFiles([{name:'fox.gif'}]),/Unsupported/)});

test('local pixel flags detect blank and transparent previews without treating saturated color as blank grayscale',()=>{const sample=(r,g,b,a=255)=>pixelStats(new Uint8Array(Array.from({length:9},()=>[r,g,b,a]).flat()),3,3);assert.match(localPixelFlags(sample(0,0,0))[0],/black/);assert.match(localPixelFlags(sample(255,255,255))[0],/white/);assert.match(localPixelFlags(sample(127,127,127))[0],/uniform/);assert.match(localPixelFlags(sample(0,0,0,0))[0],/transparent/);assert.deepEqual(localPixelFlags(sample(255,0,0)),[]);assert.equal(sample(255,0,0).meanChroma,255);assert.equal(sample(0,0,0,0).meanLuminance,null);assert.throws(()=>pixelStats(new Uint8Array(3),1,1),/Invalid pixel buffer/)})
