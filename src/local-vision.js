import {runtimeBlobURL,runtimeWasmPaths} from './runtime-cache.js';
// Independent local model adapters. Only pinned static model assets are downloaded; image/text inputs stay in memory.
export const VISION_MODELS=Object.freeze({
 clip:{id:'Xenova/clip-vit-base-patch32',revision:'6ef1ebc8b0766a7a8d11b146462c99cdf74dd22d',dtype:'q8',license:'MIT',estimated_weight_mb:154},
 captioner:{id:'Xenova/vit-gpt2-image-captioning',revision:'918fd8579b3bda533eb09955c1ab5ac25bafaf7a',dtype:'q8',license:'Apache-2.0',estimated_weight_mb:247}
});
export const RUNTIME_VERSION='3.8.1';
let library;
export async function loadVisionLibrary({tokenizerOnly=false,signal,status}={}){
 if(!library){
  const lib=await import(await runtimeBlobURL('vision-runtime','transformers.min.js',{signal,status}));
  if(lib.env.version!==RUNTIME_VERSION)throw Error('Unexpected Transformers.js runtime version');
  lib.env.allowLocalModels=false;lib.env.allowRemoteModels=true;lib.env.remoteHost='https://huggingface.co/';lib.env.useFS=false;lib.env.useFSCache=false;lib.env.useBrowserCache=false;let cache='unavailable';
  try{await caches.open('transformers-cache');lib.env.useBrowserCache=true;cache='available'}catch{}
  library={lib,cache,wasmReady:false};
 }
 if(!tokenizerOnly&&!library.wasmReady){
  const wasm=library.lib.env.backends.onnx.wasm;if(!wasm)throw Error('ONNX WebAssembly backend unavailable');
  wasm.numThreads=1;wasm.proxy=false;wasm.wasmPaths=await runtimeWasmPaths('vision-runtime',true,{signal,status});library.wasmReady=true;
 }
 return library
}
const rawImage=(lib,image)=>new lib.RawImage(new Uint8ClampedArray(image.rgb),image.width,image.height,3);
export function normalized(v){const a=Array.from(v),n=Math.hypot(...a);if(!a.length||!Number.isFinite(n)||!n)throw Error('Invalid embedding');return a.map(x=>x/n)}
export function cosine(a,b){if(!Array.isArray(a)||!Array.isArray(b)||!a.length||a.length!==b.length)return null;let d=0;for(let i=0;i<a.length;i++)d+=a[i]*b[i];return Number.isFinite(d)?Math.max(-1,Math.min(1,d)):null}
async function release(list){for(const x of list.reverse())try{await x?.dispose?.()}catch{}}
export async function connectVision(kind,progress,signal){
 const spec=VISION_MODELS[kind];if(!spec)throw Error('Unknown local model');signal.throwIfAborted();const started=performance.now(),{lib,cache}=await loadVisionLibrary(),loaded=[],files=new Map(),opts={revision:spec.revision,dtype:spec.dtype,device:'wasm',progress_callback:p=>{if(p.file&&Number.isFinite(p.total))files.set(p.file,p.total);progress({model:kind,...p})}};
 const take=async p=>{const v=await p;loaded.push(v);signal.throwIfAborted();return v};
 try{
  if(kind==='clip'){
   const tokenizer=await take(lib.AutoTokenizer.from_pretrained(spec.id,opts)),processor=await take(lib.AutoProcessor.from_pretrained(spec.id,opts)),text=await take(lib.CLIPTextModelWithProjection.from_pretrained(spec.id,opts)),vision=await take(lib.CLIPVisionModelWithProjection.from_pretrained(spec.id,opts));
   return {metadata:{...spec,runtime:RUNTIME_VERSION,backend:'wasm',threads:1,cache,files:Object.fromEntries(files),load_ms:Math.round(performance.now()-started)},async embedImage(image){signal.throwIfAborted();const inputs=await processor(rawImage(lib,image));const out=await vision(inputs);try{return normalized(out.image_embeds.tolist()[0])}finally{for(const t of [...Object.values(inputs),...Object.values(out)])t?.dispose?.()}},async embedText(prompts){signal.throwIfAborted();const inputs=tokenizer(prompts,{padding:'max_length',truncation:true,max_length:77});const out=await text(inputs);try{return out.text_embeds.tolist().map(normalized)}finally{for(const t of [...Object.values(inputs),...Object.values(out)])t?.dispose?.()}},close:()=>release(loaded)};
  }
  const pipe=await take(lib.pipeline('image-to-text',spec.id,opts));return {metadata:{...spec,runtime:RUNTIME_VERSION,backend:'wasm',threads:1,cache,files:Object.fromEntries(files),load_ms:Math.round(performance.now()-started)},async caption(image){signal.throwIfAborted();const result=await pipe(rawImage(lib,image),{max_new_tokens:32,do_sample:false,num_beams:1});const value=result?.[0]?.generated_text;if(typeof value!=='string')throw Error('Caption output unavailable');return value},close:()=>release(loaded)}
 }catch(e){await release(loaded);throw e}
}
