// Manual session recovery only; no browser storage. Reports are user-provided,
// not provider-authenticated. Never replay a paid submission on import.
import {parseGrade,parseLegacyGrade,RUBRIC_VERSION} from './grading.js';
export function recoverReview(bundle,rows){
 if(bundle?.schema!=='preflight-review-v1'||!Array.isArray(bundle.items)||bundle.items.length>1000)throw Error('Select a Preflight review JSON');
 const key=r=>JSON.stringify([r.path,r.imageHash,r.captionHash]);
 const index=new Map(rows.map(r=>[key(r),r])),seen=new Set(),changes=[],grades=[];
 for(const item of bundle.items){const r=index.get(key(item));if(!r)continue;if(seen.has(r.id))throw Error('Duplicate report entry for '+r.path);seen.add(r.id);if(!['keep','poor','auto','exclude'].includes(item.decision))throw Error('Invalid restored decision');
 const decision=item.decision==='exclude'?'poor':item.decision;if(r.error&&decision==='keep')throw Error('Cannot protect a failed image');changes.push({id:r.id,decision,proposed:item.proposed===true,...(decision==='poor'&&item.duplicateRemoved===true?{duplicateRemoved:true}:{})});
 const incoming=item.historicalGrades??item.visionGrades??[];if(!Array.isArray(incoming)||incoming.length>1000)throw Error('Invalid grading history');for(const g of incoming){if(g?.imageHash!==r.imageHash||g.captionHash!==r.captionHash||![RUBRIC_VERSION,'technical-review-v7'].includes(g.rubricVersion)||typeof g.model!=='string'||!(/^[\w./:@+-]{1,180}$/).test(g.model)||!Number.isInteger(g.repeat)||g.repeat<1||g.repeat>3||typeof g.contextKey!=='string'||g.contextKey.length>8000||!['compare','edit','image-only'].includes(g.captionMode))continue;
 let rating;if(g.status==='rated'){rating=(g.rubricVersion===RUBRIC_VERSION?parseGrade:parseLegacyGrade)(JSON.stringify(g),g.captionIncluded===true,g.captionMode);if(rating.status!=='rated')continue;}else if(g.status==='unrated'){rating={status:'unrated',reason:typeof g.reason==='string'&&g.reason.length<80?g.reason:'invalid_schema',...(typeof g.refusalExplanation==='string'&&g.refusalExplanation.length<=600?{refusalExplanation:g.refusalExplanation}:{})}}else continue;
 grades.push({id:r.id,path:r.path,imageHash:r.imageHash,captionHash:r.captionHash,model:g.model,repeat:g.repeat,rubricVersion:g.rubricVersion,contextKey:g.contextKey,captionMode:g.captionMode,captionIncluded:g.captionIncluded===true,reportedBuzz:Number.isFinite(g.reportedBuzz)&&g.reportedBuzz>=0?g.reportedBuzz:null,superseded:g.superseded===true,imported:true,...rating,...(typeof g.workflowId==='string'&&g.workflowId.length<=128?{workflowId:g.workflowId}:{}),...(typeof g.idempotencyKey==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(g.idempotencyKey)?{idempotencyKey:g.idempotencyKey}:{})});}
 }
 if(!changes.length)throw Error('No image and caption hashes match the current dataset');return {changes,grades,unmatched:rows.length-changes.length};
}
