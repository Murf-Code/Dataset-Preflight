// Replay two private evidence exports. This does not download assets or infer false-positive rates.
import {readFile} from 'node:fs/promises';
import {spearman} from '../../src/probe-fizgig-comparison.js';
import {fence, quantile, verdict} from '../../src/aurora100-influence-math.js';
import {confirmationPanel, screenForConfirmation} from '../../src/aurora100-adaptive-review.js';

const mean = values => values.reduce((sum,v)=>sum+v,0)/values.length;
const id = row => row.sha256+'\0'+row.caption_sha256;
function inspect(report) {
  const {records, conditioning, backend, calls} = report;
  if (!report.complete || report.method!=='frozen-influence-v1' || !records.length ||
      new Set(records.map(row=>row.sha256)).size!==records.length ||
      records.some(r=>r.bank_scores.length!==2||!r.bank_scores.every(Number.isFinite))) {
    throw Error('Expected one complete legacy frozen-influence export with distinct image hashes and two finite scores per image.');
  }
  const banks = [0,1].map(i=>records.map(row=>row.bank_scores[i]));
  const rank = spearman(...banks), fences = banks.map(fence), medians = banks.map(b=>quantile(b,.5));
  const members = records.map(row=>row.reference_indices.map(bank=>new Set(bank.map(i=>records[i].sha256))));
  const statuses = {green:0,yellow:0,red:0};
  for (const row of records) {
    const status=verdict(...row.bank_scores,...fences,rank>=.5).status;
    if(status!==row.status) throw Error('Replayed status differs from report: '+row.image);
    statuses[status]++;
  }
  const low = new Set(records.filter(r=>r.bank_scores.every((score,i)=>score<.5*medians[i])).map(id));
  return {
    metrics:{conditioning,backend,images:records.length,wall_ms:report.wall_ms,calls,rank,
      mean_cosine:mean(records.map(row=>mean(row.bank_scores))),medians,fences,minimums:banks.map(a=>Math.min(...a)),statuses,
      reference_overlap:mean(members.map(([a,b])=>[...a].filter(x=>b.has(x)).length/Math.max(a.size,b.size,1))),
      parity_checks:Object.keys(report.backend_self_test?.relative_rms??{}).length,below_half_median:low.size},
    medians,fences,low,
  };
}

const paths=process.argv.slice(2);
if(paths.length!==2)throw Error('Usage: node tools/research/audit-browser-influence.mjs CAPTIONS.json VISUAL.json');
const reports=await Promise.all(paths.map(async path=>JSON.parse(await readFile(path,'utf8'))));
const captions=reports.find(r=>r.conditioning==='captions'),visual=reports.find(r=>r.conditioning==='null');
if(!captions||!visual||captions.revision!==visual.revision)throw Error('Expected caption and null reports of the same model revision.');
const c=inspect(captions), v=inspect(visual), joined=new Map(visual.records.map(r=>[id(r),r]));
const rows=captions.records;
if(rows.length!==joined.size||rows.some(r=>!joined.has(id(r))))throw Error('Evidence exports do not match by image and caption hash.');
const targets=rows.flatMap((row,i)=>screenForConfirmation(row.bank_scores,c.medians,c.fences,{wider:false})?[i]:[]);
const eligible=targets.filter(i=>!rows[i].manual_keep&&rows[i].caption_tokens>0);
const panel=confirmationPanel(rows.map(r=>({imageHash:r.sha256})),
  [0,1].map(b=>rows.map(r=>({reference_indices:r.reference_indices[b]}))),rows.map((_,i)=>i));
const base=panel?4*(panel.references.length+new Set([...panel.controls,...eligible]).size):null;
console.log(JSON.stringify({captions:c.metrics,visual:v.metrics,
  cross_conditioning_rank:spearman(rows.map(r=>mean(r.bank_scores)),rows.map(r=>mean(joined.get(id(r)).bank_scores))),
  below_half_median:{both:[...c.low].filter(k=>v.low.has(k)).length,either:new Set([...c.low,...v.low]).size},
  retrospective_routing:{screened:targets.length,eligible_for_confirmation:eligible.length,full_visual_candidates_screened:targets.filter(i=>v.low.has(id(rows[i]))).length,full_visual_candidates_routed:eligible.filter(i=>v.low.has(id(rows[i]))).length,
    full_visual_candidates:v.low.size,references:panel?.references.length,controls:panel?.controls.length,
    planned_extra_denoiser_calls:base,max_extra_denoiser_calls:base===null?null:base+2*eligible.length}
},null,2));
