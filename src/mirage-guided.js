import {answer} from './mirage-gauntlet.js';
import {LIGHT,metrics} from './mirage-calibration.js';
export const GUIDED_STAGES=['technical_quality','caption_plan','blind','subject_guided','attribute_guided','combined_guided','presence_control','degraded_combined','guided_summary'];
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().trim().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
const COLORS=['black','white','brown','gray','red','orange','yellow','green','blue','purple','pink','cream','tan','gold','silver'];
const SUBJECTS=['wolf','fox','dog','cat','tiger','lion','bear','rabbit','horse','deer','mouse','rat','bird','dragon','reptile','shark','human','hyena','raccoon','otter','bat','goat','cow','sheep','leopard','cheetah','panther','squirrel','coyote','jackal','ferret','skunk','red panda','panda','kangaroo','snake','lizard','crocodile','fish','insect','robot'];
const BROAD=['canine','feline','equine','reptile','bird','human','mammal','fish','insect','fantasy creature'];
const aliases={'canid':'canine','felid':'feline','canine':'canine','feline':'feline','equid':'equine','gray':'gray','grey':'gray','blonde':'blond','blond':'blond','anthropomorphic':'anthro','anthro':'anthro','feral':'feral','scalie':'scalie','lying down':'lying','laying':'lying','indoors':'indoor','outdoors':'outdoor','solo':'one subject','duo':'two subjects','trio':'three subjects'};
const canon=t=>aliases[t]??t;
const GROUPS=[
 ['subject_form',['anthro','feral','human','scalie'],['anthro','feral','human','scalie']],
 ['subject_count',['one subject','two subjects','three subjects','group'],['one subject','two subjects','three subjects','group']],
 ['eye_color',COLORS,COLORS],
 ['fur_color',COLORS,COLORS],
 ['hair_color',[...COLORS,'blond'],[...COLORS,'blond']],
 ['skin_color',COLORS,COLORS],
 ['scale_color',COLORS,COLORS],
 ['pose',['standing','sitting','lying','kneeling','crouching','walking','running','jumping'],['standing','sitting','lying','kneeling','crouching','walking','running','jumping']],
 ['expression',['smiling','frowning','crying','laughing','angry','surprised'],['smiling','frowning','crying','laughing','angry','surprised']],
 ['setting',['indoor','outdoor','forest','beach','bedroom','kitchen','city','desert','mountain','ocean','garden','snow'],['indoor','outdoor','forest','beach','bedroom','kitchen','city','desert','mountain','ocean','garden','snow']],
 ['clothing',['shirt','jacket','dress','coat','hoodie','sweater','pants','shorts','skirt','hat','collar','gloves','boots','scarf','uniform','armor','tie','shoes','socks'],['shirt','jacket','dress','coat','hoodie','sweater','pants','shorts','skirt','hat','collar','gloves','boots','scarf','uniform','armor','tie','shoes','socks']]
];
const FAMILY={wolf:'canine',fox:'canine',dog:'canine',coyote:'canine',jackal:'canine',cat:'feline',tiger:'feline',lion:'feline',leopard:'feline',cheetah:'feline',panther:'feline',horse:'equine',snake:'reptile',lizard:'reptile',crocodile:'reptile'};
const rng=seed=>{let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}};
function shuffled(a,seed){a=[...a];const r=rng(seed);for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function unique(a){return [...new Set(a)]}
function field(key,expected,domain,seed,source){
 // Always put all expected labels in the response space; alternative labels are not assumed false.
 const rest=shuffled(domain.filter(t=>!expected.includes(t)),seed).slice(0,Math.max(2,5-expected.length));
 return {key,expected,choices:shuffled(unique([...expected,...rest]),seed^0x91e10da5),source};
}
export function captionPlan(caption,trigger='',seed=42){
 const all=unique(String(caption||'').split(',').map(norm).filter(Boolean)),tags=all.filter(t=>t!==norm(trigger)),tset=new Set(tags.map(canon)),used=new Set(),subjects=[],attributes=[];
 const specific=SUBJECTS.filter(s=>tset.has(s)),broad=BROAD.filter(s=>tset.has(s)&&!specific.some(x=>FAMILY[x]===s));
 const expected=unique(specific.length?specific:broad).slice(0,4);
 if(expected.length){const domain=expected.some(s=>SUBJECTS.includes(s))?SUBJECTS:BROAD;subjects.push(field('main_subject',expected,domain,seed,expected));for(const t of tags)if(expected.includes(canon(t))||expected.some(s=>FAMILY[s]===canon(t)))used.add(t)}
 for(const [key,values,domain] of GROUPS){
  let matches=[];
  if(key.endsWith('_color')){const part=key.replace('_color','');const noun=part==='eye'?'eyes':part==='scale'?'scales':part;matches=tags.flatMap(t=>{const m=t.match(new RegExp('^([a-z]+) '+noun+'$'));const val=m?canon(m[1]):null;return val&&values.includes(val)?[{tag:t,val}]:[]})}
  else matches=tags.flatMap(t=>values.includes(canon(t))?[{tag:t,val:canon(t)}]:[]);
  if(!matches.length)continue;
  const ex=unique(matches.map(m=>m.val)).slice(0,4);const f=field(key,ex,domain,(seed+Math.imul(subjects.length+attributes.length+1,2654435761))>>>0,matches.filter(m=>ex.includes(m.val)).map(m=>m.tag));
  if(key==='subject_form'||key==='subject_count'){subjects.push(f)}else if(attributes.length<7)attributes.push(f);else continue;
  for(const t of f.source)used.add(t)
 }
 return {subject_fields:subjects,attribute_fields:attributes,tag_count:all.length,excluded_trigger:trigger&&all.includes(norm(trigger))?norm(trigger):null,untested_count:tags.filter(t=>!used.has(t)).length,note:'Whitelist of visual tags only. No assumption that a caption is exhaustive; multiple expected labels are acceptable. Unsupported tags remain untested.'}
}
export function formFor(fields){return Object.fromEntries(fields.map(f=>[f.key,{enum:f.choices}]))}
export function evaluateForm(raw,fields){
 const results=fields.map(f=>{try{const a=answer(raw,f.key),p=f.expected.map(t=>a.probabilities[t]).filter(Number.isFinite);const validChoice=a.abstained||f.choices.includes(a.value);return {...f,answer:a,status:!validChoice?'invalid_choice':a.abstained?'abstained':f.expected.includes(a.value)?'expected_selected':'alternative_selected',expected_probability_mass:p.length===f.expected.length?p.reduce((x,y)=>x+y,0):null}}catch(e){return {...f,status:'unavailable',error:String(e?.message||e),expected_probability_mass:null}}});
 const n=status=>results.filter(x=>x.status===status).length,measured=results.length-n('unavailable')-n('invalid_choice');
 return {fields:results,requested:fields.length,measured,expected_selected:n('expected_selected'),alternative_selected:n('alternative_selected'),abstained:n('abstained'),unavailable:n('unavailable')+n('invalid_choice'),expected_fraction:measured?n('expected_selected')/measured:null,note:'Agreement with expected caption labels, not verified correctness or quality.'}
}
export function controlPlan(plan,seed){
 const subject=plan.subject_fields.find(f=>f.key==='main_subject'&&f.expected.length===1);
 if(!subject)return null;
 const alternatives=subject.choices.filter(t=>!subject.expected.includes(t)&&FAMILY[t]!==subject.expected[0]&&FAMILY[subject.expected[0]]!==t);
 if(!alternatives.length)return null;
 const expected=subject.expected[0],alternative=shuffled(alternatives,seed)[0],choices=seed%2?['present','absent']:['absent','present'];
 const fields=shuffled([{key:'visible_'+expected.replaceAll(' ','_'),expected:['present'],choices,source:subject.source,role:'caption_expected',concept:expected},{key:'visible_'+alternative.replaceAll(' ','_'),expected:['absent'],choices:[...choices].reverse(),source:[],role:'counterfactual',concept:alternative}],seed^0x77492);
 return {fields,expected,alternative,note:'Counterfactual absence is hypothesized, not human-confirmed. Do not count it as a known negative.'}
}
function paired(a,b){if(!a||!b)return null;return a.fields.map(x=>{const y=b.fields.find(z=>z.key===x.key);return {key:x.key,before:x.status,after:y?.status??'unavailable',expected_probability_delta:Number.isFinite(x.expected_probability_mass)&&Number.isFinite(y?.expected_probability_mass)?y.expected_probability_mass-x.expected_probability_mass:null}})}
export async function runGuidedStage(stage,ctx,api,signal,config={}){
 const started=performance.now(),calls=[];let status='measured',summary;
 const call=async(image,options,variant)=>{signal.throwIfAborted();const t=performance.now(),c={variant,options,width:image.width,height:image.height};calls.push(c);try{const out=await api.describe(image,options);if(!out.raw||typeof out.raw!=='object'||Array.isArray(out.raw)||out.raw.error)throw Error('Invalid Mirage response');c.raw=out.raw;c.engine_ms=out.engine_ms;c.schedule_ms=out.schedule_ms??null;c.visibility=out.visibility??null;return out.raw}catch(e){c.error=String(e?.message||e);throw e}finally{c.elapsed_ms=Math.round(performance.now()-t)}};
 const form=async(fields,image=ctx.base,tag=stage)=>evaluateForm(await call(image,{form:formFor(fields),conf:.1,text_conf:.1,max_tokens:1024},tag),fields);
 const seed=((config.seed??42)^(parseInt(ctx.row?.imageHash?.slice(0,8)||'0',16)||0))>>>0;
 try{signal.throwIfAborted();
 if(stage==='technical_quality')summary=await api.technical(ctx);
 else if(stage==='caption_plan'){ctx.guidedPlan=captionPlan(ctx.caption,config.trigger,seed);summary=ctx.guidedPlan;if(!ctx.caption)status='unavailable'}
 else if(stage==='blind'){const raw=await call(ctx.base,LIGHT,'original');if(!Array.isArray(raw.objects))throw Error('Missing objects');summary=metrics(raw,ctx.caption,config.trigger);const expected=ctx.guidedPlan?.subject_fields.find(x=>x.key==='main_subject')?.expected??[];summary.caption_subject_exact_match=expected.length?raw.objects.some(o=>expected.includes(canon(norm(o.name)))):null;ctx.guidedBlind=summary}
 else if(stage==='guided_summary'){summary={subject_vs_combined:paired(ctx.guidedSubject,ctx.guidedCombined),attributes_vs_combined:paired(ctx.guidedAttributes,ctx.guidedCombined),combined_vs_degraded:paired(ctx.guidedCombined,ctx.guidedDegraded),blind_caption_subject_exact_match:ctx.guidedBlind?.caption_subject_exact_match??null,combined:ctx.guidedCombined?{requested:ctx.guidedCombined.requested,measured:ctx.guidedCombined.measured,expected_selected:ctx.guidedCombined.expected_selected,abstained:ctx.guidedCombined.abstained}:null,note:'Caption agreement is not a calibrated training suitability score.'};if(!ctx.guidedCombined)status='unavailable'}
 else{
 const p=ctx.guidedPlan,subjects=p?.subject_fields??[],attributes=p?.attribute_fields??[],all=[...subjects,...attributes];
 if(stage==='subject_guided'||stage==='attribute_guided'||stage==='combined_guided'){
  const fields=stage==='subject_guided'?subjects:stage==='attribute_guided'?attributes:all;
  if(!fields.length){status='unavailable';summary={reason:'No supported caption concepts'}}else{summary=await form(fields);if(summary.unavailable)status='partial';if(stage==='subject_guided')ctx.guidedSubject=summary;else if(stage==='attribute_guided')ctx.guidedAttributes=summary;else ctx.guidedCombined=summary}
 }else if(stage==='presence_control'||stage==='degraded_combined'){
  if(!config.control){status='skipped';summary={reason:'Not in seeded control subset'}}
  else if(stage==='presence_control'){const c=p?controlPlan(p,seed):null;if(!c){status='unavailable';summary={reason:'No single supported main subject for control'}}else{summary={...c,...await form(c.fields)};if(summary.unavailable)status='partial'}}
  else if(!all.length){status='unavailable';summary={reason:'No supported caption concepts'}}
  else{const v=await api.degrade(ctx,{id:'guided_blur_strong',operation:'blur',value:4},null,seed);summary={...await form(all,v.image,'strong_blur'),technical:v.technical,actual_parameters:v.parameters};ctx.guidedDegraded=summary;if(summary.unavailable)status='partial'}
 }else throw Error('Unknown guided stage')
 }
 }catch(e){status=signal.aborted?'stopped':'error';summary={error:String(e?.message||e)}}
 return {stage,status,summary,calls,elapsed_ms:Math.round(performance.now()-started)}
}
