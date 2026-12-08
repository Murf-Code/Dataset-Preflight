import {readSeed} from './asset-seed.js';
import {clearRuntimeCache} from './runtime-cache.js';
// Verified, revision-scoped local model storage. No dataset content is fetched or uploaded.
export const MODEL='AuroraAI-Research/AuroraIMG2-100M';
export const ROOT=new URL('./aurora100-probe/',import.meta.url);
export const CACHE='preflight-aurora100-v1';
export const REVISION='8a79ccc3e1c3de521f820c1a5f0544b46debdae8';
// Static hosts can supply a CORS-enabled model mirror with this optional app setting.
// Local development uses same-origin routes backed by versioned release assets.
const downloadRoot=()=>{const base=globalThis.PREFLIGHT_MODEL_ROOT;if(!base)return ROOT;const u=new URL(base,ROOT);if(u.protocol!=='https:')throw Error('Remote model source must use HTTPS');return u};
const downloadURL=(name,revision,contract)=>{const u=new URL(name,downloadRoot());if(revision)u.searchParams.set('revision',revision);if(contract)u.searchParams.set('contract',contract);return u.href};
const REQUIRED=['encoder.onnx','text.onnx','velocity.onnx','tokenizer.json'];
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
export function validateManifest(m){
 if(m?.schema!=='preflight-aurora100-assets-v1'||m.model!==MODEL||!/^[0-9a-f]{40}$/.test(m.revision)||!Array.isArray(m.files))throw Error('Invalid 100M model manifest.');
 const names=new Set();let bytes=0;
 for(const f of m.files){if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,100}$/.test(f.name)||names.has(f.name)||!Number.isSafeInteger(f.bytes)||f.bytes<=0||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('Invalid model file entry.');names.add(f.name);bytes+=f.bytes}
 if(!REQUIRED.every(n=>names.has(n))||bytes>1024**3)throw Error('Model package incomplete or exceeds 1 GiB.');
 return {...m,bytes};
}
const url=(name,revision)=>{const u=new URL(name,ROOT);if(revision)u.searchParams.set('revision',revision);return u.href};
async function verify(buffer,f){if(buffer.byteLength!==f.bytes||hex(await crypto.subtle.digest('SHA-256',buffer))!==f.sha256)throw Error('Integrity check failed: '+f.name);return buffer}
async function storage(){if(!globalThis.caches)throw Error('Persistent model cache unavailable in this browser context.');return caches.open(CACHE)}
export async function getManifest(signal,requiredContract){
 const cache=await storage(),key=url('manifest.json');
 try{const r=await fetch(downloadURL('manifest.json',undefined,requiredContract),{signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok)throw Error('Model download unavailable (HTTP '+r.status+'). Retry when connected.');const m=validateManifest(await r.json());if(requiredContract&&m.graph_contract!==requiredContract)throw Error('Requested model graph contract unavailable.');await cache.put(key,new Response(JSON.stringify(m)));return m}
 catch(e){if(signal?.aborted)throw e;const cached=await cache.match(key);if(cached){const m=validateManifest(await cached.json());if(!requiredContract||m.graph_contract===requiredContract)return m}throw e}
}
export async function cacheState(m){const c=await storage();let bytes=0;for(const f of m.files){const key=url(f.name,m.revision),r=await c.match(key);if(!r)continue;if(r.headers.get('X-Model-Sha256')===f.sha256){bytes+=f.bytes;continue}try{const b=await verify(await r.arrayBuffer(),f);await c.put(key,new Response(b,{headers:{'X-Model-Sha256':f.sha256}}));bytes+=f.bytes}catch{/* Old graph or corrupt cache: retain until download replaces it. */}}return {bytes,total:m.bytes,complete:bytes===m.bytes}}
export async function readModelFile(m,name){const f=m.files.find(f=>f.name===name);if(!f)throw Error('Unknown model file.');const c=await storage(),key=url(name,m.revision),r=await c.match(key);if(!r)throw Error('Model asset missing: '+name);try{return await verify(await r.arrayBuffer(),f)}catch(e){await c.delete(key);throw e}}
export async function downloadModel(m,{signal,onProgress=()=>{}}={}){
 const c=await storage();let done=0;
 for(const f of m.files){signal?.throwIfAborted();const key=url(f.name,m.revision),cached=await c.match(key);
 if(cached){try{await verify(await cached.arrayBuffer(),f);done+=f.bytes;onProgress(done,m.bytes,f.name);continue}catch{await c.delete(key)}}
 const seeded=await readSeed('aurora100-probe',f.name,{signal,expectedHash:f.sha256,expectedBytes:f.bytes});
 if(seeded){await verify(seeded,f);await c.put(key,new Response(seeded,{headers:{'X-Model-Sha256':f.sha256}}));done+=f.bytes;onProgress(done,m.bytes,f.name);continue}
 const r=await fetch(downloadURL(f.name,m.revision,m.graph_contract),{signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});if(!r.ok||!r.body)throw Error('Download failed: '+f.name+' (HTTP '+r.status+').');
 const reader=r.body.getReader(),buffer=new Uint8Array(f.bytes);let offset=0;
 try{while(true){signal?.throwIfAborted();const {done:end,value}=await reader.read();if(end)break;if(offset+value.byteLength>f.bytes)throw Error('Unexpected file size: '+f.name);buffer.set(value,offset);offset+=value.byteLength;onProgress(done+offset,m.bytes,f.name)}}finally{await reader.cancel().catch(()=>{})}
 if(offset!==f.bytes)throw Error('Incomplete download: '+f.name);await verify(buffer.buffer,f);signal?.throwIfAborted();await c.put(key,new Response(buffer,{headers:{'X-Model-Sha256':f.sha256}}));done+=f.bytes;onProgress(done,m.bytes,f.name);
 }return cacheState(m)
}
export async function clearModelCache(){if(!globalThis.caches)throw Error('Cache unavailable.');await caches.delete(CACHE);await clearRuntimeCache()}
export async function probeGPU(gpu=globalThis.navigator?.gpu){try{return gpu&&await gpu.requestAdapter()?'adapter available; model execution unverified':'WebGPU adapter unavailable'}catch{return 'WebGPU adapter unavailable'}}
