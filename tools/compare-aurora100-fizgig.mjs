// Offline comparison. Historical logs lack hashes; exact unique filename stems
// and full membership required. Never treats a different dataset as matched.
import {readFile} from 'node:fs/promises';
import {parseFizgig,replayReference,imageKey,compareStats} from '../src/probe-fizgig-comparison.js';
const [reportPath,logPath]=process.argv.slice(2);
if(!reportPath||!logPath)throw Error('Usage: node tools/compare-aurora100-fizgig.mjs REPORT.json PER_IMAGE_LOSS.jsonl');
const report=JSON.parse(await readFile(reportPath,'utf8')),reference=parseFizgig(await readFile(logPath,'utf8'));
if(!report.complete||report.method!=='fizgig-group-loss-v1')throw Error('Expected a complete Fizgig-style report');
const rows=new Map();for(const r of report.records){const k=imageKey(r.image);if(rows.has(k))throw Error('Ambiguous report image stem: '+k);rows.set(k,r)}
const missing=reference.keys.filter(k=>!rows.has(k)),extra=[...rows.keys()].filter(k=>!reference.names.has(k));
if(missing.length||extra.length)throw Error('Dataset mismatch: '+(reference.keys.length-missing.length)+' shared stems, '+missing.length+' missing, '+extra.length+' extra. Use the exact historical training dataset.');
const replay=replayReference(reference),out={identity:'Exact unique filename stems only; original log does not authenticate image or caption bytes.',reference_epochs:reference.complete,images:rows.size,comparisons:[]};
for(const epoch of [8,16,24,30,32].filter(e=>e<=report.epochs.length)){
 const primary=Object.fromEntries([...rows].map(([k,r])=>[k,r.epoch_history[epoch-1].global])),control=Object.fromEntries([...rows].map(([k,r])=>[k,r.epoch_history[epoch-1].control]).filter(([,s])=>s));
 out.comparisons.push({epoch,primary:compareStats(primary,replay.final),rank4_control:Object.keys(control).length?compareStats(control,replay.final):null,same_epoch:replay.snapshots[epoch]?compareStats(primary,replay.snapshots[epoch]):null});
}
console.log(JSON.stringify(out,null,2));
