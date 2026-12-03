import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const root=new URL('../',import.meta.url);
const json=async name=>JSON.parse(await readFile(new URL(name,root),'utf8'));
test('submission has matching npm lockfile, scoped justification and portable build',async()=>{
 const m=await json('block.manifest.json'),p=await json('package.json'),l=await json('package-lock.json');
 assert.equal(m.version,p.version);assert.equal(l.version,p.version);assert.equal(l.packages[''].version,p.version);assert.equal(l.name,p.name);assert.deepEqual(l.packages[''].engines,p.engines);
 assert.deepEqual(m.scopes,['ai:write:budgeted']);assert.deepEqual(Object.keys(m.scopeJustifications),m.scopes);assert.ok(m.scopeJustifications[m.scopes[0]].length<=500);assert.ok(m.scopeJustifications[m.scopes[0]].trim());
 assert.equal(m.type,'block');assert.equal(m.page.path,'/');assert.equal(m.iframe.sandbox,'allow-scripts allow-forms');assert.equal(m.iframe.src,undefined);assert.equal(m.trustTier,undefined);assert.equal(m.buildCommand,'npm run build');assert.equal(m.outputDir,'dist');assert.equal(p.scripts.build,'node build.mjs');await access(new URL('build.mjs',root));
});
test('relative browser assets exist with exact Linux case',async()=>{
 const html=await readFile(new URL('index.html',root),'utf8');for(const m of html.matchAll(/(?:src|href)="(\.\/src\/[^" ]+)"/g))await access(new URL(m[1],root));
 const {readdir}=await import('node:fs/promises');for(const file of await readdir(new URL('src/',root))){if(!file.endsWith('.js'))continue;const data=await readFile(new URL('src/'+file,root),'utf8');for(const m of data.matchAll(/from\s*['"](\.\/[^'"]+)['"]/g))await access(new URL('src/'+m[1].slice(2),root));}
});
for(const tunnel of [false,true])test(`${tunnel?'tunnel':'local'} server serves assets with correct headers and denies private files`,{timeout:10000},async()=>{
 const p=spawn(process.execPath,['serve.mjs',...(tunnel?['--tunnel']:[])],{cwd:root,env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});
 try{
  const line=await Promise.race([once(p.stdout,'data').then(([b])=>b.toString()),once(p,'exit').then(([code])=>{throw Error('server exited '+code)})]);const base=line.match(/http:\/\/localhost:\d+/)?.[0].replace('localhost','127.0.0.1');assert.ok(base);
  for(const path of ['/','/index.html','/src/app.js','/src/style.css']){const r=await fetch(base+path,{headers:{Origin:'null'}});assert.equal(r.status,200);assert.equal(r.headers.get('access-control-allow-origin'),tunnel?'*':null);assert.equal(r.headers.get('x-content-type-options'),'nosniff');if(tunnel)assert.match(r.headers.get('content-security-policy'),/frame-ancestors https:\/\/civitai.com/);assert.ok((await r.text()).length>0);}
  for(const path of ['/package.json','/package-lock.json','/block.manifest.json','/.env','/tests/submission.test.mjs','/src/%2e%2e%2fpackage.json']){assert.equal((await fetch(base+path)).status,404,path);}
  assert.equal((await fetch(base+'/',{method:'HEAD'})).status,200);assert.equal((await fetch(base+'/',{method:'POST'})).status,405);
  if(tunnel)assert.equal((await fetch(base+'/',{method:'OPTIONS'})).status,204);
 }finally{p.kill();await once(p,'exit').catch(()=>{});}
});
