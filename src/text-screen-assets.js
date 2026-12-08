// Exact bytes independently tested with native ONNX Runtime; no image data leaves the browser.
export const TEXT_MODEL={name:'PP-OCRv5 Mobile',bytes:4826518,sha256:'a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d',url:'https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx/resolve/main/inference.onnx'};
const CACHE='preflight-text-screen-v1',key=new URL('./ppocr-v5-mobile.onnx',import.meta.url).href;
async function verified(b){if(b.byteLength!==TEXT_MODEL.bytes)throw Error('Unexpected text model size');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==TEXT_MODEL.sha256)throw Error('Text model integrity failure');return b}
export async function textCached(){try{const c=await caches.open(CACHE);const r=await c.match(key);if(!r)return false;await verified(await r.arrayBuffer());return true}catch{return false}}
export async function textModelBytes({signal,download=false}={}){
 const c=await caches.open(CACHE),r=await c.match(key);
 if(r){try{return await verified(await r.arrayBuffer())}catch{await c.delete(key)}}
 if(!download)throw Error('Text model not cached');
 let error;
 for(const u of [key,TEXT_MODEL.url]){signal?.throwIfAborted();try{const r=await fetch(u,{signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'});if(!r.ok||!r.body)throw Error('HTTP '+r.status);const reader=r.body.getReader(),b=new Uint8Array(TEXT_MODEL.bytes);let n=0;try{while(true){const {done,value}=await reader.read();if(done)break;if(n+value.length>b.length)throw Error('Text model exceeds expected size');b.set(value,n);n+=value.length}}finally{await reader.cancel().catch(()=>{})}if(n!==b.length)throw Error('Incomplete text model');await verified(b.buffer);signal?.throwIfAborted();await c.put(key,new Response(b));return b.buffer}catch(e){if(signal?.aborted)throw e;error=e}}
 throw Error('Text model unavailable: '+String(error?.message??error));
}
export async function clearTextCache(){await caches.delete(CACHE)}
