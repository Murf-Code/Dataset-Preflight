// Prepare the exact browser distribution at build time; no package lifecycle scripts or model weights.
import {mkdir,readFile,writeFile,rm,rename} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
export const VERSION='1.22.0';
export const RUNTIME_FILES=['ort.wasm.min.mjs','ort.webgpu.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm'];
const root=fileURLToPath(new URL('.',import.meta.url));
export const runtimeDir=resolve(root,'.cache','probe-runtime-'+VERSION);
const hash=b=>createHash('sha256').update(b).digest('hex');
let pending;
async function ready(){try{const m=JSON.parse(await readFile(join(runtimeDir,'manifest.json'),'utf8'));if(m.version!==VERSION)return false;for(const f of RUNTIME_FILES)if(hash(await readFile(join(runtimeDir,f)))!==m.sha256[f])return false;return true}catch{return false}}
export function unpackRuntime(tar){const files=new Map();for(let pos=0;pos+512<=tar.length;){const header=tar.subarray(pos,pos+512);if(header.every(x=>x===0))break;const name=header.subarray(0,100).toString().split('\0')[0],size=parseInt(header.subarray(124,136).toString().replace(/\0/g,'').trim(),8);if(!Number.isSafeInteger(size)||size<0||pos+512+size>tar.length)throw Error('Invalid npm archive');const f=name==='package/LICENSE'?'LICENSE':name.startsWith('package/dist/')?name.slice(13):null;if(RUNTIME_FILES.includes(f)){if(files.has(f))throw Error('Duplicate runtime file');files.set(f,tar.subarray(pos+512,pos+512+size))}pos+=512+Math.ceil(size/512)*512}for(const f of RUNTIME_FILES)if(!files.get(f)?.length)throw Error('Missing package asset '+f);return files}
export async function prepareProbeRuntime(){if(pending)return pending;pending=(async()=>{if(await ready())return runtimeDir;const temp=runtimeDir+'-tmp-'+process.pid;await mkdir(temp,{recursive:true});try{
 const npm=process.env.npm_execpath;const args=['pack','onnxruntime-web@'+VERSION,'--ignore-scripts','--json','--pack-destination',temp];const out=npm?execFileSync(process.execPath,[npm,...args],{encoding:'utf8',timeout:180000}):execFileSync(process.platform==='win32'?'npm.cmd':'npm',args,{encoding:'utf8',timeout:180000,shell:process.platform==='win32'});const [meta]=JSON.parse(out);if(meta.name!=='onnxruntime-web'||meta.version!==VERSION||!/^sha512-/.test(meta.integrity)||!/^onnxruntime-web-1\.22\.0\.tgz$/.test(meta.filename))throw Error('Unexpected npm package');const archive=await readFile(join(temp,meta.filename));if('sha512-'+createHash('sha512').update(archive).digest('base64')!==meta.integrity)throw Error('Runtime archive integrity mismatch');const files=unpackRuntime(gunzipSync(archive)),sha256={};for(const [f,b] of files){await writeFile(join(temp,f),b);sha256[f]=hash(b)}await rm(join(temp,meta.filename));await writeFile(join(temp,'manifest.json'),JSON.stringify({package:meta.name,version:VERSION,integrity:meta.integrity,sha256},null,2));await rm(runtimeDir,{recursive:true,force:true});await rename(temp,runtimeDir);return runtimeDir
 }finally{await rm(temp,{recursive:true,force:true})}})();try{return await pending}finally{pending=null}}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){console.log('Preparing optional browser vision runtime…');await prepareProbeRuntime();console.log('Vision runtime prepared.')}
