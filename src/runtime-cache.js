import {readSeed} from './asset-seed.js';
// Runtime downloads are separate from the app archive. Use only fixed pinned sources.
export const RUNTIME_CACHE='preflight-runtime-v1';
const specs={
 'vision-runtime':{version:'3.8.1',cdn:'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/',files:{
  'transformers.min.js':'aa5002b70e789798da263f5f99c62bd3e8fcd0c119258a493c40c180648365fa',
  'ort-wasm-simd-threaded.jsep.mjs':'08fb86ec433c78bfb032c5d84a68b8e8e5a8d81268fa39e24314179a5767a5b9',
  'ort-wasm-simd-threaded.jsep.wasm':'c46655e8a94afc45338d4cb2b840475f88e5012d524509916e505079c00bfa39'}},
 'probe-runtime':{version:'1.22.0',cdn:'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/',files:{
  'ort.wasm.min.mjs':'6ef726f355b791129f7ddf3f62e7877a16b9b777abe87004b8ab306e6b9cf265',
  'ort-wasm-simd-threaded.mjs':'30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8',
  'ort-wasm-simd-threaded.wasm':'71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4',
  'ort.webgpu.min.mjs':null,'ort-wasm-simd-threaded.jsep.mjs':null,'ort-wasm-simd-threaded.jsep.wasm':null}}
};
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const urls=new Map();
function validate(bytes,name){
 if(bytes.byteLength<100||bytes.byteLength>64*1024*1024)throw Error('Unexpected runtime size: '+name);
 const prefix=new Uint8Array(bytes,0,Math.min(128,bytes.byteLength));
 if(name.endsWith('.wasm')){if(prefix[0]!==0||prefix[1]!==97||prefix[2]!==115||prefix[3]!==109)throw Error('Invalid WASM file: '+name)}
 else if(/^\s*</.test(new TextDecoder().decode(prefix)))throw Error('Invalid script response: '+name);
}
export async function runtimeBlobURL(kind,name,{signal,status=()=>{}}={}){
 const spec=specs[kind];if(!spec||!Object.hasOwn(spec.files,name))throw Error('Unknown runtime file.');
 const id=kind+'/'+name,key=new URL('./'+id,import.meta.url);key.searchParams.set('v',spec.version);
 if(urls.has(id))return urls.get(id);
 const cache=await caches.open(RUNTIME_CACHE),expected=spec.files[name];
 let bytes,cached=await cache.match(key.href);
 if(cached){try{bytes=await cached.arrayBuffer();validate(bytes,name);const hash=await digest(bytes);if(hash!==(expected??cached.headers.get('x-runtime-sha256')))throw Error('Runtime integrity failure')}catch{bytes=null;await cache.delete(key.href)}}
 if(!bytes){
  bytes=await readSeed(kind,name,{signal,status,expectedHash:expected});
  if(bytes){validate(bytes,name);const hash=await digest(bytes);await cache.put(key.href,new Response(bytes,{headers:{'x-runtime-sha256':hash}}))}
 }
 if(!bytes){
  status('Downloading processing runtime · '+name);
  let error;
  for(const u of [key.href,new URL(name,spec.cdn).href]){
   signal?.throwIfAborted();
   try{const r=await fetch(u,{signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);
    const b=await r.arrayBuffer();validate(b,name);const hash=await digest(b);if(expected&&hash!==expected)throw Error('Pinned runtime hash mismatch');
    signal?.throwIfAborted();await cache.put(key.href,new Response(b,{headers:{'x-runtime-sha256':hash}}));bytes=b;break
   }catch(e){if(signal?.aborted)throw e;error=e}
  }
  if(!bytes)throw Error('Unable to download processing runtime '+name+': '+String(error?.message??error));
 }
 signal?.throwIfAborted();const blob=URL.createObjectURL(new Blob([bytes],{type:name.endsWith('.wasm')?'application/wasm':'text/javascript'}));urls.set(id,blob);return blob;
}
export async function runtimeWasmPaths(kind,jsep,options){
 const prefix='ort-wasm-simd-threaded'+(jsep?'.jsep':'');
 return {mjs:await runtimeBlobURL(kind,prefix+'.mjs',options),wasm:await runtimeBlobURL(kind,prefix+'.wasm',options)};
}
export async function loadProbeRuntime(backend,options={}){
 const gpu=backend==='gpu',url=await runtimeBlobURL('probe-runtime',gpu?'ort.webgpu.min.mjs':'ort.wasm.min.mjs',options),ort=await import(url);
 ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.wasm.wasmPaths=await runtimeWasmPaths('probe-runtime',gpu,options);return ort;
}
export async function clearRuntimeCache(){await caches.delete(RUNTIME_CACHE);/* Existing active modules remain usable until their context exits. */}
