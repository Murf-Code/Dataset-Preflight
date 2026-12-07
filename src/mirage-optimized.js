import {bbox,area,mainObject,maskMetrics,captionMetrics,answer} from './mirage-gauntlet.js';
export const OPT_STAGES=['technical_quality','unified_analysis','derived_measurements','additional_analysis'];
export const MODES=['general','photography','characters','objects','art_style','abstract'];
export const DESCRIPTION_OPTIONS={sections:['scene','objects','regions','relations','events','text'],mask_format:'polygons',conf:.1,text_conf:.1,max_objects:30,max_text_lines:40,max_tokens:1024};
const CHOICES={
 general:['person','animal','character','object','landscape','abstract art','other'],
 photography:['person','animal','object','landscape','architecture','other'],
 characters:['human character','animal character','fantasy creature','cartoon character','other'],
 objects:['single object','multiple objects','environment','other'],
 art_style:['illustration','painting','drawing','photograph','digital art','abstract art','other'],
 abstract:['abstract pattern','figurative art','mixed abstract and figurative art','other']
};
const probability=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1?v:null;
const nonempty=v=>Array.isArray(v)?v.length>0:typeof v==='string'?!!v.trim():v&&typeof v==='object'?Object.values(v).some(nonempty):false;
const normalize=s=>String(s).normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
function captionEvidence(caption,raw,trigger){
 const terms=String(caption||'').split(',').map(normalize).filter(Boolean);
 const filtered=terms.filter(t=>!trigger||t!==normalize(trigger));
 const observed={scene:raw.scene,objects:raw.objects,regions:raw.regions,relations:raw.relations,events:raw.events};
 if(!Object.values(observed).some(nonempty))return {status:'unavailable',reason:'Mirage produced no descriptive evidence',lexical_coverage:null};
 if(!filtered.length)return {status:'unavailable',reason:'No meaningful caption after trigger exclusion',lexical_coverage:null};
 // Keep the old exact-token proxy for comparison; separate trigger-excluded result.
 return {...captionMetrics(filtered.join(', '),observed),unfiltered:captionMetrics(caption,observed),excluded_trigger:trigger||null,note:'Lexical evidence only; no synonym, entailment or quality claim.'}
}
export function derive(raw,ctx,mode='general',trigger=''){
 const objects=Array.isArray(raw.objects)?raw.objects:null,text=Array.isArray(raw.text)?raw.text:null;
 const main=objects?mainObject(objects):null,b=bbox(main);
 const scores=(objects||[]).map(o=>probability(o.score)).filter(x=>x!==null);
 const textScores=(text||[]).map(o=>probability(o.score)).filter(x=>x!==null);
 const max=scores.length?Math.max(...scores):null;
 const counts=objects?{total:objects.length,at_least_0_3:scores.filter(s=>s>=.3).length,at_least_0_5:scores.filter(s=>s>=.5).length,at_least_0_7:scores.filter(s=>s>=.7).length}:null;
 const missing=['scene','objects','regions','relations','events','text'].filter(k=>!Object.hasOwn(raw,k));
 const evidence=[];
 if(!objects||!objects.length)evidence.push('no_detected_objects');
 else if(max===null||max<.5)evidence.push('weak_detection');
 if(!nonempty(raw.scene)&&!nonempty(raw.regions)&&!objects?.length)evidence.push('no_descriptive_evidence');
 if(missing.length)evidence.push('missing_response_sections');
 return {mode,missing_sections:missing,subject_recognition:{main_object:main?{id:main.id,name:main.name,score:main.score,bbox:b}:null,maximum_detector_score:max,counts,detector_scores:scores,note:'Detector scores are not image quality or identity scores.'},
 composition:{box_coverage:area(b),center:b?[(b[0]+b[2])/2000,(b[1]+b[3])/2000]:null,touches_border:b?b[0]<=5||b[1]<=5||b[2]>=995||b[3]>=995:null,note:'Geometry only; intentional crop is not a defect.'},
 subject_isolation:{...maskMetrics(main),note:'Even-odd polygon coverage; not verified segmentation accuracy.'},
 visual_clarity:{status:'proxy_only',technical_sharpness:ctx.technical?.laplacian_variance??null,detector_score:max},
 obstruction:{status:'unavailable',reason:'No validated occlusion measure; box/mask fill does not establish obstruction.'},
 attributes:{objects:objects?.map(o=>({name:o.name,description:o.description??null,position:o.position??null}))??null,regions:raw.regions??null},
 scene_comprehension:{scene:raw.scene??null,relations:raw.relations??null,events:raw.events??null},
 text_detection:{count:text?.length??null,maximum_score:textScores.length?Math.max(...textScores):null,at_least_0_5:text?textScores.filter(s=>s>=.5).length:null,regions:text,note:'OCR confidence alone cannot establish watermark.'},
 caption_agreement:ctx.caption?captionEvidence(ctx.caption,raw,trigger):{status:'unavailable',reason:'No caption or caption access disabled'},
 uncertainty:evidence,interpretation:mode==='abstract'||mode==='art_style'?'Object absence can be entirely normal for this dataset.':'Weak detection is a research signal, not a rejection decision.'}
}
export async function runOptimizedStage(name,ctx,api,signal,config={}){
 const start=performance.now(),calls=[];let status='measured',summary;
 const call=async(options)=>{
  signal.throwIfAborted();const t=performance.now(),c={variant:'original',options,width:ctx.base.width,height:ctx.base.height};calls.push(c);
  try{const out=await api.describe(ctx.base,options);if(!out.raw||typeof out.raw!=='object'||Array.isArray(out.raw)||out.raw.error)throw Error('Invalid Mirage output');c.raw=out.raw;c.engine_ms=out.engine_ms;c.schedule_ms=out.schedule_ms??null;c.visibility=out.visibility??null;return out.raw}
  catch(e){c.error=String(e?.message||e);throw e}finally{c.elapsed_ms=Math.round(performance.now()-t)}
 };
 try{
  signal.throwIfAborted();
  if(name==='technical_quality'){ctx.technical=await api.technical(ctx);summary=ctx.technical}
  else if(name==='unified_analysis'){
   ctx.unified=await call(DESCRIPTION_OPTIONS);
   const missing=DESCRIPTION_OPTIONS.sections.filter(k=>!Object.hasOwn(ctx.unified,k));
   summary={sections_present:DESCRIPTION_OPTIONS.sections.filter(k=>Object.hasOwn(ctx.unified,k)),missing_sections:missing,object_count:Array.isArray(ctx.unified.objects)?ctx.unified.objects.length:null,text_count:Array.isArray(ctx.unified.text)?ctx.unified.text.length:null};
   if(missing.length)status='partial';
  }else if(name==='derived_measurements'){
   if(!ctx.unified){status='unavailable';summary={reason:'Unified analysis unavailable'}}
   else{ctx.derived=derive(ctx.unified,ctx,config.mode,config.trigger);summary=ctx.derived;if(summary.missing_sections.length)status='partial'}
  }else if(name==='additional_analysis'){
   if(!config.extra){status='skipped';summary={reason:'Optional classification disabled'}}
   else if(!ctx.derived){status='skipped';summary={reason:'No unified evidence to evaluate'}}
   else if(!ctx.derived.uncertainty.length){status='skipped';summary={reason:'No experimental uncertainty flags'}}
   else{const mode=config.mode||'general',options={form:{image_category:{enum:CHOICES[mode]||CHOICES.general}},conf:.1,text_conf:.1};summary={reason:ctx.derived.uncertainty,classification:answer(await call(options),'image_category'),note:'Optional dataset-specific research classification; not a decision.'}}
  }else throw Error('Unknown optimized stage');
 }catch(e){status=signal.aborted?'stopped':'error';summary={error:String(e?.message||e)}}
 return {stage:name,status,summary,calls,elapsed_ms:Math.round(performance.now()-start)}
}
export function timingSummary(records,wallMs){const calls=records.flatMap(r=>r.calls||[]),sum=(a,k)=>a.reduce((n,r)=>n+(Number.isFinite(r[k])?r[k]:0),0),stage=sum(records,'elapsed_ms'),call=sum(calls,'elapsed_ms'),engine=sum(calls,'engine_ms');return {wall_ms:wallMs,stage_ms:stage,call_ms:call,engine_ms:engine,call_overhead_ms:call-engine,outside_stage_ms:wallMs-stage,call_count:calls.length}}
