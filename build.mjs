import { mkdir,cp,rm } from 'node:fs/promises';
import {prepareVisionRuntime,RUNTIME_FILES} from './prepare-vision.mjs';
import {join} from 'node:path';
await rm('dist',{recursive:true,force:true});await mkdir('dist');for(const p of ['index.html','src'])await cp(p,`dist/${p}`,{recursive:true});const runtime=await prepareVisionRuntime();await mkdir('dist/src/vision-runtime',{recursive:true});for(const f of [...RUNTIME_FILES,'manifest.json'])await cp(join(runtime,f),join('dist/src/vision-runtime',f));console.log('Static build complete (local vision runtime included; model weights fetched only on demand)');
