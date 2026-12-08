import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {validateManifest} from '../src/local-analysis-assets.js';
const root=new URL('../dist/src/aurora100-probe/',import.meta.url);
const m=validateManifest(JSON.parse(await readFile(new URL('manifest.json',root),'utf8')));
const buffers={};
for(const f of m.files){const b=await readFile(new URL(f.name,root));if(b.length!==f.bytes||createHash('sha256').update(b).digest('hex')!==f.sha256)throw Error('Integrity failure '+f.name);buffers[f.name]=b}
const ort=await import('../dist/src/probe-runtime/ort.wasm.min.mjs');ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=new URL('../dist/src/probe-runtime/',import.meta.url).href;
const run=async(name,inputs)=>{const s=await ort.InferenceSession.create(buffers[name],{executionProviders:['wasm'],graphOptimizationLevel:'basic'});try{return await s.run(inputs)}finally{await s.release()}};
const T=(type,data,dims)=>new ort.Tensor(type,data,dims),finite=(t,n)=>{if(t.data.length!==n||!t.data.every(Number.isFinite))throw Error('Unexpected output');return t};
const z=finite((await run('encoder.onnx',{image:T('float32',new Float32Array(196608),[1,3,256,256])})).latent,32768);
const ids=new BigInt64Array(192);ids.set([2n,32n,3n]);const {context,mask}=await run('text.onnx',{ids:T('int64',ids,[1,192])});finite(context,192*512);
const v=await run('velocity.onnx',{latent:z,timestep:T('float32',Float32Array.of(.5),[1]),context,mask});
finite(v.velocity,32768);finite(v.features,256*512);if(m.graph_contract==='aurora100-flow-head-v2')finite(v.block12,512);console.log('100M WASM graph smoke passed; GPU remains unverified');
