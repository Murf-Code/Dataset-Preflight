// Tiny explicit persistence probe; never stores images, captions or model weights.
const KEY='preflight-storage-probe-v1',MARKER='preflight-probe-ok-v1';
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('Storage request failed'))});
const complete=t=>new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(t.error||Error('Storage transaction failed'))});
async function cache(scope){const c=await scope.caches.open(KEY),key='https://preflight.invalid/'+KEY;return {read:async()=>await (await c.match(key))?.text(),write:async()=>c.put(key,new Response(MARKER))}}
async function idb(scope){const request=scope.indexedDB.open(KEY,1);request.onupgradeneeded=()=>request.result.createObjectStore('probe');const db=await req(request);return {read:async()=>req(db.transaction('probe').objectStore('probe').get(KEY)),write:async()=>{const tx=db.transaction('probe','readwrite'),done=complete(tx);tx.objectStore('probe').put(MARKER,KEY);await done},close:()=>db.close()}}
async function opfs(scope){const root=await scope.navigator.storage.getDirectory();return {read:async()=>{try{return await (await (await root.getFileHandle(KEY)).getFile()).text()}catch(e){if(e.name==='NotFoundError')return undefined;throw e}},write:async()=>{const h=await root.getFileHandle(KEY,{create:true}),w=await h.createWritable();try{await w.write(MARKER);await w.close()}catch(e){await w.abort().catch(()=>{});throw e}}}}
async function webStorage(scope){const store=scope.localStorage;return {read:async()=>store.getItem(KEY),write:async()=>store.setItem(KEY,MARKER)}}
export async function probeStore(open,{timeoutMs=5000}={}){
 let timer,closed=false,store;
 const operation=(async()=>{try{store=await open();if(closed)return;const prior=await store.read();if(closed)return;await store.write();if(closed)return;const verified=await store.read()===MARKER;return {state:verified?(prior===MARKER?'retained':'written'):'failed',error:verified?null:'ReadbackMismatch'}}finally{store?.close?.()}})();
 try{return await Promise.race([operation,new Promise(resolve=>{timer=setTimeout(()=>{closed=true;resolve({state:'unknown',error:'Timeout'})},timeoutMs)})])}catch(e){return {state:'blocked',error:String(e?.name||'Error').slice(0,80)}}finally{clearTimeout(timer)}
}
export async function probePersistence(scope=globalThis){
 const methods={cacheStorage:cache,indexedDB:idb,opfs,localStorage:webStorage};
 const entries=await Promise.all(Object.entries(methods).map(async([key,open])=>[key,await probeStore(()=>open(scope))]));
 return {originType:scope.origin==='null'?'opaque':typeof scope.origin==='string'?'named':'unknown',embedded:scope.parent!==scope,checkedAt:new Date().toISOString(),methods:Object.fromEntries(entries)};
}
export function persistenceLabel(result){return ({written:'Write verified',retained:'Previous marker found',blocked:'Unavailable',failed:'Readback failed',unknown:'Timed out'})[result?.state]||'Not checked'}
