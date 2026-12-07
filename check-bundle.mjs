// Conservative source bound: uncompressed tracked bytes + ZIP overhead <= 7 MiB.
// Actual Civitai CLI --package-only must still be checked for untracked files.
import {execFileSync} from 'node:child_process';
import {statSync} from 'node:fs';
const paths=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);let size=22;
for(const p of paths){const s=statSync(p);if(!s.isFile())throw Error('Unexpected non-file: '+p);if(s.size>10*1024*1024)throw Error('File exceeds CLI 10 MiB cap: '+p);size+=s.size+256+2*Buffer.byteLength(p)}
console.log('Conservative source bundle bound:',size,'bytes; base64 approx',Math.ceil(size/3)*4);
if(size>7*1024*1024)throw Error('Source package exceeds 7 MiB safety budget');
