// Terminating the dedicated worker cancels active inference and releases its heap.
export function runLocalWorker({manifest,rows,device,mode,signal,task='analysis',conditioning='captions',onProgress=()=>{},onBackend=()=>{},WorkerClass=globalThis.Worker}){
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(signal.reason);return}
  if(!WorkerClass){reject(Error('Dedicated browser workers unavailable.'));return}
  const worker=new WorkerClass(new URL('./aurora100-worker.js',import.meta.url),{type:'module'});let done=false;
  const finish=(ok,v)=>{if(done)return;done=true;signal.removeEventListener('abort',abort);worker.terminate();ok?resolve(v):reject(v)};
  const abort=()=>finish(false,signal.reason??Error('Cancelled'));
  signal.addEventListener('abort',abort,{once:true});
  worker.onerror=e=>finish(false,Error(e.message||'Analysis worker failed.'));
  worker.onmessageerror=()=>finish(false,Error('Analysis worker message could not be decoded.'));
  worker.onmessage=e=>{const m=e.data;if(m.type==='progress')onProgress(m);else if(m.type==='backend')onBackend(m);else if(m.type==='complete')finish(true,m.report);else if(m.type==='error')finish(false,Error(m.message))};
  try{worker.postMessage({type:'run',manifest,rows,device,mode,task,conditioning})}catch(e){finish(false,e)}
 });
}
