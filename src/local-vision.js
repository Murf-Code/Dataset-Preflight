// Experimental, opt-in, browser-only inference. No Civitai AI bridge.
export const RUNTIME_VERSION='3.8.1';
export const LOCAL_MODELS=Object.freeze({
 florence:Object.freeze({id:'onnx-community/Florence-2-base-ft',revision:'c08885ed6e828ef96fa098377b8e028a166e6c4f',dtype:'q8',weightMB:275,tasks:['caption','ocr']}),
 smol:Object.freeze({id:'HuggingFaceTB/SmolVLM-256M-Instruct',revision:'2bb3f5c5ebd5d778f62f35655fe6dc3628e4f776',dtype:'q8',weightMB:260,tasks:['caption','question']})
});
export const FLORENCE_WEBGPU_DTYPE=Object.freeze({embed_tokens:'fp16',vision_encoder:'fp16',encoder_model:'q4',decoder_model_merged:'q4'});
export function localModelProfile(key,device){const spec=LOCAL_MODELS[key];if(!spec)throw Error('Unknown local model');return key==='florence'&&device==='webgpu'?{dtype:{...FLORENCE_WEBGPU_DTYPE},weightMB:358,label:'Mixed precision (FP16 vision / Q4 language)'}:{dtype:spec.dtype,weightMB:spec.weightMB,label:'8-bit quantized'}}
export function modelSpec(key,task,device){
 const spec=LOCAL_MODELS[key];if(!Object.hasOwn(LOCAL_MODELS,key)||!spec.tasks.includes(task)||!['wasm','webgpu'].includes(device))throw Error('Unsupported local model/task/device');
 return spec;
}
export async function browserCapabilities(scope=globalThis){
 const out={secureContext:!!scope.isSecureContext,crossOriginIsolated:!!scope.crossOriginIsolated,webgpu:false,cacheStorage:false,storage:null,deviceMemoryGiB:scope.navigator?.deviceMemory??null};
 try{out.webgpu=!!(await scope.navigator?.gpu?.requestAdapter())}catch{}
 try{const c=await scope.caches?.open('preflight-local-vision-probe-v1');if(c){const url=new URL('./local-vision-probe',scope.location.href).href;await c.put(url,new Response('probe'));out.cacheStorage=(await (await c.match(url))?.text())==='probe';await c.delete(url)}}catch{out.cacheStorage=false}
 try{const s=await scope.navigator?.storage?.estimate();if(s)out.storage={usage:s.usage??null,quota:s.quota??null,persisted:await scope.navigator.storage.persisted?.()??null}}catch{}
 return out;
}
export function colorProbeAnswer(text,expected){
 const s=String(text??'').trim().toLowerCase().replace(/[.!]$/,'');
 return ['red','green','blue','purple'].includes(s)?{outcome:s===expected?'match':'mismatch',observed:s}:{outcome:'inconclusive',observed:null};
}
export async function createLocalEngine({loadRuntime=()=>import('./local-runtime/transformers.min.js'),now=()=>performance.now()}={}){
 let loaded=null,busy=false;
 async function release(){if(busy)throw Error('Local inference is busy');const prior=loaded;loaded=null;if(prior)await prior.model.dispose?.()}
 async function run({key,task,device,blob,prompt='',consent=false,capabilities,progress=()=>{},onStage=()=>{}}){
  if(!consent)throw Error('Allow local model download and inference first');
  if(busy)throw Error('Local inference is already running');
  const spec=modelSpec(key,task,device),profile=localModelProfile(key,device);if(!(blob instanceof Blob)||!blob.size||blob.size>20*1024*1024||!['image/png','image/jpeg','image/webp'].includes(blob.type))throw Error('Choose a PNG, JPEG or WebP under 20 MiB');
  if(device==='webgpu'&&!capabilities?.webgpu)throw Error('WebGPU unavailable. Choose WASM explicitly.');
  if(task==='question'&&(!prompt.trim()||prompt.length>300))throw Error('Enter a question up to 300 characters');
  if(loaded&&(loaded.key!==key||loaded.device!==device))await release();
  busy=true;let created=null,diagnostic={dtype:profile.dtype};const started=now(),warm=!!loaded;
  const files=new Map();const callback=e=>{if(typeof e?.file!=='string')return;const file=e.file.split('/').pop();if(!/^[\w.-]+$/.test(file))return;const item={file,status:String(e.status??''),loaded:Number.isFinite(e.loaded)?e.loaded:null,total:Number.isFinite(e.total)?e.total:null};files.set(file,item);progress(item)};
  try{
   onStage('runtime');
   const rt=loaded?.rt??await loadRuntime();
   rt.env.allowLocalModels=false;rt.env.allowRemoteModels=true;rt.env.remoteHost='https://huggingface.co/';rt.env.useBrowserCache=!!capabilities?.cacheStorage;rt.env.useFSCache=false;
   rt.env.backends.onnx.wasm.numThreads=1;rt.env.backends.onnx.wasm.proxy=false;rt.env.backends.onnx.wasm.wasmPaths=new URL('./local-runtime/',import.meta.url).href;
   if(!loaded){
    const opts={revision:spec.revision,progress_callback:callback};
    onStage('processor');
    const processor=await rt.AutoProcessor.from_pretrained(spec.id,opts);
    const cls=key==='florence'?rt.Florence2ForConditionalGeneration:rt.AutoModelForVision2Seq;
    onStage('model');
    created=await cls.from_pretrained(spec.id,{...opts,device,dtype:profile.dtype});
    loaded={key,device,processor,model:created,rt};created=null;
   }
   const loadMs=Math.round(now()-started);
   const {processor,model}=loaded;
   onStage('image');
   const t=now();const image=await rt.RawImage.fromBlob(blob);let output;
   if(key==='florence'){
    const token=task==='ocr'?'<OCR>':'<MORE_DETAILED_CAPTION>';
    diagnostic.taskToken=token;
    const inputs=await processor(image,token);
    onStage('inference');
    const ids=await model.generate({...inputs,max_new_tokens:100,do_sample:false});
    onStage('decode');
    const raw=processor.batch_decode(ids,{skip_special_tokens:false})[0];
    diagnostic.generatedShape=Array.isArray(ids?.dims)?ids.dims.slice():null;
    diagnostic.rawDecoded=typeof raw==='string'?raw.slice(0,1000):null;
    const parsed=processor.post_process_generation(raw,token,image.size);
    output=parsed?.[token];diagnostic.parsedType=typeof output;
   }else{
    const question=task==='caption'?'Describe the image in one sentence.':prompt.trim();
    const text=processor.apply_chat_template([{role:'user',content:[{type:'image'},{type:'text',text:question}]}],{add_generation_prompt:true});
    const inputs=await processor(text,[image],{do_image_splitting:false});
    onStage('inference');
    const ids=await model.generate({...inputs,max_new_tokens:task==='caption'?80:32,do_sample:false});
    onStage('decode');
    const promptLen=inputs.input_ids.dims.at(-1);
    const answerIds=ids.slice(null,[promptLen,null]);
    output=processor.batch_decode(answerIds,{skip_special_tokens:true})[0];
    diagnostic.generatedShape=Array.isArray(ids?.dims)?ids.dims.slice():null;diagnostic.promptLength=promptLen;diagnostic.rawDecoded=typeof output==='string'?output.slice(0,1000):null;
   }
   if(typeof output!=='string'||!output.replace(/<\/?s>|<pad>|<unk>/g,'').trim())throw Error('Model returned no usable text. Export the local vision report for decoding details.');
   return {model:spec.id,revision:spec.revision,task,device,dtype:profile.dtype,diagnostic,warm,loadMs,inferenceMs:Math.round(now()-t),output:output.slice(0,4000),files:[...files.values()]};
  }catch(e){if(created)await created.dispose?.();const error=e instanceof Error?e:Error(String(e));error.localDiagnostic={...diagnostic,warm,elapsedMs:Math.round(now()-started),files:[...files.values()]};throw error}finally{busy=false}
 }
 return {run,release,get loaded(){return loaded?{key:loaded.key,device:loaded.device}:null}};
}
