import {AUTO_INFLUENCE_METHOD} from './aurora100-adaptive-review.js';
export const COLORS=['green','yellow','red'];
export const LABELS={green:'Positive evidence',yellow:'Uncertain',red:'Priority review'};
const HASH=/^[a-f0-9]{64}$/;
const key=(a,b)=>a+'\0'+b;
export function matchAnalysis(report,rows){
 if(!['experiment-11b6-new-dataset-adaptive-v1','preflight-local-analysis-v1'].includes(report?.schema)||!Array.isArray(report.records))throw Error('Unsupported analysis report. Import a hash-verified adaptive review or local analysis export.');
 const by=new Map();
 for(const r of report.records){if(!HASH.test(r.sha256)||!HASH.test(r.caption_sha256)||!COLORS.includes(r.status)||!Number.isInteger(r.group)||r.group<1)throw Error('Invalid analysis record.');const k=key(r.sha256,r.caption_sha256);if(by.has(k))throw Error('Ambiguous duplicate report identity.');by.set(k,r)}
 return rows.flatMap(row=>{const r=by.get(key(row.imageHash,row.captionHash));return r?[{row,r}]:[]});
}
export function groupSummary(matches){const groups=new Map();for(const {r} of matches){const g=groups.get(r.group)??{group:r.group,total:0,green:0,yellow:0,red:0};g.total++;g[r.status]++;groups.set(r.group,g)}return [...groups.values()].sort((a,b)=>a.group-b.group)}
export function reviewExplanation(r){if([AUTO_INFLUENCE_METHOD,'frozen-influence-v1'].includes(r.method))return r.reason??'Experimental reference compatibility; not proof of training harm.';if(r.method==='fizgig-group-loss-v1')return r.reason??'Group-relative training-loss evidence. Not proof of training quality.';return r.status==='green'?'Positive contribution evidence in the miniature model.':r.status==='red'?'Priority inspection: negative average contribution. Not proof of a bad image.':'Mixed or weak contribution evidence. No removal recommendation.'}
