// Research signals only: no production thresholds or dataset mutation.
export const STAGES=['technical_quality','text_detection','subject_recognition','visual_clarity','composition','obstruction','subject_isolation','attribute_recognition','scene_comprehension','caption_agreement','transformation_consistency','recognition_stability'];
export const SUBJECTS=['person','animal','vehicle','object','landscape','other'];
const probability=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1?v:null;
export function answer(raw,key){
 const f=raw?.form?.[key];if(!f||typeof f!=='object')throw Error('Missing form field: '+key);
 const probabilities=Object.fromEntries(Object.entries(f.probabilities||{}).map(([k,v])=>[k,probability(v)]));
 const value=f.value??null,abstained=value===null||value==='-'||value==='';
 const real=Object.entries(probabilities).filter(([k,v])=>k!=='-'&&v!==null).sort((a,b)=>b[1]-a[1]);
 return {value,abstained,selected_probability:abstained?null:probabilities[String(value)]??probability(f.probability),abstain_probability:probabilities['-']??null,best_non_abstain:real[0]??null,margin:real.length>1?real[0][1]-real[1][1]:null,probabilities}
}
export function compare(base,v){
 const a=base.probabilities[String(base.value)],b=v.probabilities[String(base.value)];
 return {same_label:base.abstained||v.abstained?null:base.value===v.value,original_label_probability:b??null,original_label_probability_delta:Number.isFinite(a)&&Number.isFinite(b)?b-a:null}
}
export function bbox(o){const b=o?.bbox;return Array.isArray(b)&&b.length===4&&b.every(x=>Number.isFinite(x)&&x>=0&&x<=1000)&&b[2]>b[0]&&b[3]>b[1]?b:null}
export function area(b){return b?(b[2]-b[0])*(b[3]-b[1])/1e6:null}
export function mainObject(objects){return [...objects].filter(o=>bbox(o)).sort((a,b)=>(area(bbox(b))*(probability(b.score)??0))-(area(bbox(a))*(probability(a.score)??0)))[0]??null}
function arr(raw,k){if(!Array.isArray(raw[k]))throw Error('Missing array: '+k);return raw[k]}
export function rings(mask){
 if(!Array.isArray(mask))return [];
 if(mask.length>=6&&mask.length%2===0&&mask.every(x=>Number.isFinite(x)&&x>=0&&x<=1000))return [mask];
 if(mask.length>=3&&mask.every(p=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isFinite(x)&&x>=0&&x<=1000)))return [mask.flat()];
 return mask.flatMap(rings)
}
export function maskMetrics(o){const ps=rings(o?.mask);if(!ps.length)return {coverage:null,polygon_count:null,bbox_fill:null};const size=128;let count=0;
 // Even-odd fill on normalized grid; count rings, not connected components.
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const px=(x+.5)*1000/size,py=(y+.5)*1000/size;let inside=false;for(const p of ps){for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){const ax=p[i],ay=p[i+1],bx=p[j],by=p[j+1];if((ay>py)!==(by>py)&&px<(bx-ax)*(py-ay)/(by-ay)+ax)inside=!inside}}if(inside)count++}
 const coverage=count/(size*size),a=area(bbox(o));return {coverage,polygon_count:ps.length,bbox_fill:a?coverage/a:null}
}
const STOP=new Set('a an the and or with in on at of to is are as for from by this that it'.split(' '));
const tokens=s=>new Set((String(s).toLowerCase().match(/[\p{L}\p{N}_-]+/gu)||[]).filter(w=>!STOP.has(w)));
function values(v){return typeof v==='string'?v:Array.isArray(v)?v.map(values).join(' '):v&&typeof v==='object'?Object.entries(v).filter(([k])=>!['bbox','mask','score','id'].includes(k)).map(([,x])=>values(x)).join(' '):''}
export function captionMetrics(caption,scene){const a=tokens(caption),b=tokens(values(scene));if(!a.size)return {status:'unavailable',reason:'No meaningful caption tokens'};const matched=[...a].filter(x=>b.has(x)).sort();return {lexical_coverage:matched.length/a.size,matched_tokens:matched,unmatched_tokens:[...a].filter(x=>!b.has(x)).sort(),note:'Lexical overlap, not semantic entailment; trigger words and synonyms can lower coverage.'}}
export function chooseImages(rows,seed=42,limit=10){if(!Number.isInteger(limit)||limit<1||limit>1000)throw Error('Invalid sample size');let state=seed>>>0;const a=[...rows].filter(r=>!r.error).sort((x,y)=>x.path<y.path?-1:x.path>y.path?1:0);if(a.length<=limit)return a;for(let i=a.length-1;i>0;i--){state=(Math.imul(state,1664525)+1013904223)>>>0;const j=Math.floor(state/4294967296*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a.slice(0,limit)}
export async function runStage(name,ctx,api,signal){
 const calls=[],started=performance.now();
 async function call(image,options,variant='original'){
  signal.throwIfAborted();const t=performance.now(),c={variant,options,width:image.width,height:image.height};calls.push(c);
  try{const out=await api.describe(image,options);if(!out.raw||typeof out.raw!=='object'||out.raw.error)throw Error('Invalid Mirage output');c.raw=out.raw;c.engine_ms=out.engine_ms;return out.raw}catch(e){c.error=String(e?.message||e);throw e}finally{c.elapsed_ms=Math.round(performance.now()-t)}
 }
 const describe=(sections,extra={})=>call(ctx.base,{sections,conf:.1,text_conf:.1,max_objects:30,max_text_lines:40,max_tokens:1024,...extra});
 const classify=async(key,choices,image=ctx.base,variant='original')=>answer(await call(image,{form:{[key]:{enum:choices}},conf:.1,text_conf:.1},variant),key);
 let summary,status='measured';
 try{signal.throwIfAborted();
 switch(name){
 case 'technical_quality':summary=await api.technical(ctx);break;
 case 'text_detection':{const raw=await describe(['text']);const text=arr(raw,'text');summary={regions:text,count:text.length,note:'Latin-script OCR; detected text is not necessarily a watermark.'};break}
 case 'subject_recognition':{const raw=await describe(['objects'],{fields:['bbox','score']});const objects=arr(raw,'objects');ctx.main=mainObject(objects);ctx.subject=await classify('main_subject',SUBJECTS);summary={classification:ctx.subject,objects,main_object:ctx.main,detector_scores:objects.map(o=>probability(o.score))};break}
 case 'visual_clarity':summary={clarity:await classify('main_subject_visibility',['clear','partly clear','unclear'])};break;
 case 'composition':{const b=bbox(ctx.main);summary={framing:await classify('subject_framing',['close up','medium shot','wide shot','cropped','unclear']),box_coverage:area(b),center:b?[(b[0]+b[2])/2000,(b[1]+b[3])/2000]:null,touches_border:b?b[0]<=5||b[1]<=5||b[2]>=995||b[3]>=995:null};break}
 case 'obstruction':summary={occlusion:await classify('main_subject_occlusion',['unobstructed','partly obstructed','mostly obstructed','unclear'])};break;
 case 'subject_isolation':{const raw=await describe(['objects'],{fields:['bbox','score','mask'],mask_format:'polygons'});const objects=arr(raw,'objects');let obj=mainObject(objects);if(bbox(ctx.main)){const b=bbox(ctx.main),same=objects.filter(o=>o.name===ctx.main.name&&bbox(o));if(same.length)obj=same.sort((a,c)=>bbox(a).reduce((s,x,i)=>s+Math.abs(x-b[i]),0)-bbox(c).reduce((s,x,i)=>s+Math.abs(x-b[i]),0))[0]}summary={object:obj,...maskMetrics(obj)};if(summary.coverage===null)status='unavailable';break}
 case 'attribute_recognition':{const raw=await describe(['objects','regions']);summary={objects:arr(raw,'objects').map(o=>({name:o.name,description:o.description,position:o.position})),regions:raw.regions??null};break}
 case 'scene_comprehension':ctx.scene=await describe(['scene','objects','regions','relations','events']);summary=ctx.scene;break;
 case 'caption_agreement':if(!ctx.caption){status='unavailable';summary={reason:'No caption or caption access disabled'}}else{const scene=ctx.scene??await describe(['scene','objects','regions','relations','events']);summary=captionMetrics(ctx.caption,scene);if(summary.status)status=summary.status}break;
 case 'transformation_consistency':
 case 'recognition_stability':{
  const base=ctx.subject??await classify('main_subject',SUBJECTS);const variants={};
  if(name==='transformation_consistency'){
   for(const tag of ['flip','resize_384','resize_192','jpeg_60','jpeg_25','blur_1.5','blur_4','subject_crop']){
    signal.throwIfAborted();
    try{const v=await api.variant(ctx,tag);if(!v){variants[tag]={status:'unavailable',reason:'No usable subject box'};continue}const a=await classify('main_subject',SUBJECTS,v,tag);variants[tag]={status:'measured',answer:a,...compare(base,a),size:[v.width,v.height]}}catch(e){signal.throwIfAborted();variants[tag]={status:'error',error:String(e?.message||e)}}
   }
  }else for(const [tag,key,choices] of [['primary_subject','primary_subject',SUBJECTS],['dominant_subject','dominant_subject',SUBJECTS],['reversed_choices','main_subject',[...SUBJECTS].reverse()]]){signal.throwIfAborted();try{const a=await classify(key,choices,ctx.base,tag);variants[tag]={status:'measured',answer:a,...compare(base,a)}}catch(e){signal.throwIfAborted();variants[tag]={status:'error',error:String(e?.message||e)}}}
  const comparable=Object.values(variants).filter(v=>typeof v.same_label==='boolean');summary={baseline:base,variants,comparable_count:comparable.length,agreement:comparable.length?comparable.filter(v=>v.same_label).length/comparable.length:null};if(Object.values(variants).some(v=>v.status!=='measured'))status='partial';break
 }
 default:throw Error('Unknown stage');
 }
 }catch(e){status=signal.aborted?'stopped':'error';summary={error:String(e?.message||e)}}
 return {stage:name,status,summary,calls,elapsed_ms:Math.round(performance.now()-started)}
}
