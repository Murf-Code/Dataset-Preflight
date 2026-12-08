import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmationPanel, confirmVisually, reviewEvidence, screenForConfirmation} from '../src/aurora100-adaptive-review.js';

const base={caption:[.3,.3],medians:[.3,.3],stable:true,triggered:false,peers:[null,null],sharedPeers:0,
  locked:true,protectedKeep:false,hasCaption:true};
test('paired relative screening has no quota and can route single-bank disagreements',()=>{
  assert.equal(screenForConfirmation([.3,.3],base.medians,[-1,-1]),false);
  assert.equal(screenForConfirmation([.16,.3],base.medians,[-1,-1]),true);
  assert.equal(screenForConfirmation([.3,.3],base.medians,[.31,-1]),true);
});

test('review distinguishes abstention, repeated low compatibility, local diversity and opposition',()=>{
  const run=changes=>reviewEvidence({...base,...changes}).evidence;
  assert.equal(run({}),'no-signal');
  assert.equal(run({locked:false}),'abstained');
  assert.equal(run({stable:false}),'abstained');
  assert.equal(run({hasCaption:false}),'missing-caption');
  assert.equal(run({hasCaption:false,visualOnly:true,triggered:true}),'visual-only-low');
  assert.equal(run({hasCaption:false,visualOnly:true}),'no-signal');
  assert.equal(run({caption:[.04,.05],triggered:true}),'abstained');
  assert.equal(run({caption:[.04,.05],triggered:true,visual:[.04,.05],visualMedians:[.3,.3]}),'paired-relative-low');
  assert.equal(run({caption:[.04,.05],triggered:true,visual:[.04,.232],visualMedians:[.3,.3],extra:{pair:1,score:.04}}),'repeated-low');
  assert.equal(run({caption:[.04,.05],triggered:true,visual:[.04,.232],visualMedians:[.3,.3]}),'mixed');
  assert.equal(run({caption:[.04,.05],triggered:true,peers:[.28,.29],sharedPeers:3}),'compatible-peers');
  const wider={caption:[.17,.20],triggered:true,visual:[.18,.19],visualMedians:[.3,.3]};
  assert.equal(screenForConfirmation(wider.caption,base.medians,[-1,-1]),true);
  assert.equal(screenForConfirmation(wider.caption,base.medians,[-1,-1],{wider:false}),false);
  assert.equal(screenForConfirmation([.19,.3],base.medians,[-1,-1]),false);
  assert.equal(run(wider),'paired-relative-low');
  assert.equal(run({...wider,caption:[.230,.216],visual:[.212,.216]}),'paired-relative-low');
  assert.equal(run({...wider,caption:[.232,.216],visual:[.212,.216]}),'mixed');
  assert.equal(reviewEvidence({...base,...wider}).status,'red');
  assert.equal(run({...wider,locked:false}),'abstained');
  assert.equal(run({...wider,visual:[.18,.232]}),'mixed');
  assert.equal(run({...wider,visual:[.18,.232],extra:{pair:1,score:.19}}),'wider-review');
  assert.equal(run({...wider,peers:[.29,.29],sharedPeers:3}),'compatible-peers');
  assert.equal(run({...wider,protectedKeep:true}),'protected');
  const opposed={caption:[-.1,-.2],triggered:true,visual:[-.1,-.2],visualMedians:[.3,.3]};
  assert.equal(run(opposed),'gradient-opposition');
  assert.equal(run({...opposed,protectedKeep:true}),'protected');
  assert.equal(run({...opposed,peers:[.28,.29],sharedPeers:3}),'compatible-peers');
});

test('confirmation uses a disjoint control pool, excludes self and repeats ambiguous candidate draws only',async()=>{
  const rows=Array.from({length:20},(_,i)=>({imageHash:String(i).padStart(2,'0')}));
  const indices=rows.map((_,i)=>i);
  const pair=rows.map((_,i)=>({reference_indices:indices.slice(0,15).filter(j=>j!==i)}));
  const panel=confirmationPanel(rows,[pair,pair],indices);
  assert.ok(panel.references.every(i=>!panel.controls.includes(i)));
  assert.equal(confirmationPanel(rows,[pair,rows.map(()=>({reference_indices:[]}))],indices),null);
  const [target,ambiguous]=panel.references;
  const calls=[];
  const result=await confirmVisually({targets:[target,ambiguous],panel,measure:async(i,bank,extra)=>{
    calls.push([i,bank,extra]);
    const g=new Float32Array(65536);
    if(bank%2&&i===target)g[1]=100;
    else if(i===ambiguous&&bank%2===0&&bank===0)g[0]=-1;
    else g[0]=1;
    return g;
  }});
  assert.deepEqual(result.scores.get(target),[1,1]);
  assert.deepEqual(result.extra.get(ambiguous),{pair:1,score:result.scores.get(ambiguous)[1]});
  assert.equal(calls.filter(([, , extra])=>extra).length,1);
  assert.ok(panel.controls.every(i=>calls.some(([j])=>j===i)));
  assert.ok(calls.every(([i])=>panel.references.includes(i)||panel.controls.includes(i)));
});
