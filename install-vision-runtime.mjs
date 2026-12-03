import {mkdtemp,mkdir,readFile,copyFile,rm,writeFile,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const version='3.8.1',root=new URL('./src/local-runtime/',import.meta.url),tmp=await mkdtemp(join(tmpdir(),'preflight-runtime-'));
try {
 if(!process.env.npm_execpath)throw Error('Run npm run vision:runtime');
 const result=JSON.parse(execFileSync(process.execPath,[process.env.npm_execpath,'pack','@huggingface/transformers@'+version,'--ignore-scripts','--json','--pack-destination',tmp],{encoding:'utf8'}));
 const archive=join(tmp,result[0].filename);
 execFileSync('tar',['-xf',archive,'-C',tmp]);
 const pkg=JSON.parse(await readFile(join(tmp,'package','package.json'),'utf8'));
 if(pkg.name!=='@huggingface/transformers'||pkg.version!==version)throw Error('Unexpected runtime package');
 const names=['transformers.min.js','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm'];
 const staging=new URL('./src/.local-runtime-stage/',import.meta.url);
 await rm(staging,{recursive:true,force:true});await mkdir(staging,{recursive:true});
 for(const name of names)await copyFile(join(tmp,'package','dist',name),new URL(name,staging));
 await writeFile(new URL('version.json',staging),JSON.stringify({version,integrity:result[0].integrity},null,2));
 await rm(root,{recursive:true,force:true});await rename(staging,root);
 console.log('Local vision runtime '+version+' prepared. Model weights are not downloaded until browser consent.');
}finally{await rm(tmp,{recursive:true,force:true})}
