// Build-only asset seeding. Pre-compressed files are counted at full size
// against the same conservative budget as the original Civitai bundle.
import {mkdir,readFile,writeFile,readdir,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {gzipSync,deflateRawSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {prepareVisionRuntime} from './prepare-vision.mjs';
import {prepareProbeRuntime} from './prepare-probe-runtime.mjs';
export const APP_BUDGET=7_000_000; // Estimated ZIP bytes, below 10 MB after base64.
export const ZIP_HEADROOM=256_000; // Go CLI compression and host-envelope allowance.
const hash=b=>createHash('sha256').update(b).digest('hex');
export async function appSize(dir){
 let total=0;
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const path=join(dir,entry.name);
  if(entry.isDirectory())total+=await appSize(path);
  else{
   const n=(await stat(path)).size;
   if(n>10_000_000)throw Error('App file exceeds 10 MB: '+path);
   // Civitai packages files with ZIP Deflate. Count gzip seeds as stored bytes
   // plus worst-case block overhead; estimate other entries using standard Deflate.
   const compressed=path.endsWith('.gz')?n+Math.ceil(n/16383)*5+64:deflateRawSync(await readFile(path),{level:6}).length;
   total+=compressed+256+2*Buffer.byteLength(path);
  }
 }
 return total;
}
export function selectSeeds(candidates,budget){
 let used=0;const selected=[];
 for(const candidate of candidates){const cost=candidate.gzip.length+Math.ceil(candidate.gzip.length/16383)*5+768;if(cost<=budget-used){selected.push(candidate);used+=cost}}
 return {selected,used};
}
async function tokenizer(){
 const root='.cache/aurora100-probe',base='https://github.com/Murf-Code/Dataset-Preflight/releases/download/aurora100-model-v1/';
 let m,b;
 try{m=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));b=await readFile(join(root,'tokenizer.json'))}
 catch{
  const get=async name=>{const r=await fetch(base+name,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('HTTP '+r.status);return Buffer.from(await r.arrayBuffer())};
  m=JSON.parse(await get('manifest.json'));b=await get('tokenizer.json');
 }
 const f=m.files?.find(f=>f.name==='tokenizer.json');
 if(m.schema!=='preflight-aurora100-assets-v1'||m.model!=='AuroraAI-Research/AuroraIMG2-100M'||m.revision!=='8a79ccc3e1c3de521f820c1a5f0544b46debdae8'||!f||f.bytes!==b.length||b.length>2_000_000||hash(b)!==f.sha256)throw Error('Invalid model tokenizer');
 return b;
}
export async function prepareAssetSeeds(dist){
 const base=await appSize(dist),budget=APP_BUDGET-base-ZIP_HEADROOM-64_000;
 if(budget<=0)throw Error('No space for asset seed manifest.');
 const [vision,probe]=await Promise.all([prepareVisionRuntime(),prepareProbeRuntime()]);
 const candidates=[];
 function add(kind,name,bytes){const gzip=gzipSync(bytes,{level:9});candidates.push({kind,name,bytes:bytes.length,sha256:hash(bytes),gzip});console.log('Seed candidate:',kind+'/'+name,bytes.length,'->',gzip.length)}
 // Shared + small assets first. They are useful to both backends.
 add('vision-runtime','transformers.min.js',await readFile(join(vision,'transformers.min.js')));
 for(const name of ['ort.wasm.min.mjs','ort.webgpu.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.jsep.mjs'])add('probe-runtime',name,await readFile(join(probe,name)));
 try{add('aurora100-probe','tokenizer.json',await tokenizer())}catch(e){console.log('Model tokenizer seed skipped; downloaded on demand:',e.message)}
 // Auto prefers GPU. If the complete GPU WASM does not fit, CPU still can.
 for(const name of ['ort-wasm-simd-threaded.jsep.wasm','ort-wasm-simd-threaded.wasm'])add('probe-runtime',name,await readFile(join(probe,name)));
 const {selected}=selectSeeds(candidates,budget),root=join(dist,'src','asset-seeds');
 await mkdir(root,{recursive:true});const files={};
 for(const c of selected){
  const filename=c.kind+'--'+c.name+'.gz';
  await writeFile(join(root,filename),c.gzip);
  files[c.kind+'/'+c.name]={filename,bytes:c.bytes,compressed_bytes:c.gzip.length,sha256:c.sha256};
 }
 await writeFile(join(root,'manifest.json'),JSON.stringify({schema:'preflight-asset-seeds-v1',files}));
 await writeFile(join(root,'ONNXRUNTIME-LICENSE.txt'),await readFile('licenses/onnxruntime-LICENSE.txt'));
 await writeFile(join(root,'TRANSFORMERS-LICENSE.txt'),await readFile(join(vision,'LICENSE')));
 const saved=selected.reduce((n,c)=>n+c.bytes,0),packed=selected.reduce((n,c)=>n+c.gzip.length,0);
 const size=await appSize(dist);
 if(size+ZIP_HEADROOM>APP_BUDGET)throw Error('Seeded app exceeds budget: '+size);
 console.log('Seeded assets:',selected.map(c=>c.kind+'/'+c.name).join(', '));
 console.log('Seeded raw bytes:',saved,'compressed bytes:',packed,'estimated ZIP bytes:',size,'base64 budget with headroom:',Math.ceil((size+ZIP_HEADROOM)/3)*4);
 return {size,saved,packed,files};
}
