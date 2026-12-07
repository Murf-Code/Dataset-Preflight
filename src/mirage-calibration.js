import {bbox,area,mainObject,captionMetrics} from './mirage-gauntlet.js';
import {DESCRIPTION_OPTIONS} from './mirage-optimized.js';
export const STRESSES=[['blur','blur',1.5,4],['jpeg','jpeg',45,10],['noise','noise',12,35],['overexposure','exposure',.75,2],['underexposure','exposure',-.75,-2],['obstruction','obstruction',.15,.4]].flatMap(([kind,operation,mild,strong])=>[{id:kind+'_mild',kind,operation,value:mild,severity:1},{id:kind+'_strong',kind,operation,value:strong,severity:2}]);
export const CAL_STAGES=['technical_quality','baseline_full','baseline_no_masks',...STRESSES.map(s=>s.id),'calibration_summary'];
const fields=['bbox','score','description','position'];
export const FULL={...DESCRIPTION_OPTIONS,fields:[...fields,'mask']};
export const LIGHT={...DESCRIPTION_OPTIONS,fields};
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
const score=o=>typeof o?.score==='number'&&Number.isFinite(o.score)&&o.score>=0&&o.score<=1?o.score:null;
const background=/^(background|sky|clouds?|wall|floor|ground|ceiling|blanket|carpet|rug|grass|water|sand|smoke)$/i;
export function selectSubject(raw){
 const objects=Array.isArray(raw.objects)?raw.objects.filter(o=>bbox(o)&&score(o)!==null&&norm(o.name)):[];
 const links=Array.isArray(raw.relations)?raw.relations.filter(r=>['part_of','attached_to'].includes(r.predicate)&&r.subject!==r.object):[];
 const parts=new Set(links.map(r=>r.subject)),parents=new Set(links.map(r=>r.object));
 const candidates=objects.map(o=>{const b=bbox(o),center=1-Math.min(1,Math.hypot((b[0]+b[2])/2000-.5,(b[1]+b[3])/2000-.5)*Math.SQRT2);
 return {id:o.id,name:o.name,score:score(o),bbox:b,rank:score(o)*(.8+.12*Math.sqrt(area(b))+.08*center)*(parts.has(o.id)&&!parents.has(o.id)?.72:1)*(parents.has(o.id)?1.1:1)*(background.test(norm(o.name))?.8:1)}});
 candidates.sort((a,b)=>b.rank-a.rank||b.score-a.score);
 const old=mainObject(objects);
 return {main:candidates[0]??null,candidates,old_area_weighted:old?{name:old.name,score:old.score,bbox:old.bbox}:null,note:'Confidence-first heuristic with relationship and background hints; subject identity unverified.'}
}
export function watermarkEvidence(raw){
 if(!Array.isArray(raw.text))return {status:'unavailable',candidates:[],count:null};
 const key=s=>norm(s).replace(/[^\p{L}\p{N}]/gu,'');
 const entries=raw.text.map(o=>({string:String(o.string??''),score:score(o),bbox:bbox(o)}));
 const candidates=entries.filter(o=>o.score!==null&&o.score>=.5&&o.string.trim()).map(o=>{
 const b=o.bbox,k=key(o.string),cues=[/©|®|copyright/i.test(o.string)?'copyright_symbol':null,/@[\p{L}\p{N}_]|https?:|www\.|\.com\b/i.test(o.string)?'handle_or_url':null,k.length>=4&&entries.some(p=>p!==o&&p.score!==null&&p.score>=.5&&key(p.string)===k)?'repeated_text':null,b&&(b[0]<100||b[1]<100||b[2]>900||b[3]>900)?'edge_position':null].filter(Boolean);
 return {...o,cues,review_candidate:cues.length>0||o.score>=.75}});
 return {status:'measured',count:entries.length,candidates,review_count:candidates.filter(o=>o.review_candidate).length,note:'OCR review cues only, not a watermark verdict.'}
}
function words(s){return (norm(s).match(/[\p{L}\p{N}]+/gu)||[]).map(w=>w.length>4&&w.endsWith('ies')?w.slice(0,-3)+'y':w.length>3&&w.endsWith('s')&&!/(ss|us|is)$/.test(w)?w.slice(0,-1):w)}
const stop=new Set('a an the and or with in on at of to is are as for from by this that it'.split(' '));
function strings(v){return typeof v==='string'?[v]:Array.isArray(v)?v.flatMap(strings):v&&typeof v==='object'?Object.entries(v).filter(([k])=>!['id','bbox','mask','score'].includes(k)).flatMap(([,x])=>strings(x)):[]}
export function captionCalibration(caption,raw,trigger=''){
 if(!caption)return {status:'unavailable',reason:'No caption'};
 const obs={scene:raw.scene,objects:(Array.isArray(raw.objects)?raw.objects:[]).filter(o=>score(o)!==null&&score(o)>=.3),regions:raw.regions,relations:raw.relations,events:raw.events};
 const actual=new Set(strings(obs).flatMap(words)),expected=[...new Set(String(caption).split(',').filter(t=>norm(t)&&norm(t)!==norm(trigger)).flatMap(words).filter(w=>!stop.has(w)))];
 if(!actual.size||!expected.length)return {status:'unavailable',reason:'No comparable descriptive evidence'};
 const matched=expected.filter(t=>actual.has(t));
 return {status:'measured',normalized_coverage:matched.length/expected.length,matched_tokens:matched.sort(),unmatched_tokens:expected.filter(t=>!actual.has(t)).sort(),old_lexical:captionMetrics(caption,raw),note:'Normalized token matching, not semantic entailment.'}
}
export function metrics(raw,caption='',trigger=''){
 const objects=Array.isArray(raw.objects)?raw.objects:[],valid=objects.filter(o=>score(o)!==null),scores=valid.map(score);
 return {subject:selectSubject(raw),object_count:objects.length,max_score:scores.length?Math.max(...scores):null,above_03:valid.filter(o=>score(o)>=.3).length,above_05:valid.filter(o=>score(o)>=.5).length,filtered_objects:valid.filter(o=>score(o)>=.3).map(o=>({name:o.name,id:o.id,score:score(o),bbox:bbox(o),description:o.description??null})),watermark:watermarkEvidence(raw),caption:captionCalibration(caption,raw,trigger),scene:raw.scene??null}
}
export function compare(base,current,raw){
 const target=base.subject.main,name=norm(target?.name),matching=name?raw.objects.filter(o=>norm(o.name)===name&&score(o)!==null):[],same=matching.length?Math.max(...matching.map(score)):null;
 return {baseline_subject:target?.name??null,current_subject:current.subject.main?.name??null,label_retained:name?matching.length>0:null,original_subject_score:same,original_subject_delta:same!==null&&target?.score!=null?same-target.score:null,max_score_delta:current.max_score!==null&&base.max_score!==null?current.max_score-base.max_score:null,note:'Exact normalized label match, not verified instance identity. Missing scores stay null.'}
}
export function summarize(entries){
 return Object.fromEntries([...new Set(STRESSES.map(d=>d.kind))].map(kind=>{const series=entries.filter(x=>x.kind===kind).sort((a,b)=>a.severity-b.severity);const [a,b]=series;const mono=k=>a?.comparison?.[k]!=null&&b?.comparison?.[k]!=null?a.comparison[k]<=0&&b.comparison[k]<=a.comparison[k]:null;return [kind,{series,monotonic_subject_decline:mono('original_subject_delta'),monotonic_max_decline:mono('max_score_delta')}]}))
}
export async function runCalibrationStage(name,ctx,api,signal,config={}){
 const start=performance.now(),calls=[];let status='measured',summary;
 const call=async(image,options,tag)=>{signal.throwIfAborted();const t=performance.now(),c={variant:tag,options,width:image.width,height:image.height};calls.push(c);try{const out=await api.describe(image,options);if(!out.raw||out.raw.error||!Array.isArray(out.raw.objects))throw Error('Invalid objects response');c.raw=out.raw;c.engine_ms=out.engine_ms;c.schedule_ms=out.schedule_ms??null;c.visibility=out.visibility??null;return out.raw}catch(e){c.error=String(e?.message||e);throw e}finally{c.elapsed_ms=Math.round(performance.now()-t)}};
 const spec=STRESSES.find(d=>d.id===name);
 try{
 signal.throwIfAborted();
 if(name==='technical_quality'){ctx.calTechnical=await api.technical(ctx);summary=ctx.calTechnical;ctx.calRasterTechnical=await api.rasterTechnical(ctx)}
 else if(name==='baseline_full'||name==='baseline_no_masks'){
 const raw=await call(ctx.base,name==='baseline_full'?FULL:LIGHT,name),m=metrics(raw,ctx.caption,config.trigger);
 summary={...m,missing_sections:DESCRIPTION_OPTIONS.sections.filter(k=>!Object.hasOwn(raw,k)),mask_count:raw.objects.filter(o=>Array.isArray(o.mask)&&o.mask.length).length};
 if(summary.missing_sections.length)status='partial';
 const entry={metrics:m,engine_ms:calls[0].engine_ms,raw};
 if(name==='baseline_full')ctx.calFull=entry;
 else ctx.calBase=entry;
 }else if(name==='calibration_summary'){
 summary={baseline:ctx.calBase?.metrics.subject.main??null,baseline_technical:ctx.calTechnical??null,baseline_raster_technical:ctx.calRasterTechnical??null,mask_benchmark:ctx.calFull&&ctx.calBase?{full_ms:ctx.calFull.engine_ms,no_masks_ms:ctx.calBase.engine_ms,comparison:compare(ctx.calFull.metrics,ctx.calBase.metrics,ctx.calBase.raw),actual_no_mask_count:ctx.calBase.raw.objects.filter(o=>Array.isArray(o.mask)&&o.mask.length).length}:null,degradation:summarize(ctx.calEntries||[]),note:'Research only. No rejection decision.'};if(!ctx.calBase||!ctx.calFull||(ctx.calEntries||[]).some(x=>!['measured','skipped'].includes(x.status)))status='partial'
 }else if(spec){
 if(config.quick&&spec.severity===1){status='skipped';summary={reason:'Quick mode: strong variants only'}}
 else if(!ctx.calBase){status='unavailable';summary={reason:'No no-mask baseline'}}
 else {const v=await api.degrade(ctx,spec,ctx.calBase.metrics.subject.main,config.seed??42);if(!v){status='unavailable';summary={reason:'No subject box for controlled obstruction'}}else{const raw=await call(v.image,LIGHT,name),m=metrics(raw,ctx.caption,config.trigger);summary={...spec,actual_parameters:v.parameters,technical:v.technical,metrics:m,comparison:compare(ctx.calBase.metrics,m,raw)};if(DESCRIPTION_OPTIONS.sections.some(k=>!Object.hasOwn(raw,k)))status='partial'}}
 }else throw Error('Unknown calibration stage');
 }catch(e){status=signal.aborted?'stopped':'error';summary={error:String(e?.message||e)}}
 if(spec)(ctx.calEntries??=[]).push({...spec,status,comparison:summary.comparison??null,technical:summary.technical??null});
 return {stage:name,status,summary,calls,elapsed_ms:Math.round(performance.now()-start)}
}
