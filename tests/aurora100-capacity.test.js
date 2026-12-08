import test from 'node:test';
import assert from 'node:assert/strict';
import {head,lossGradient,update,frozenLoss} from '../src/aurora100-head.js';
import {GradientBank} from '../src/aurora100-fingerprints.js';
test('rank 16 has 10240 factors, zero initial change, correct gradient and independent control',()=>{
 const features=new Float32Array(131072),residual=new Float32Array(32768);for(let p=0;p<256;p++){features[p*512]=1;residual[p]=.4}
 const s={features,residual},a=head(42),b=head(42,16),g=lossGradient(s,b,true);
 assert.equal(b.a.length+b.b.length,10240);assert.equal(g.loss,frozenLoss(s));assert.equal(lossGradient(s,a).loss,g.loss);
 const ix=0;b.b[ix]=.001;const plus=lossGradient(s,b).loss;b.b[ix]=-.001;const minus=lossGradient(s,b).loss;b.b[ix]=0;
 assert.ok(Math.abs((plus-minus)/.002-g.gb[ix])<1e-7);
 update(b,g);assert.equal(a.step,0);assert.equal(b.step,1);assert.ok(lossGradient(s,b).loss<g.loss);
});
test('wide fingerprint normalization is invariant to positive gradient scale and independent banks',()=>{
 const a=new GradientBank(2),b=new GradientBank(2),g=new Float32Array(2048);g[0]=1;g[5]=2;
 a.add(0,.3,g);b.add(0,.3,Float32Array.from(g,x=>x*10));assert.deepEqual(a.finish(),b.finish());
 const c=new GradientBank(20);for(let i=0;i<20;i++){const v=new Float32Array(2048);v[0]=1;v[1]=i<10?1:-1;c.add(i,.5,v)}
 const z=c.finish();assert.ok(z[0][1]>.99&&z[19][1]<-.99);
});
