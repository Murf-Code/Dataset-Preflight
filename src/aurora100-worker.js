import {connectAurora100} from './aurora100-runtime.js';
import {head,train,lossGradient} from './aurora100-head.js';
import {analyze100} from './aurora100-analysis.js';
import {analyzeLoss100} from './aurora100-loss-watch.js';
import {analyzeInfluence} from './aurora100-influence.js';
import {scanText} from './text-screen.js';
let active=false;
self.onmessage=async e=>{
 if(active||e.data?.type!=='run')return;active=true;const {manifest,rows,device,mode,task,conditioning}=e.data,signal=new AbortController().signal;
 const send=message=>self.postMessage(message);let engine;
 try{
  if(task==='text-screen'){send({type:'complete',report:await scanText({rows,signal,progress:p=>send({type:'progress',...p})})});return}
  engine=await connectAurora100(manifest,device,detail=>send({type:'progress',phase:'Initializing model',detail}),signal);
  send({type:'backend',backend:engine.backend,detail:engine.backend_detail,fallback:engine.fallback??null,self_test:engine.selfTest});
  if(task==='device-test'){
   // Exercise the actual file/caption path and head update without evaluating a dataset.
   const canvas=new OffscreenCanvas(256,256),g=canvas.getContext('2d');g.fillStyle='#345678';g.fillRect(0,0,256,256);g.fillStyle='#da9e62';g.fillRect(24,32,160,128);
   const z=await engine.encodeImage(await canvas.convertToBlob({type:'image/png'})),text=await engine.encodeText('geometric pattern, color',new Map());
   const sample=await engine.predict(z,text,.5,42),w=head(42),before=lossGradient(sample,w).loss;train(w,sample);const after=lossGradient(sample,w).loss;
   if(!Number.isFinite(before)||!Number.isFinite(after))throw Error('Adapter smoke test failed');
   send({type:'complete',report:{backend:engine.backend,backend_detail:engine.backend_detail,fallback:engine.fallback??null,self_test:engine.selfTest,adapter_before:before,adapter_after:after}});return;
  }
  const analyze=task==='contribution-research'?analyze100:task==='frozen-influence'?analyzeInfluence:analyzeLoss100;
  const report=await analyze({rows,engine,mode,conditioning,signal,progress:p=>send({type:'progress',...p})});
  report.revision=manifest.revision;report.precision=manifest.precision;send({type:'complete',report});
 }catch(error){send({type:'error',message:String(error?.message??error)})}
 finally{await engine?.close().catch(()=>{});active=false}
};
