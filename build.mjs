import { mkdir,cp,rm } from 'node:fs/promises';
import {prepareVisionRuntime,RUNTIME_FILES} from './prepare-vision.mjs';
import {join} from 'node:path';
import {prepareProbeRuntime,RUNTIME_FILES as PROBE_RUNTIME_FILES} from './prepare-probe-runtime.mjs';
await rm('dist',{recursive:true,force:true});await mkdir('dist');for(const p of ['index.html','src'])await cp(p,`dist/${p}`,{recursive:true});const runtime=await prepareVisionRuntime();await mkdir('dist/src/vision-runtime',{recursive:true});for(const f of [...RUNTIME_FILES,'manifest.json'])await cp(join(runtime,f),join('dist/src/vision-runtime',f));const probeRuntime=await prepareProbeRuntime();await mkdir('dist/src/probe-runtime',{recursive:true});for(const f of PROBE_RUNTIME_FILES)await cp(join(probeRuntime,f),join('dist/src/probe-runtime',f));await cp('licenses/onnxruntime-LICENSE.txt','dist/src/probe-runtime/LICENSE.txt');
try{await cp('.cache/aurora-probe','dist/src/aurora-probe',{recursive:true});console.log('Training probe assets included')}catch(e){if(e.code!=='ENOENT')throw e;console.log('Training probe model assets absent; use verified exporter artifact before deployment.')}console.log('Static build complete');
