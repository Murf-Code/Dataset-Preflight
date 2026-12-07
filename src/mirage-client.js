import {yieldBrowser} from './mirage-scheduler.js';
import {loadEngine} from './mirage-runtime.js';
export async function connectMirage(progress,signal){
 let worker,seq=0,pending=new Map(),closed=false;
 const close=()=>{if(closed)return;closed=true;worker?.terminate();for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Mirage stopped'))}pending.clear()};
 const request=(type,payload,timeout=180000)=>new Promise((resolve,reject)=>{
  if(closed){reject(Error('Mirage stopped'));return}
  const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('Mirage worker timed out'));close()},timeout);
  pending.set(id,{resolve,reject,timer});
  try{worker.postMessage({id,type,payload},payload?.rgb?[payload.rgb]:[])}catch(e){clearTimeout(timer);pending.delete(id);reject(e)}
 });
 let workerFailure;
 try{
  signal.throwIfAborted();
  worker=new Worker(new URL('./mirage-worker.js',import.meta.url),{type:'module'});
  worker.onmessage=({data})=>{if(data.type==='progress'){progress(data.payload);return}const p=pending.get(data.id);if(!p)return;pending.delete(data.id);clearTimeout(p.timer);if(data.error)p.reject(Error(data.error));else p.resolve(data)};
  worker.onerror=e=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(e.message||'Worker blocked or failed'))}pending.clear();close()};
  signal.addEventListener('abort',close,{once:true});
  const result=await request('init',null,300000);
  return {metadata:{...result.metadata,mode:'worker'},describe:p=>request('describe',p),close}
 }catch(e){workerFailure=String(e?.message||e);close();signal.removeEventListener('abort',close)}
 signal.throwIfAborted();
 // Opaque moderator/dev frames may prohibit Worker creation. No sandbox privilege changes.
 progress({phase:'fallback',reason:workerFailure});
 const engine=await loadEngine(progress,signal);
 if(signal.aborted){engine.close();signal.throwIfAborted()}
 return {metadata:{...engine.metadata,mode:'main-thread',workerFailure},async describe(p){signal.throwIfAborted();const t=performance.now();await yieldBrowser();const schedule_ms=Math.round(performance.now()-t);signal.throwIfAborted();const visibility=globalThis.document?.visibilityState??null;return {...engine.describe(p),schedule_ms,visibility}},close:()=>engine.close()}
}
