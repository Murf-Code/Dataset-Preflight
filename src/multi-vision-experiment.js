import {connectMirage} from './mirage-client.js';
import {MODEL} from './mirage-runtime.js';
import {connectVision,VISION_MODELS,cosine} from './local-vision.js';
import {hybridPlan,splitCaption,inventoryEvidence} from './mirage-hybrid.js';
import {LIGHT,metrics} from './mirage-calibration.js';
import {imageContext,hybridTechnical,regionEvidence,blankRaster,degrade} from './mirage-images.js';
import {chooseImages,bbox,area} from './mirage-gauntlet.js';
import {distance} from './review.js';
import {yieldBrowser} from './mirage-scheduler.js';
export const MULTI_STAGES=['technical','mirage','clip_full','clip_crop','clip_controls','captioner','dataset_similarity'];
const uniq=a=>[...new Set(a)];
const key=r=>r.image+'\0'+r.sha256+'\0'+r.caption_sha256;
const rowKey=(r,access)=>r.path+'\0'+r.imageHash+'\0'+(access?r.captionHash:null);
const priorStages=new Set(['technical_quality','blind','keyword_description','referenced_combined','regional_evidence']);
export function baselineIndex(report,trigger,access){
 const out=new Map();if(!report||report.schema!=='preflight-mirage-browser-v5'||report.model?.revision!==MODEL.revision||report.model?.engine!==MODEL.engine||report.caption_access!==access||String(report.config?.trigger??'')!==trigger||!Array.isArray(report.records))return out;
 for(const r of report.records){if(!priorStages.has(r.stage)||!['measured','partial','unavailable'].includes(r.status))continue;const k=key(r);if(!out.has(k))out.set(k,new Map());out.get(k).set(r.stage,r)}
 return out
}
export function planQueries(caption,otherCaption,trigger,seed){
 const normalize=s=>splitCaption(s).filter(t=>t!==trigger.trim().toLowerCase().replace(/[_-]+/g,' ')),tags=normalize(caption),other=normalize(otherCaption),p=hybridPlan(caption,trigger,seed);
 const prompt=a=>a.length?'An image depicting '+a.join(', '):null;
 const selected=uniq([...p.subjects,...p.keywords,...tags]).slice(0,24);
 const wrong=other.length?uniq(other).slice(0,24):[];
 const queries=[];
 for(let i=0;i<selected.length;i+=8)queries.push({role:'caption_chunk',text:prompt(selected.slice(i,i+8))});
 for(let i=0;i<Math.min(wrong.length,selected.length||8);i+=8)queries.push({role:'shuffled_caption_chunk',text:prompt(wrong.slice(i,i+8))});
 for(const concept of p.subjects)queries.push({role:'expected_subject',concept,text:'An image of a '+concept});
 for(const concept of p.counter_keywords.slice(0,p.subjects.length))queries.push({role:'alternative_subject',concept,text:'An image of a '+concept});
 for(const f of p.fields.filter(f=>f.kind==='attribute')){const attr=f.source[0];if(attr)queries.push({role:'expected_attribute',concept:attr,text:'An image showing '+attr})}
 return {plan:p,queries,caption_tags:tags.length,tested_tags:selected.length,note:'Caption chunks are bounded and may be token-truncated; shuffled captions and alternative species are hypothetical negatives.'};
}
export function scoreQueries(vector,queries,vectors){
 if(queries.length!==vectors.length)throw Error('Embedding/query count mismatch');return queries.map((q,i)=>({...q,cosine:cosine(vector,vectors[i])}));
}
function mean(a){a=a.filter(Number.isFinite);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null}
export function scoreSummary(scores){const avg=role=>mean(scores.filter(x=>x.role===role).map(x=>x.cosine)),expected=avg('caption_chunk'),shuffled=avg('shuffled_caption_chunk'),subject=avg('expected_subject'),alternative=avg('alternative_subject');return {caption_cosine:expected,shuffled_cosine:shuffled,caption_margin:expected!==null&&shuffled!==null?expected-shuffled:null,subject_cosine:subject,alternative_cosine:alternative,subject_margin:subject!==null&&alternative!==null?subject-alternative:null,note:'Cosine similarity is not a probability, quality score or verified semantic entailment.'}}
export function nearestEmbeddings(vectors,limit=3){return [...vectors].map(([id,v])=>({id,neighbors:[...vectors].filter(([k])=>k!==id).map(([k,x])=>({id:k,cosine:cosine(v,x)})).filter(x=>x.cosine!==null).sort((a,b)=>b.cosine-a.cosine||a.id.localeCompare(b.id)).slice(0,limit)}))}
export function chooseRegion(blind,keyword,refs,plan){
 const b=inventoryEvidence(blind,plan),k=inventoryEvidence(keyword,plan);
 if(b?.primary)return {...b.primary,source:'blind_inventory'};
 if(k?.primary)return {...k.primary,source:'keyword_inventory'};
 // Reference-only regions are explicitly unverified candidates, never ground-truth.
 const candidates=(refs??[]).flatMap(r=>Array.isArray(r.boxes)?r.boxes.filter(b=>bbox({bbox:b})).map(b=>({bbox:b,name:r.concept,concept:r.concept,score:r.raw_reference?.probability??null,source:'referenced_box_unverified'})):[]);
 return candidates.sort((a,b)=>area(b.bbox)-area(a.bbox))[0]??null
}
export function captionOverlap(caption,generated,trigger=''){const tokens=s=>uniq(splitCaption(s).filter(t=>t!==trigger).flatMap(t=>t.match(/[\p{L}\p{N}]+/gu)||[])).filter(t=>t.length>2&&!['the','and','with','this','that','for','from','are','image','picture'].includes(t)),a=tokens(caption),b=tokens(generated),matches=a.filter(t=>b.includes(t));return {expected_token_count:a.length,generated_token_count:b.length,matched_tokens:matches,coverage:a.length?matches.length/a.length:null,note:'Lexical overlap only; captions may omit valid details and synonyms.'}}
const error=e=>String(e?.message||e);
export async function runMultiExperiment({selected,allRows,getFile,humanLabel,captionAccess,trigger,seed,baseline,enabled,signal,onStatus,onRecord,report}){
 const started=performance.now(),prior=baselineIndex(baseline,trigger,captionAccess),vectors=new Map(),regions=new Map(),plans=new Map(),controls=new Set(chooseImages(selected,seed^0x17335a,Math.min(10,selected.length)).map(r=>r.id)),byId=new Map(selected.map(r=>[r.id,r]));
 report.models={technical:{backend:'canvas'},mirage:{...MODEL},clip:VISION_MODELS.clip,captioner:VISION_MODELS.captioner};
 report.enabled={...enabled};report.model_runs={};report.control_count=controls.size;report.baseline={source_schema:baseline?.schema??null,source_finished:baseline?.finished_utc??null,matching_images:selected.filter(r=>prior.has(rowKey(r,captionAccess))).length,note:'Prior records reused only when model, caption access, trigger, image and caption hashes match.'};report.records=[];report.stages=MULTI_STAGES;
 const baseKey=r=>({image:r.path,sha256:r.imageHash,caption_sha256:captionAccess?r.captionHash:null,human_label:humanLabel(r),manual_decision:r.decision,control:controls.has(r.id)});
 const emit=(r,stage,status,summary,elapsed_ms,calls=[])=>{const rec={...baseKey(r),stage,status,summary,elapsed_ms,calls};report.records.push(rec);onRecord(rec)};
 const stage=async(r,name,fn)=>{signal.throwIfAborted();const t=performance.now(),calls=[];try{const result=await fn(calls);emit(r,name,result.status??'measured',result.summary??result,Math.round(performance.now()-t),calls)}catch(e){emit(r,name,signal.aborted?'stopped':'error',{error:error(e)},Math.round(performance.now()-t),calls);signal.throwIfAborted()}};
 const timed=async(calls,variant,fn)=>{signal.throwIfAborted();const t=performance.now(),entry={variant};calls.push(entry);try{return await fn()}catch(e){entry.error=error(e);throw e}finally{entry.elapsed_ms=Math.round(performance.now()-t)}};
 const ctxFor=r=>imageContext(getFile(r.id),r,captionAccess?r.caption:'');
 const loop=async(name,fn)=>{for(let i=0;i<selected.length;i++){signal.throwIfAborted();onStatus(name+' · '+(i+1)+'/'+selected.length);await yieldBrowser();await fn(selected[i],i)}};
 const modelProgress=kind=>p=>{if(p.phase==='download')onStatus(kind+' · downloading '+(p.loaded/1e6).toFixed(1)+' / '+(p.total/1e6).toFixed(1)+' MB');else if(p.status==='progress'&&Number.isFinite(p.progress))onStatus(kind+' · '+p.file+' · '+p.progress.toFixed(0)+'%');else if(p.file)onStatus(kind+' · '+p.file);else onStatus(kind+' · loading model')};
 async function runModel(kind,stages,connect,fn){
  if(!enabled[kind]){report.model_runs[kind]={status:'disabled'};for(const r of selected)for(const name of stages)emit(r,name,'skipped',{reason:'Model disabled'},0);return}
  let engine;const t=performance.now();try{engine=await connect();report.model_runs[kind]={status:'loaded',metadata:engine.metadata};await fn(engine);report.model_runs[kind].status='finished'}catch(e){report.model_runs[kind]={...report.model_runs[kind],status:signal.aborted?'stopped':'unavailable',error:error(e)};if(!signal.aborted){const done=new Set(report.records.filter(x=>stages.includes(x.stage)).map(x=>key(x)+'\0'+x.stage));for(const r of selected)for(const name of stages)if(!done.has(rowKey(r,captionAccess)+'\0'+name))emit(r,name,'unavailable',{reason:error(e)},0)}}finally{try{await engine?.close()}catch(e){report.model_runs[kind].cleanup_error=error(e)}report.model_runs[kind].wall_ms=Math.round(performance.now()-t)}signal.throwIfAborted()
 }
 try{
  await loop('Technical measurements',async(r,i)=>{const other=selected[(i+Math.max(1,Math.floor(selected.length/2)))%selected.length],plan=planQueries(captionAccess?r.caption:'',captionAccess&&other!==r?other.caption:'',trigger,seed^(parseInt(r.imageHash.slice(0,8),16)||0));plans.set(r.id,plan);
   await stage(r,'technical',async()=>{const old=prior.get(rowKey(r,captionAccess))?.get('technical_quality');const technical=old?.status==='measured'?old.summary:await hybridTechnical(await ctxFor(r),getFile(r.id));return {technical,source:old?.status==='measured'?'experiment_5':'live',caption_plan:plan,nearest_fingerprints:allRows.filter(o=>o.id!==r.id&&r.finger&&o.finger).map(o=>({image:o.path,sha256:o.imageHash,distance:distance(r.finger,o.finger)})).sort((a,b)=>a.distance-b.distance).slice(0,3)}})
  });
  // Reuse previous Mirage calls without rerunning when all required evidence exists.
  const needsLive=selected.some(r=>{const p=prior.get(rowKey(r,captionAccess));return !p?.get('blind')?.calls?.[0]?.raw||!p?.has('keyword_description')});
  await runModel('mirage',['mirage'],async()=>needsLive?connectMirage(modelProgress('Mirage'),signal):{metadata:{...MODEL,reused:true},close(){}},async engine=>loop('Mirage',async r=>stage(r,'mirage',async calls=>{
   const old=prior.get(rowKey(r,captionAccess)),p=plans.get(r.id).plan;let blind=old?.get('blind')?.calls?.[0]?.raw,kw=old?.get('keyword_description')?.calls?.[0]?.raw,refs=old?.get('referenced_combined')?.summary?.references??[],source='experiment_5';
   if(!blind||!old?.has('keyword_description')){const ctx=await ctxFor(r);source='live';const describe=(keywords)=>engine.describe({rgb:ctx.base.rgb.slice(0),width:ctx.base.width,height:ctx.base.height,options:LIGHT,keywords});blind=(await timed(calls,'blind',()=>describe(null))).raw;if(p.keywords.length)kw=(await timed(calls,'keywords',()=>describe(p.keywords))).raw;else kw=null;refs=[]}
   const region=chooseRegion(blind,kw,refs,p);if(region)regions.set(r.id,{region,raw:region.source==='blind_inventory'?blind:kw??blind});
   return {source,blind:inventoryEvidence(blind,p),keyword:inventoryEvidence(kw,p),blind_raw:blind??null,keyword_raw:kw??null,reference_boxes:refs,region,blind_metrics:blind?metrics(blind):null,keyword_metrics:kw?metrics(kw):null}
  })));
  await runModel('clip',['clip_full','clip_crop','clip_controls'],()=>connectVision('clip',modelProgress('CLIP'),signal),async engine=>loop('CLIP',async r=>{
   let ctx,embedding,textVectors;const p=plans.get(r.id),qs=p.queries;
   await stage(r,'clip_full',async calls=>{ctx=await ctxFor(r);embedding=await timed(calls,'image_embedding',()=>engine.embedImage(ctx.base));vectors.set(r.id,embedding);textVectors=[];for(let i=0;i<qs.length;i+=8)textVectors.push(...await timed(calls,'text_embeddings',()=>engine.embedText(qs.slice(i,i+8).map(q=>q.text))));const scores=scoreQueries(embedding,qs,textVectors);return {scores,...scoreSummary(scores),embedding_dimensions:embedding.length,query_count:qs.length}});
   await stage(r,'clip_crop',async calls=>{const region=regions.get(r.id);if(!region||!ctx||!textVectors||textVectors.length!==qs.length)return {status:'unavailable',summary:{reason:'No candidate region or full image embeddings'}};const cropped=await regionEvidence(ctx,region.region,region.raw,getFile(r.id)),v=await timed(calls,'crop_embedding',()=>engine.embedImage(cropped.image)),scores=scoreQueries(v,qs,textVectors),full=scoreSummary(scoreQueries(embedding,qs,textVectors)),crop=scoreSummary(scores);return {region:region.region,technical:cropped.evidence,scores,...crop,subject_margin_delta:full.subject_margin!==null&&crop.subject_margin!==null?crop.subject_margin-full.subject_margin:null}});
   await stage(r,'clip_controls',async calls=>{if(!controls.has(r.id))return {status:'skipped',summary:{reason:'Not in seeded ten-image control set'}};if(!ctx||!textVectors||textVectors.length!==qs.length||!embedding)return {status:'unavailable',summary:{reason:'Missing original embeddings'}};const blank=await timed(calls,'blank_embedding',()=>engine.embedImage(blankRaster(ctx.base))),blur=await degrade(ctx,{operation:'blur',value:4},null,seed),blurry=await timed(calls,'blur_embedding',()=>engine.embedImage(blur.image));return {original:scoreSummary(scoreQueries(embedding,qs,textVectors)),blank:scoreSummary(scoreQueries(blank,qs,textVectors)),blur:scoreSummary(scoreQueries(blurry,qs,textVectors)),image_blank_cosine:cosine(embedding,blank),image_blur_cosine:cosine(embedding,blurry),blur_technical:blur.technical}}
   )
  }));
  await runModel('captioner',['captioner'],()=>connectVision('captioner',modelProgress('Captioner'),signal),async engine=>loop('Independent captioner',async r=>stage(r,'captioner',async calls=>{const ctx=await ctxFor(r),generated=await timed(calls,'image_to_text',()=>engine.caption(ctx.base));return {generated,comparison:captionAccess?captionOverlap(ctx.caption,generated,trigger):null,note:'Blind generated caption, never applied to dataset.'}})));
  const nearest=new Map(nearestEmbeddings(vectors).map(x=>[x.id,x.neighbors]));for(const r of selected){signal.throwIfAborted();const n=nearest.get(r.id);emit(r,'dataset_similarity',n?'measured':'unavailable',n?{neighbors:n.map(x=>({image:byId.get(x.id).path,sha256:byId.get(x.id).imageHash,cosine:x.cosine})),note:'Semantic similarity among sampled images, not a duplicate verdict.'}:{reason:'CLIP embedding unavailable'},0)}
  report.complete=report.records.length===selected.length*MULTI_STAGES.length;
 }catch(e){report.error=error(e);report.complete=false}
 finally{report.finished_utc=new Date().toISOString();report.timing={wall_ms:Math.round(performance.now()-started),record_count:report.records.length,call_count:report.records.reduce((n,r)=>n+r.calls.length,0),by_stage:Object.fromEntries(MULTI_STAGES.map(s=>{const rs=report.records.filter(r=>r.stage===s);return [s,{records:rs.length,measured:rs.filter(r=>r.status==='measured').length,errors:rs.filter(r=>r.status==='error').length,elapsed_ms:rs.reduce((n,r)=>n+r.elapsed_ms,0),calls:rs.reduce((n,r)=>n+r.calls.length,0)}]}))}}
 return report
}
