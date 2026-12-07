// Pinned Cactus 4.1.4 engine and 21,611,043-byte Mirage archive. No remote executable code.
export const MODEL={name:'Cactus-Compute/mirage',revision:'76c1e9e53381aca8fc3843c636216c96ff220122',engine:'Cactus 4.1.4 WASM',bytes:21611043,gitBlobSha1:'18541e58e7ace1cf6ad265cab09f23ca00b7fd79'};
export const CACHE='preflight-mirage-76c1e9e-v1';
export const URL_WEIGHTS='https://huggingface.co/Cactus-Compute/mirage/resolve/'+MODEL.revision+'/mirage.cact';
const OUT=16*1024*1024;
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
export async function verifyWeights(bytes){
 if(bytes.byteLength!==MODEL.bytes)throw Error('Unexpected model size: '+bytes.byteLength);
 if(!globalThis.crypto?.subtle)throw Error('Secure-context cryptographic verification unavailable');
 const header=new TextEncoder().encode('blob '+bytes.byteLength+'\0'), git=new Uint8Array(header.length+bytes.byteLength);
 git.set(header);git.set(new Uint8Array(bytes),header.length);
 const gitHash=hex(await crypto.subtle.digest('SHA-1',git));
 if(gitHash!==MODEL.gitBlobSha1)throw Error('Mirage archive checksum mismatch');
 const sha256=hex(await crypto.subtle.digest('SHA-256',bytes));
 if(sha256!=='4249a0f7515272ff76b9414bec17d7e7daf84b15b66c7fb4f17fce1e66f9f237')throw Error('Mirage SHA-256 fingerprint mismatch');
 return sha256;
}
export async function clearModelCache(){try{if(!globalThis.caches)return false;return await caches.delete(CACHE)}catch{return false}}
async function downloadWeights(progress,signal){
 let cache=null,cacheState='unavailable';
 try{cache=await caches.open(CACHE);cacheState='miss';const hit=await cache.match(URL_WEIGHTS);if(hit){try{const bytes=await hit.arrayBuffer(),sha256=await verifyWeights(bytes);progress({phase:'cache',loaded:MODEL.bytes,total:MODEL.bytes});return {bytes,sha256,cache:'hit'}}catch{await cache.delete(URL_WEIGHTS);cacheState='invalidated'}}}catch{cache=null;cacheState='unavailable'}
 const res=await fetch(URL_WEIGHTS,{credentials:'omit',signal,cache:'no-store',referrerPolicy:'no-referrer'});
 if(!res.ok||!res.body)throw Error('Model download HTTP '+res.status);
 const reader=res.body.getReader(),bytes=new Uint8Array(MODEL.bytes);let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(n+value.length>bytes.length)throw Error('Unexpected model size');bytes.set(value,n);n+=value.length;progress({phase:'download',loaded:n,total:MODEL.bytes})}}finally{await reader.cancel().catch(()=>{})}
 if(n!==bytes.length)throw Error('Incomplete model download: '+n);
 const sha256=await verifyWeights(bytes.buffer);
 if(cache){try{await cache.put(URL_WEIGHTS,new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}));cacheState='stored'}catch{cacheState='quota-or-policy-blocked'}}
 return {bytes:bytes.buffer,sha256,cache:cacheState}
}
function parse(text){try{return JSON.parse(text)}catch{return JSON.parse(text.replace(/"(?:\\.|[^"\\])*"|(-?nan|-?inf(?:inity)?)/gi,(m,bare)=>bare?'null':m))}}
export async function loadEngine(progress=()=>{},signal){
 const started=performance.now();
 if(typeof WebAssembly!=='object')throw Error('WebAssembly unavailable');
 progress({phase:'engine'});
 const {createCactus}=await import('./mirage-cactus.js');
 const resp=await fetch(new URL('./mirage-cactus.wasm',import.meta.url),{credentials:'omit',signal});
 if(!resp.ok)throw Error('WASM engine HTTP '+resp.status);
 const wasmBinary=await resp.arrayBuffer();
 const M=await createCactus({wasmBinary});
 const w=await downloadWeights(progress,signal);
 progress({phase:'load'});
 const p=M._malloc(w.bytes.byteLength);
 if(!p)throw Error('Insufficient WASM memory for weights');
 try{M.HEAPU8.set(new Uint8Array(w.bytes),p);const rc=M._cactus_load(p,BigInt(w.bytes.byteLength));if(rc<0)throw Error(M.UTF8ToString(M._cactus_last_error())||'Mirage load failed')}finally{M._free(p)}
 if(!(M._cactus_models()&4))throw Error('Loaded archive is not a vision model');
 const out=M._malloc(OUT);if(!out)throw Error('Insufficient WASM output memory');
 let closed=false;
 return {metadata:{...MODEL,sha256:w.sha256,cache:w.cache,load_ms:Math.round(performance.now()-started)},
 describe({rgb,width,height,options,keywords=null,language=null}){
  if(closed)throw Error('Engine closed');
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>1024*1024||rgb.byteLength!==width*height*3)throw Error('Invalid RGB input');
  if(keywords!==null&&(!Array.isArray(keywords)||keywords.length>32||keywords.some(k=>typeof k!=='string'||k.length>128||/[\r\n\0]/.test(k))))throw Error('Invalid Mirage keywords');
  const p=M._malloc(rgb.byteLength);if(!p)throw Error('Insufficient WASM image memory');
  try{M.HEAPU8.set(new Uint8Array(rgb),p);const start=performance.now();
   const rc=M.ccall('cactus_describe','number',['number','number','number','string','string','string','number','number'],[p,width,height,JSON.stringify(options),language,keywords?.length?keywords.join('\n'):null,out,OUT]);
   if(rc<0)throw Error(M.UTF8ToString(M._cactus_last_error())||'Mirage inference failed');
   return {raw:parse(M.UTF8ToString(out)),engine_ms:Math.round(performance.now()-start)}
  }finally{M._free(p)}
 },
 close(){if(!closed){closed=true;M._free(out);if(typeof M._cactus_unload==='function')M._cactus_unload()}}}
}
