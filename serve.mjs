import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {TEXT_MODEL} from './src/text-screen-assets.js';
import {readFile,realpath} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {prepareVisionRuntime,RUNTIME_FILES} from './prepare-vision.mjs';
import {prepareProbeRuntime,RUNTIME_FILES as PROBE_RUNTIME_FILES} from './prepare-probe-runtime.mjs';
// Only public app assets are served: never expose project metadata, tests, .env or credentials.
const tunnel=process.argv.includes('--tunnel');
const root=await realpath(resolve(process.env.APP_ROOT||fileURLToPath(new URL('.',import.meta.url))));
const port=Number(process.env.PORT||(tunnel?5186:5173));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wasm':'application/wasm','.onnx':'application/octet-stream','.json':'application/json','.gz':'application/gzip'};
if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid PORT');
const server=createServer(async(req,res)=>{
 const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(tunnel?{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, HEAD, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Content-Security-Policy':'frame-ancestors https://civitai.com https://www.civitai.com https://civitai.red https://www.civitai.red https://civitai.green https://www.civitai.green https://civitai.blue https://www.civitai.blue'}:{})};
 try{
  if(req.method==='OPTIONS'&&tunnel){res.writeHead(204,headers);res.end();return;}
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{...headers,Allow:'GET, HEAD'});res.end();return;}
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  // URL-encoded slash/backslash and traversal must not expose files outside src.
  const rel=pathname==='/'?'index.html':pathname.slice(1);
  if(/^src\/asset-seeds\/(?:manifest\.json|[a-zA-Z0-9_.-]+\.gz|[A-Z]+-LICENSE\.txt)$/.test(rel)){
   let data;for(const path of [resolve(root,rel),resolve(root,'dist',rel)]){try{data=await readFile(path);break}catch(e){if(e.code!=='ENOENT')throw e}}
   if(!data)throw Error('Seed unavailable');
   res.writeHead(200,{...headers,'Content-Type':types[extname(rel)]??'text/plain; charset=utf-8','Content-Length':data.length});res.end(req.method==='HEAD'?undefined:data);return
  }
  if(rel==='src/ppocr-v5-mobile.onnx'){
   try{const r=await fetch(TEXT_MODEL.url,{signal:AbortSignal.timeout(120000),redirect:'follow'});if(!r.ok||!r.body)throw Error('Text model unavailable');const chunks=[];let n=0;for await(const chunk of r.body){n+=chunk.length;if(n>TEXT_MODEL.bytes)throw Error('Text model too large');chunks.push(chunk)}const data=Buffer.concat(chunks);if(data.length!==TEXT_MODEL.bytes||createHash('sha256').update(data).digest('hex')!==TEXT_MODEL.sha256)throw Error('Text model integrity failure');res.writeHead(200,{...headers,'Content-Type':'application/octet-stream','Content-Length':data.length});res.end(req.method==='HEAD'?undefined:data)}catch{res.writeHead(502,headers);res.end('Text model unavailable')}
   return;
  }
  const runtimeAsset=rel.startsWith('src/vision-runtime/')?rel.slice('src/vision-runtime/'.length):null;
  if(runtimeAsset&&RUNTIME_FILES.includes(runtimeAsset)&&runtimeAsset!=='LICENSE'){
   let data;try{data=await readFile(resolve(root,rel))}catch{const dir=await prepareVisionRuntime();data=await readFile(resolve(dir,runtimeAsset))}
   res.writeHead(200,{...headers,'Content-Type':types[extname(runtimeAsset)],'Content-Length':data.length});res.end(req.method==='HEAD'?undefined:data);return;
  }
  const a100=rel.match(/^src\/aurora100-probe\/(manifest\.json|encoder\.onnx|text\.onnx|velocity\.onnx|tokenizer\.json)$/)?.[1];
  if(a100){
   let data;const contract=new URL(req.url,'http://localhost').searchParams.get('contract');
   if(contract&&!['aurora100-flow-head-v1','aurora100-flow-head-v2'].includes(contract))throw Error('Unsupported graph contract');
   for(const dir of [resolve(root,'src','aurora100-probe'),resolve(root,'.cache','aurora100-probe')]){
    try{const m=JSON.parse(await readFile(resolve(dir,'manifest.json'),'utf8'));if(contract&&m.graph_contract!==contract)continue;data=await readFile(resolve(dir,a100));break}catch(e){if(e.code!=='ENOENT')throw e}
   }
   if(data){res.writeHead(200,{...headers,'Content-Type':types[extname(a100)],'Content-Length':data.length});res.end(req.method==='HEAD'?undefined:data);return}
   const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),600000),cancel=()=>{if(!res.writableEnded)abort.abort()};
   res.once('close',cancel);
   try{
    const base='https://github.com/Murf-Code/Dataset-Preflight/releases/download/';const get=version=>fetch(base+'aurora100-model-'+version+'/'+a100,{method:req.method,redirect:'follow',signal:abort.signal,headers:{Accept:'application/octet-stream'}});let upstream=await get(contract==='aurora100-flow-head-v1'?'v1':'v2');if(!contract&&a100==='manifest.json'&&upstream.status===404){await upstream.body?.cancel();upstream=await get('v1')}
    if(!upstream.ok){await upstream.body?.cancel();res.writeHead(upstream.status===404?503:502,{...headers,'Content-Type':'text/plain; charset=utf-8'});res.end('Verified model download temporarily unavailable.');return}
    const len=upstream.headers.get('content-length'),limit=a100==='manifest.json'?1024**2:300_000_000;
    if(len&&(!/^\d+$/.test(len)||Number(len)>limit))throw Error('Unexpected model file size');
    const outHeaders={...headers,'Content-Type':types[extname(a100)]};
    if(len&&!upstream.headers.get('content-encoding'))outHeaders['Content-Length']=len;
    res.writeHead(200,outHeaders);
    if(req.method==='HEAD'){res.end();return}
    if(!upstream.body)throw Error('Model download body missing');
    let bytes=0;await pipeline(Readable.fromWeb(upstream.body),async function*(source){for await(const chunk of source){bytes+=chunk.length;if(bytes>limit)throw Error('Model file exceeds size limit');yield chunk}},res,{signal:abort.signal});
   }catch(e){if(!res.headersSent){res.writeHead(502,{...headers,'Content-Type':'text/plain; charset=utf-8'});res.end('Model download failed. Retry when connected.')}else if(!res.destroyed)res.destroy()}
   finally{clearTimeout(timer);res.off('close',cancel)}
   return;
  }
  const probeRuntime=rel.startsWith('src/probe-runtime/')?rel.slice('src/probe-runtime/'.length):null;
  const probeAsset=rel.startsWith('src/aurora-probe/')?rel.slice('src/aurora-probe/'.length):null;
  if((probeRuntime&&PROBE_RUNTIME_FILES.includes(probeRuntime)&&probeRuntime!=='LICENSE')||(probeAsset&&["manifest.json","encoder.onnx","text.onnx","velocity.onnx","tokenizer.json"].includes(probeAsset))){const name=probeRuntime||probeAsset;let data;try{data=await readFile(resolve(root,rel))}catch{data=await readFile(resolve(probeRuntime?await prepareProbeRuntime():resolve(root,'.cache','aurora-probe'),name))}res.writeHead(200,{...headers,'Content-Type':types[extname(name)],'Content-Length':data.length});res.end(req.method==='HEAD'?undefined:data);return}
  if(rel!=='index.html'&&rel!=='src/mirage-cactus.wasm'&&(!/^src\/[a-zA-Z0-9_-]+\.(?:js|mjs|css)$/.test(rel)))throw Error('Not public');
  const file=await realpath(resolve(root,rel));
  if(!file.startsWith(root+sep))throw Error('Outside project');
  const data=await readFile(file);
  res.writeHead(200,{...headers,'Content-Type':types[extname(file)],'Content-Length':data.length});res.end(req.method==='HEAD'?undefined:data);
 }catch{res.writeHead(404,{...headers,'Content-Type':'text/plain; charset=utf-8'});res.end(req.method==='HEAD'?undefined:'Not found');}
});
server.listen(port,'127.0.0.1',()=>console.log(`http://localhost:${server.address().port}${tunnel?' (Civitai tunnel mode)':''}`));
