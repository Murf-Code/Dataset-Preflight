import {cleanCaption,flowSample} from './probe-math.js';
import {loadVisionLibrary} from './local-vision.js';
export const MODEL='AuroraAI-Research/AuroraIMG-6M',REV='3d66743c3139d034b832a670d067221f5d544bbb';
const assets=new URL('./aurora-probe/',import.meta.url);
async function fetchAsset(name){const r=await fetch(new URL(name,assets),{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});if(!r.ok)throw Error('Probe assets not prepared: '+name+' (HTTP '+r.status+'). See branch setup instructions.');return r.arrayBuffer()}
async function checked(name,m){const b=await fetchAsset(name),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');if(hash!==m.files[name])throw Error('Asset hash mismatch: '+name);return b}
export async function connectProbe(status,signal){
 const manifest=JSON.parse(new TextDecoder().decode(await fetchAsset('manifest.json')));if(manifest.schema!=='aurora-probe-assets-v1'||manifest.model!==MODEL||manifest.revision!==REV||!manifest.files||!manifest.onnx_parity_max_abs)throw Error('Unexpected model manifest');
 const sessions=[];try{
 status('Loading tokenizer and browser runtime');const {lib}=await loadVisionLibrary(),ort=await import('./probe-runtime/ort.wasm.min.mjs');ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.wasm.wasmPaths=new URL('./probe-runtime/',import.meta.url).href;
 const tokenizer=new lib.PreTrainedTokenizer(JSON.parse(new TextDecoder().decode(await checked('tokenizer.json',manifest))),{model_max_length:64});
 const rawIds=s=>tokenizer.encode(cleanCaption(s),{add_special_tokens:false}).slice(0,62);
 for(const x of manifest.tokenizer_examples){if(JSON.stringify(rawIds(x.text))!==JSON.stringify(x.ids))throw Error('Browser tokenizer disagrees with reference: '+x.text)}
 for(const name of ['encoder','text','velocity']){signal.throwIfAborted();status('Loading verified '+name+' graph');sessions.push(await ort.InferenceSession.create(await checked(name+'.onnx',manifest),{executionProviders:['wasm'],graphOptimizationLevel:'all'}))}
 const [encoder,text,velocity]=sessions,T=(type,data,dims)=>new ort.Tensor(type,data,dims);
 async function encodeText(c){const full=tokenizer.encode(cleanCaption(c),{add_special_tokens:false}),ids=[1,...full.slice(0,62),2];while(ids.length<64)ids.push(0);const mask=Uint8Array.from(ids,x=>Number(x!==0)),result=await text.run({ids:T('int64',BigInt64Array.from(ids,BigInt),[1,64]),mask:T('bool',mask,[1,64])});return {context:Float32Array.from(result.context.data),mask,token_count:full.length,truncated:full.length>62,input_ids:ids.slice()};}
 async function encodeImage(file){const bmp=await createImageBitmap(file);try{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d',{willReadFrequently:true}),side=Math.min(bmp.width,bmp.height);g.imageSmoothingQuality='high';g.fillStyle='#808080';g.fillRect(0,0,64,64);g.drawImage(bmp,(bmp.width-side)/2,(bmp.height-side)/2,side,side,0,0,64,64);const pixels=g.getImageData(0,0,64,64).data,x=new Float32Array(3*4096);for(let i=0;i<4096;i++)for(let j=0;j<3;j++)x[j*4096+i]=pixels[i*4+j]/127.5-1;const r=await encoder.run({image:T('float32',x,[1,3,64,64])});return {mean:Float32Array.from(r.mean.data),logvar:Float32Array.from(r.logvar.data),preview:c.toDataURL('image/png')}}finally{bmp.close()}}
 return {manifest,encodeImage,encodeText,async predict(z,ctx,t,seed){signal.throwIfAborted();const s=flowSample(z.mean,z.logvar,manifest.lat_mu,manifest.lat_sd,t,seed),r=await velocity.run({latent:T('float32',s.latent,[1,8,16,16]),timestep:T('float32',Float32Array.of(t*1000),[1]),context:T('float32',ctx.context,[1,64,128]),mask:T('bool',ctx.mask,[1,64])});return {t,seed,target:s.target,velocity:Float32Array.from(r.velocity.data),features:Float32Array.from(r.features.data)}},async close(){for(const s of sessions)await s.release()}}
 }catch(e){for(const s of sessions)await s.release().catch(()=>{});throw e}
}
