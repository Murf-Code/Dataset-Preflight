import {loadEngine} from './mirage-runtime.js';
let engine;
self.onmessage=async({data})=>{
 const {id,type,payload}=data;
 try{
  if(type==='init'){engine=await loadEngine(p=>self.postMessage({type:'progress',payload:p}));self.postMessage({id,metadata:engine.metadata});return}
  if(type!=='describe'||!engine)throw Error('Mirage worker not ready');
  self.postMessage({id,...engine.describe(payload)})
 }catch(e){self.postMessage({id,error:String(e?.message||e)})}
};
