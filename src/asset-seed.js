// Same-origin packaged gzip assets are optional. Missing/corrupt seeds never
// prevent ordinary downloads; nothing in this module uploads user data.
let manifestPromise;
async function manifest(){
 if(!manifestPromise)manifestPromise=(async()=>{
  try{const r=await fetch(new URL('./asset-seeds/manifest.json',import.meta.url),{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});if(!r.ok)return null;const m=await r.json();return m?.schema==='preflight-asset-seeds-v1'&&m.files&&typeof m.files==='object'?m:null}catch{return null}
 })();
 return manifestPromise;
}
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
export async function inflateSeed(compressed,expectedBytes,expectedHash){
 if(!Number.isSafeInteger(expectedBytes)||expectedBytes<=0||expectedBytes>64*1024*1024||!/^[a-f0-9]{64}$/.test(expectedHash))throw Error('Invalid seed metadata');
 if(typeof DecompressionStream!=='function')throw Error('Gzip decompression unavailable');
 const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')),reader=stream.getReader(),out=new Uint8Array(expectedBytes);let offset=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;if(offset+value.byteLength>out.length)throw Error('Seed expands beyond declared size');out.set(value,offset);offset+=value.byteLength}}finally{await reader.cancel().catch(()=>{})}
 if(offset!==out.length||await digest(out.buffer)!==expectedHash)throw Error('Seed integrity failure');
 return out.buffer;
}
export async function readSeed(kind,name,{signal,expectedHash,expectedBytes,status=()=>{}}={}){
 signal?.throwIfAborted();
 const m=await manifest(),f=m?.files?.[kind+'/'+name];
 if(!f||f.filename!==kind+'--'+name+'.gz'||!/^[a-zA-Z0-9_.-]+$/.test(f.filename)||!Number.isSafeInteger(f.compressed_bytes)||f.compressed_bytes<=0||f.compressed_bytes>7_000_000)return null;
 if(expectedHash&&f.sha256!==expectedHash||expectedBytes&&f.bytes!==expectedBytes)return null;
 try{
  signal?.throwIfAborted();status('Unpacking bundled asset · '+name);
  const r=await fetch(new URL('./asset-seeds/'+f.filename,import.meta.url),{signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
  if(!r.ok)return null;
  const compressed=await r.arrayBuffer();if(compressed.byteLength!==f.compressed_bytes)throw Error('Seed compressed size mismatch');
  const b=await inflateSeed(compressed,f.bytes,expectedHash??f.sha256);signal?.throwIfAborted();return b;
 }catch(e){if(signal?.aborted)throw e;return null}
}
