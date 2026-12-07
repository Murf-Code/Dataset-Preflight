import {captionPlan,formFor,evaluateForm} from './mirage-guided.js';
import {LIGHT,metrics} from './mirage-calibration.js';
import {bbox,area} from './mirage-gauntlet.js';
export const HYBRID_STAGES=['caption_plan','technical_quality','blind','corrected_guided','keyword_description','referenced_combined','regional_evidence','region_guided','keyword_control','blank_control','mismatch_control','degraded_technical','hybrid_summary'];
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().trim().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
const uniq=a=>[...new Set(a)];
const families={wolf:'canine',dog:'canine',fox:'canine',coyote:'canine',jackal:'canine',cat:'feline',tiger:'feline',lion:'feline',leopard:'feline',panther:'feline',cheetah:'feline',horse:'equine',rabbit:'lagomorph',hare:'lagomorph',rat:'rodent',mouse:'rodent',snake:'reptile',lizard:'reptile',crocodile:'reptile',opossum:'marsupial',kangaroo:'marsupial','red panda':'ailurid'};
const synonyms={'canid':'canine','felid':'feline','equid':'equine','domestic dog':'dog','domestic cat':'cat','red fox':'fox','true fox':'fox','arctic fox':'fox','grey wolf':'wolf','gray wolf':'wolf','canis latrans':'coyote','latrans':'coyote','welsh corgi':'dog','corgi':'dog','husky':'dog','nordic sled dog':'dog','spitz':'dog','american opossum':'opossum','virginia opossum':'opossum','anthropomorphic':'anthropomorphic animal','anthro':'anthropomorphic animal','semi anthro':'anthropomorphic animal','feral':'quadrupedal animal','quadruped':'quadrupedal animal','smile':'smiling','sleeping':'lying','laying down':'lying','eyes closed':'closed eyes','grey':'gray'};
const subjectNames=Object.keys(families).concat(['bear','deer','bird','dragon','fish','shark','human','robot','otter','raccoon','hyena','bat','goat','cow','sheep','ferret','skunk','squirrel','panda','insect','seal','dolphin','unicorn','griffin','creature','animal','character']);
const broad=uniq(Object.values(families).concat(['mammal']));
const forms=['anthropomorphic animal','quadrupedal animal','human'];
const colors=['black','white','brown','gray','red','orange','yellow','green','blue','purple','pink','cream','tan','gold','silver','blond'];
const visual=/^(?:[a-z]+ (?:eyes|fur|hair|skin|scales|background|shirt|jacket|dress|coat|hat|tail)|tail|ears|wings|horns|paws|claws|whiskers|fangs|mane|stripes|spots|markings|portrait|full body|close up|simple background|forest|bedroom|indoor|outdoor|standing|sitting|lying|smiling|shirt|jacket|dress|coat|hat|collar|gloves|boots|scarf|armor|closed eyes)$/;
export function splitCaption(caption){return uniq(String(caption||'').replace(/<\s*comma\s*>|&lt;\s*comma\s*&gt;/gi,',').split(/[,\r\n]+/).map(norm).filter(Boolean))}
function canonical(s){s=norm(s).replace(/^(?:cartoon|illustrated|animated|stylized|anthropomorphic) /,'');return synonyms[s]??s}
function matchKind(expected,name){const a=canonical(expected),b=canonical(name);if(a===b)return 'exact_or_synonym';if(families[a]===b||families[b]===a||((b==='animal'||b==='mammal')&&(subjectNames.includes(a)||broad.includes(a))))return 'parent_or_child';return null}
const compatible=(a,b)=>matchKind(a,b)!==null;
function rotate(a,n){return a.length?[...a.slice(n%a.length),...a.slice(0,n%a.length)]:[]}
export function hybridPlan(caption,trigger='',seed=42){
 const tags=splitCaption(caption).filter(t=>t!==norm(trigger)),canon=uniq(tags.map(t=>synonyms[t]??t));
 const specific=canon.filter(t=>subjectNames.includes(t)&&!['animal','character','creature'].includes(t));
 const subjects=uniq([...specific,...canon.filter(t=>broad.includes(t)&&!specific.some(s=>families[s]===t||t==='mammal'))]).slice(0,3);
 const normalized=uniq([...canon.map(t=>t==='anthropomorphic animal'?'anthro':t==='quadrupedal animal'?'feral':t),...subjects]).join(', ');
 const p=captionPlan(normalized,'',seed),fields=[];
 for(const [i,s] of subjects.entries()){
  // Independent presence checks: multiple subjects are not mutually exclusive.
  fields.push({key:'visible_'+s.replaceAll(' ','_'),expected:['present'],choices:rotate(['present','absent'],(seed+i)>>>0),source:[s],concept:s,kind:'subject'});
 }
 for(const f of p.attribute_fields.filter(f=>['eye_color','fur_color','hair_color','skin_color','scale_color','clothing','setting'].includes(f.key))){
  if(fields.length>=6)break;
  // Multi-valued colors must not be silently counted as all verified.
  if(f.expected.length!==1)continue;
  const domain=f.key.endsWith('_color')?colors:f.choices;
  const choices=uniq([f.expected[0],...domain.filter(c=>c!==f.expected[0]).slice(0,4)]);
  fields.push({...f,choices:rotate(choices,(seed+fields.length)>>>0),kind:'attribute'});
 }
 const keywords=uniq([...subjects,...canon.filter(t=>forms.includes(t)),...canon.filter(t=>visual.test(t))]).slice(0,10);
 const negativePool=subjectNames.filter(s=>!['human','animal','character','creature'].includes(s)&&!subjects.some(t=>compatible(t,s)||families[t]&&families[t]===families[s]));
 const counter=rotate(negativePool,seed).slice(0,Math.max(1,subjects.length));
 return {tag_count:tags.length,subjects,keywords,fields,counter_keywords:counter,source_tags_used:tags.filter(t=>keywords.includes(synonyms[t]??t)||fields.some(f=>f.source.includes(synonyms[t]??t))),note:'Analysis-only normalization. Unsupported concepts untested; alternative subjects are hypothesized negatives, not verified absences.'};
}
export function inventoryEvidence(raw,plan){
 if(!Array.isArray(raw?.objects))return null;
 const candidates=raw.objects.filter(o=>bbox(o)&&Number.isFinite(o.score)).map(o=>({id:o.id,name:o.name,bbox:bbox(o),score:o.score,description:o.description??null}));
 const matches=plan.subjects.map(concept=>({concept,regions:candidates.flatMap(o=>{const match=matchKind(concept,o.name);return match?[{...o,match}]:[]}).sort((a,b)=>(b.match==='exact_or_synonym')-(a.match==='exact_or_synonym')||b.score-a.score||area(b.bbox)-area(a.bbox))}));
 return {matches,confirmed_exact:matches.filter(x=>x.regions.some(r=>r.match==='exact_or_synonym')).length,partial_parent:matches.filter(x=>x.regions.length&&!x.regions.some(r=>r.match==='exact_or_synonym')).length,primary:matches.flatMap(x=>x.regions.map(r=>({...r,concept:x.concept}))).sort((a,b)=>(b.match==='exact_or_synonym')-(a.match==='exact_or_synonym')||b.score-a.score||area(b.bbox)-area(a.bbox))[0]??null,note:'Name and box evidence; neither identity nor localization is human-verified.'};
}
export function refForm(fields){const form=formFor(fields);for(const f of fields.filter(f=>f.kind==='subject')){const key=f.key+'_identity';form[key]={enum:[f.concept,'unrelated object']};form[f.key+'_box']={'x-source':'bbox','x-of':key}}return form}
function boxResult(raw,key){const f=raw?.form?.[key];const value=f?.value??f;const boxes=Array.isArray(value)&&value.length===4&&value.every(Number.isFinite)?[value]:Array.isArray(value)?value:[];return boxes.map(b=>bbox({bbox:b})).filter(Boolean)}
const exactBoxes=(raw,plan)=>plan.fields.filter(f=>f.kind==='subject').map(f=>({concept:f.concept,boxes:boxResult(raw,f.key+'_box'),raw_reference:raw?.form?.[f.key+'_box']??null,note:'Experimental reference; may not denote the requested concept.'}));
function compareFields(a,b){if(!a||!b)return null;return a.fields.map(x=>{const y=b.fields.find(f=>f.key===x.key);return {key:x.key,before:x.status,after:y?.status??'unavailable',delta:Number.isFinite(x.expected_probability_mass)&&Number.isFinite(y?.expected_probability_mass)?y.expected_probability_mass-x.expected_probability_mass:null}})}
function detSummary(raw,p){const evidence=inventoryEvidence(raw,p);return {inventory:evidence,metrics:Array.isArray(raw.objects)?metrics(raw):null,returned_sections:LIGHT.sections.filter(k=>Object.hasOwn(raw,k))}}
export async function runHybridStage(stage,ctx,api,signal,config={}){
 const t=performance.now(),calls=[];let status='measured',summary;
 const call=async(image,options,keywords=null,variant=stage)=>{signal.throwIfAborted();const s=performance.now(),c={variant,options,keywords,width:image.width,height:image.height};calls.push(c);try{const out=await api.describe(image,options,keywords);if(!out.raw||typeof out.raw!=='object'||Array.isArray(out.raw)||out.raw.error)throw Error('Invalid Mirage response');Object.assign(c,{raw:out.raw,engine_ms:out.engine_ms,schedule_ms:out.schedule_ms??null,visibility:out.visibility??null});return out.raw}catch(e){c.error=String(e?.message||e);throw e}finally{c.elapsed_ms=Math.round(performance.now()-s)}};
 const seed=((config.seed??42)^(parseInt(ctx.row?.imageHash?.slice(0,8)||'0',16)||0))>>>0;
 const p=()=>ctx.hybridPlan;
 const unavailable=reason=>{status='unavailable';return {reason}};
 const skip=reason=>{status='skipped';return {reason}};
 const evalForm=async(image,fields,variant=stage)=>evaluateForm(await call(image,{form:formFor(fields),conf:.1,max_tokens:1024},null,variant),fields);
 try{signal.throwIfAborted();
 switch(stage){
 case 'caption_plan':ctx.hybridPlan=hybridPlan(ctx.caption,config.trigger,seed);summary=p();if(!ctx.caption)status='unavailable';break;
 case 'technical_quality':ctx.hybridTechnical=await api.hybridTechnical(ctx);summary=ctx.hybridTechnical;break;
 case 'blind':{const raw=await call(ctx.base,LIGHT);ctx.hybridBlind=raw;summary=detSummary(raw,p());if(!summary.inventory)status='partial';break}
 case 'corrected_guided':if(!p()?.fields.length)summary=unavailable('No supported caption fields');else{ctx.hybridGuided=await evalForm(ctx.base,p().fields);summary=ctx.hybridGuided;if(summary.unavailable)status='partial'}break;
 case 'keyword_description':if(!p()?.keywords.length)summary=unavailable('No visual keywords');else{const raw=await call(ctx.base,LIGHT,p().keywords);ctx.hybridKeyword=raw;summary=detSummary(raw,p());summary.identical_to_blind=ctx.hybridBlind?JSON.stringify(raw)===JSON.stringify(ctx.hybridBlind):null;if(!summary.inventory)status='partial'}break;
 case 'referenced_combined':if(!p()?.fields.length)summary=unavailable('No supported caption fields');else{const raw=await call(ctx.base,{...LIGHT,form:refForm(p().fields)});ctx.hybridCombined=raw;ctx.hybridCombinedForm=evaluateForm(raw,p().fields);summary={...detSummary(raw,p()),form:ctx.hybridCombinedForm,references:exactBoxes(raw,p()),combined_supported:Array.isArray(raw.objects)&&!!raw.form};if(!summary.combined_supported||summary.form.unavailable)status='partial'}break;
 case 'regional_evidence':{
 const a=inventoryEvidence(ctx.hybridBlind,p()),b=inventoryEvidence(ctx.hybridKeyword,p()),c=inventoryEvidence(ctx.hybridCombined,p());
 // Use a caption match on the unconditioned inventory first; never substitute an arbitrary accessory.
 const primary=a?.primary??b?.primary??c?.primary??null;
 if(!primary){summary=unavailable('No caption-matched valid subject box');break}
 const raw=a?.primary?ctx.hybridBlind:b?.primary?ctx.hybridKeyword:ctx.hybridCombined;
 ctx.hybridRegion=await api.region(ctx,primary,raw);
 summary={subject:primary,source:a?.primary?'blind':b?.primary?'keyword':'combined',...ctx.hybridRegion.evidence};break}
 case 'region_guided':{
 const fields=p()?.fields.filter(f=>f.kind==='attribute'&&['fur_color','hair_color','skin_color','scale_color','clothing'].includes(f.key))??[];
 if(!ctx.hybridRegion||!fields.length)summary=unavailable('No matched subject crop or relevant regional fields');
 else{ctx.hybridRegionForm=await evalForm(ctx.hybridRegion.image,fields);summary={...ctx.hybridRegionForm,paired:compareFields(ctx.hybridGuided,ctx.hybridRegionForm)};if(summary.unavailable)status='partial'}break}
 case 'keyword_control':if(!config.control)summary=skip('Not in seeded control subset');else if(!p()?.counter_keywords.length||!p()?.subjects.length)summary=unavailable('No supported subject contrast');else{const raw=await call(ctx.base,LIGHT,p().counter_keywords);summary={...detSummary(raw,p()),counter_evidence:inventoryEvidence(raw,{subjects:p().counter_keywords}),identical_to_blind:ctx.hybridBlind?JSON.stringify(raw)===JSON.stringify(ctx.hybridBlind):null,note:'Alternative concepts not verified absent.'}}break;
 case 'blank_control':if(!config.blank)summary=skip('Not in blank control subset');else if(!p()?.keywords.length)summary=unavailable('No visual keywords');else{const raw=await call(api.blank(ctx.base),LIGHT,p().keywords);summary=detSummary(raw,p())}break;
 case 'mismatch_control':if(!config.blank)summary=skip('Not in mismatch subset');else if(!p()?.keywords.length||!config.other)summary=unavailable('No keywords or alternative image');else{const other=await api.other(config.other);const raw=await call(other.base,LIGHT,p().keywords,'mismatched_image');summary={...detSummary(raw,p()),other_sha256:config.other.imageHash,note:'Shuffled image may share true concepts; not a confirmed negative.'}}break;
 case 'degraded_technical':if(!config.control)summary=skip('Not in degradation subset');else{const v=await api.degrade(ctx,{operation:'blur',value:4},null,seed);summary={parameters:v.parameters,technical:v.technical,baseline:await api.rasterTechnical(ctx),note:'Matched raster metrics; no additional Mirage inference.'}}break;
 case 'hybrid_summary':summary={technical:ctx.hybridTechnical??null,blind:inventoryEvidence(ctx.hybridBlind,p()),keyword:inventoryEvidence(ctx.hybridKeyword,p()),combined:inventoryEvidence(ctx.hybridCombined,p()),guided_vs_combined:compareFields(ctx.hybridGuided,ctx.hybridCombinedForm),regional:ctx.hybridRegion?.evidence??null,note:'Independent predictors, not a suitability score or decision.'};break;
 default:throw Error('Unknown hybrid stage')
 }
 }catch(e){status=signal.aborted?'stopped':'error';summary={error:String(e?.message||e)}}
 return {stage,status,summary,calls,elapsed_ms:Math.round(performance.now()-t)}
}
