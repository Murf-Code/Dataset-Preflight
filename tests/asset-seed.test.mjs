import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {inflateSeed} from '../src/asset-seed.js';
import {selectSeeds} from '../prepare-asset-seeds.mjs';
const bytes=Buffer.from('runtime seed '.repeat(1000)),gz=gzipSync(bytes),hash=createHash('sha256').update(bytes).digest('hex');
test('seed round trip, length bounds, and hash mismatch',async()=>{
 assert.deepEqual(Buffer.from(await inflateSeed(gz,bytes.length,hash)),bytes);
 await assert.rejects(inflateSeed(gz,bytes.length-1,hash));
 await assert.rejects(inflateSeed(gz,bytes.length+1,hash));
 await assert.rejects(inflateSeed(gz,bytes.length,'a'.repeat(64)));
});
test('seed packing keeps headroom and skips oversized files',()=>{
 const candidates=[{name:'common',gzip:Buffer.alloc(50)},{name:'gpu',gzip:Buffer.alloc(3000)},{name:'cpu',gzip:Buffer.alloc(600)}];
 const {selected,used}=selectSeeds(candidates,1700);
 assert.deepEqual(selected.map(x=>x.name),['common','cpu']);assert.ok(used<=1700);
});
