// Worker-compatible, local-only model execution. All training inputs stay on this device.
import {readModelFile,probeGPU} from './local-analysis-assets.js';
import {gaussian} from './probe-math.js';
import {loadVisionLibrary} from './local-vision.js';
import {loadProbeRuntime} from './runtime-cache.js';
import {outputGradient} from './aurora100-influence-math.js';
export const CONTRACT='aurora100-flow-head-v1';
export const INFLUENCE_CONTRACT='aurora100-flow-head-v2';
export function normalizedTags(c){
 return [...new Set(String(c??'').replace(/<comma>/gi,',').split(',').map(s=>s.trim().replace(/\s+/g,' ')).filter(Boolean))];
}
const tagKey=s=>s.toLowerCase();
export function captionFrequencies(rows){
 const frequencies=new Map();
 for(const r of rows)for(const k of new Set(normalizedTags(r.caption).map(tagKey)))frequencies.set(k,(frequencies.get(k)??0)+1);
 return frequencies;
}
// Keep original order if everything fits. If not, pack whole tags by dataset
// document frequency and retain their original relative order in the prompt.
export function prioritizeCaption(c,frequencies,tokenize,budget=190){
 const tags=normalizedTags(c),original=tags.join(', '),full=tokenize(original);
 if(full.length<=budget)return {text:original,ids:full,original_tokens:full.length,retained_tags:tags.length,total_tags:tags.length};
 const ranked=tags.map((tag,i)=>({tag,i,f:frequencies.get(tagKey(tag))??0})).sort((a,b)=>b.f-a.f||a.i-b.i),selected=[];
 for(const tag of ranked){const next=[...selected,tag].sort((a,b)=>a.i-b.i);if(tokenize(next.map(x=>x.tag).join(', ')).length<=budget)selected.push(tag)}
 const text=selected.sort((a,b)=>a.i-b.i).map(x=>x.tag).join(', '),ids=tokenize(text);
 // A non-tag free-form caption may be a single oversized string. Preserve its prefix.
 return {text:ids.length?text:original,ids:ids.length?ids:full.slice(0,budget),original_tokens:full.length,retained_tags:selected.length,total_tags:tags.length};
}
function check(t,n,name){const data=t?.data;if(!data||data.length!==n||!data.every(Number.isFinite))throw Error('Invalid '+name+' output');return Float32Array.from(data)}
export function verifySignature(data,fixture,name){
 if(!fixture||data.length!==fixture.length||fixture.indices.length!==fixture.values.length||!fixture.indices.length)throw Error('Missing or invalid backend reference: '+name);
 let err=0,energy=0;for(let i=0;i<fixture.indices.length;i++){const actual=data[fixture.indices[i]],expected=fixture.values[i];if(!Number.isFinite(actual)||!Number.isFinite(expected))throw Error('Invalid backend signature: '+name);err+=(actual-expected)**2;energy+=expected**2}
 const relative=Math.sqrt(err/Math.max(1e-12,energy));if(relative>.01)throw Error(name+' backend parity failed ('+(100*relative).toFixed(3)+'% RMS)');return relative;
}
export async function connectAurora100(manifest,device,status,signal){
 const influence=manifest.graph_contract===INFLUENCE_CONTRACT;
 if(![CONTRACT,INFLUENCE_CONTRACT].includes(manifest.graph_contract)||!manifest.parity_relative_rms||!manifest.self_test)throw Error('100M package has no compatible graph parity contract.');
 const {lib}=await loadVisionLibrary({tokenizerOnly:true,signal,status});
 const tokenizer=new lib.PreTrainedTokenizer(JSON.parse(new TextDecoder().decode(await readModelFile(manifest,'tokenizer.json'))),{model_max_length:192});
 const tokenize=s=>Array.from(tokenizer.encode(s.trim()?' '+s.trim().replace(/\s+/g,' '):'',{add_special_tokens:false}));
 const requested=device==='auto'?(await probeGPU()).startsWith('adapter available')?'gpu':'cpu':device;
 async function open(backend){
  const ort=await loadProbeRuntime(backend,{signal,status});
  const T=(type,data,dims)=>new ort.Tensor(type,data,dims),sessions=[];
  try{
   for(const name of ['encoder','text','velocity']){
    signal.throwIfAborted();status('Loading '+name+' · '+backend.toUpperCase());
    const bytes=await readModelFile(manifest,name+'.onnx');
    sessions.push(await ort.InferenceSession.create(bytes,{executionProviders:[backend==='gpu'?'webgpu':'wasm'],graphOptimizationLevel:'basic'}));
   }
   const [encoder,text,velocity]=sessions;
   let nullContext=null;if(influence){const b=atob(manifest.null_context_b64??'');if(b.length!==192*512*4)throw Error('Invalid learned null context');const bytes=Uint8Array.from(b,x=>x.charCodeAt(0)),dv=new DataView(bytes.buffer),context=Float32Array.from({length:192*512},(_,i)=>dv.getFloat32(i*4,true));if(!context.every(Number.isFinite))throw Error('Invalid learned null values');nullContext={context,mask:new Uint8Array(192).fill(1)}}
   async function encodeImage(file){
    signal.throwIfAborted();const bmp=await createImageBitmap(file);
    try{const canvas=new OffscreenCanvas(256,256),g=canvas.getContext('2d',{willReadFrequently:true}),side=Math.min(bmp.width,bmp.height);
     g.fillStyle='#808080';g.fillRect(0,0,256,256);g.imageSmoothingQuality='high';g.drawImage(bmp,(bmp.width-side)/2,(bmp.height-side)/2,side,side,0,0,256,256);
     const p=g.getImageData(0,0,256,256).data,x=new Float32Array(196608);
     for(let i=0;i<65536;i++)for(let j=0;j<3;j++)x[j*65536+i]=p[i*4+j]/127.5-1;
     const r=await encoder.run({image:T('float32',x,[1,3,256,256])});try{return check(r.latent,32768,'latent')}finally{for(const v of Object.values(r))v.dispose?.()}
    }finally{bmp.close()}
   }
   async function encodeText(c,frequencies){
    signal.throwIfAborted();const priority=prioritizeCaption(c,frequencies,tokenize),ids=new BigInt64Array(192);ids.set([2n,...priority.ids.map(BigInt),3n]);
    const r=await text.run({ids:T('int64',ids,[1,192])});try{
     const mask=Uint8Array.from(r.mask.data);if(mask.length!==192||mask.some((v,i)=>v!==Number(ids[i]!==0n)))throw Error('Unexpected caption mask');
     return {...priority,context:check(r.context,192*512,'context'),mask};
    }finally{for(const v of Object.values(r))v.dispose?.()}
   }
   async function predict(z,ctx,t,seed){
    signal.throwIfAborted();const noise=gaussian(seed,32768),x=new Float32Array(32768),target=new Float32Array(32768);
    for(let i=0;i<x.length;i++){x[i]=(1-t)*z[i]+t*noise[i];target[i]=noise[i]-z[i]}
    const out=await velocity.run({latent:T('float32',x,[1,128,16,16]),timestep:T('float32',Float32Array.of(t),[1]),context:T('float32',ctx.context,[1,192,512]),mask:T('bool',ctx.mask,[1,192])});
    try{const v=check(out.velocity,32768,'velocity'),features=check(out.features,256*512,'features');for(let i=0;i<v.length;i++)v[i]-=target[i];return {features,residual:v,...(influence?{block12:check(out.block12,512,'block12')}:{})}}
    finally{for(const y of Object.values(out))y.dispose?.()}
   }
   // Run the exact exported reference inputs and compare actual end-to-end outputs.
   status('Checking '+backend.toUpperCase()+' numerical agreement');
   const started=performance.now(),image=Float32Array.from({length:196608},(_,i)=>-1+2*i/196607),parity={};
   const smoke=await encoder.run({image:T('float32',image,[1,3,256,256])});let z;
   try{z=check(smoke.latent,32768,'smoke latent');parity.latent=verifySignature(z,manifest.self_test.latent,'latent')}finally{for(const y of Object.values(smoke))y.dispose?.()}
   const ids=new BigInt64Array(192);ids.set([2n,32n,123n,345n,3n]);let context,mask;
   const tr=await text.run({ids:T('int64',ids,[1,192])});
   try{context=check(tr.context,192*512,'smoke context');mask=Uint8Array.from(tr.mask.data);if(mask.length!==192||mask.some((v,i)=>v!==Number(ids[i]!==0n)))throw Error('Text mask parity failed');parity.context=verifySignature(context,manifest.self_test.context,'context')}finally{for(const y of Object.values(tr))y.dispose?.()}
   const vr=await velocity.run({latent:T('float32',z,[1,128,16,16]),timestep:T('float32',Float32Array.of(.5),[1]),context:T('float32',context,[1,192,512]),mask:T('bool',mask,[1,192])});
   try{for(const [name,length] of [['velocity',32768],['features',256*512],...(influence?[['block12',512]]:[])])parity[name]=verifySignature(check(vr[name],length,name),manifest.self_test[name],name);if(influence)parity.gradient=verifySignature(outputGradient(vr.features.data,vr.velocity.data),manifest.self_test.gradient,'gradient')}finally{for(const y of Object.values(vr))y.dispose?.()}
   if(influence){const r=await velocity.run({latent:T('float32',z,[1,128,16,16]),timestep:T('float32',Float32Array.of(.5),[1]),context:T('float32',nullContext.context,[1,192,512]),mask:T('bool',nullContext.mask,[1,192])});try{for(const [name,length] of [['velocity',32768],['features',256*512],['block12',512]])parity['null_'+name]=verifySignature(check(r[name],length,name),manifest.self_test['null_'+name],'null '+name)}finally{for(const y of Object.values(r))y.dispose?.()}}
   const selfTest={relative_rms:parity,wall_ms:Math.round(performance.now()-started)};
   let encodingFinished=false;
   return {backend,backend_detail:backend==='gpu'?'WebGPU session passed reference check; unsupported operators may run on CPU':'WASM CPU session passed reference check',selfTest,encodeImage,encodeText,predict,influence,nullContext,
    finishEncoding:async()=>{if(encodingFinished)return;encodingFinished=true;for(const session of sessions.splice(0,2))await session.release()},
    close:async()=>{for(const session of sessions.splice(0).reverse())await session.release()}};
  }catch(e){for(const s of sessions.reverse())await s.release().catch(()=>{});throw e}
 }
 try{return await open(requested)}catch(e){if(device!=='auto'||requested!=='gpu'||signal.aborted)throw e;const fallback=String(e?.message??e);status('WebGPU initialization failed; trying CPU');return {...await open('cpu'),fallback}}
}
