// Minimal token-free adapter for the published Civitai page-app wire contract.
export const MAX_SAVE=50*1024*1024;
export const MAX_ZIP_SAVE=256*1024*1024;
export const HOSTS=new Set(['https://civitai.com','https://www.civitai.com','https://civitai.red','https://www.civitai.red','https://civitai.green','https://www.civitai.green','https://civitai.blue','https://www.civitai.blue']);
export function createBridge(win=window,{origins=HOSTS,timeout=30000,onState=()=>{}}={}){
 const embedded=win.parent!==win;let origin=null;const pending=new Map();let seq=0;
 function receive(e){if(!embedded||e.source!==win.parent||!origins.has(e.origin)||(origin&&origin!==e.origin))return;
 const d=e.data;if(!d||typeof d!=='object')return;
 if(d.type==='BLOCK_INIT'&&typeof d.payload?.blockInstanceId==='string'&&d.payload.blockInstanceId){origin=e.origin;win.parent.postMessage({type:'BLOCK_READY',payload:{height:Math.min(4000,Math.max(40,win.document.documentElement.scrollHeight))}},origin);onState('Civitai host connected');return;}
 if(!origin||typeof d.payload?.requestId!=='string')return;
 const p=pending.get(d.payload.requestId);if(!p||d.type!==(p.response||'SAVE_IMAGE_RESULT'))return;const v=d.payload;
 if(p.response){clearTimeout(p.timer);pending.delete(v.requestId);if('error' in v)p.reject(Error('Host refused request'));else p.resolve(v);return;}
 if(v.ok!==true&&v.ok!==false&&typeof v.error!=='string')return;
 clearTimeout(p.timer);pending.delete(v.requestId);if('error' in v||v.ok!==true)p.reject(Error(typeof v.error==='string'&&v.error?v.error:'Host refused download'));else p.resolve('host');}
 win.addEventListener('message',receive);
 return {embedded,get connected(){return !!origin},get origin(){return origin},async request(type,response,payload={},ms=120000){if(!origin)throw Error('Civitai host has not initialized');const requestId=`grading-${Date.now()}-${++seq}`;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(requestId);reject(Error('Host response timed out; do not assume the request was canceled.'))},ms);pending.set(requestId,{resolve,reject,timer,response});try{win.parent.postMessage({type,payload:{...payload,requestId}},origin)}catch(e){clearTimeout(timer);pending.delete(requestId);reject(e)}})},async save(bytes,filename){const limit=/\.zip$/i.test(filename)?MAX_ZIP_SAVE:MAX_SAVE;if(!(bytes instanceof ArrayBuffer)||!bytes.byteLength||bytes.byteLength>limit)throw Error('Export must contain 1 byte to '+(limit/1024/1024)+' MiB');if(!origin)throw Error('Civitai host has not initialized; reload the app or use the standalone preview.');const requestId=`preflight-${Date.now()}-${++seq}`;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(requestId);reject(Error('Host did not confirm download; check browser downloads before retrying.'))},timeout);pending.set(requestId,{resolve,reject,timer});try{win.parent.postMessage({type:'SAVE_IMAGE',payload:{requestId,bytes,filename}},origin)}catch(e){clearTimeout(timer);pending.delete(requestId);reject(e)}})},dispose(){win.removeEventListener('message',receive);for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Bridge closed'))}pending.clear()}};
}
