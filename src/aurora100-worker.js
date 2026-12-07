import {connectAurora100} from './aurora100-runtime.js';
import {analyze100} from './aurora100-analysis.js';
let active=false;
self.onmessage=async e=>{
 if(active||e.data?.type!=='run')return;active=true;const {manifest,rows,device,mode}=e.data,signal=new AbortController().signal;
 const send=message=>self.postMessage(message);let engine;
 try{
  engine=await connectAurora100(manifest,device,detail=>send({type:'progress',phase:'Initializing model',detail}),signal);
  send({type:'backend',backend:engine.backend,detail:engine.backend_detail,fallback:engine.fallback??null});
  const report=await analyze100({rows,engine,mode,signal,progress:p=>send({type:'progress',...p})});
  report.revision=manifest.revision;report.precision=manifest.precision;send({type:'complete',report});
 }catch(error){send({type:'error',message:String(error?.message??error)})}
 finally{await engine?.close().catch(()=>{});active=false}
};
