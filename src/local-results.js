// Local evidence is deliberately separate from paid grades, manual decisions and export selection.
const valid=n=>typeof n==='number'&&Number.isFinite(n);
const key=(path,image,caption)=>path+'\0'+image+'\0'+caption;
const fmt=(x,d=3)=>valid(x)?x.toFixed(d):'—';
const measured=r=>r&&['measured','partial'].includes(r.status);
const median=a=>{a=a.filter(valid).sort((x,y)=>x-y);return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:null};
export function localResults(report,rows){
 if(!report||!['preflight-mirage-browser-v6','preflight-mirage-browser-v7'].includes(report.schema)||!Array.isArray(report.records))return [];
 const access=report.caption_access===true,byKey=new Map();for(const r of report.records){if(!measured(r)||typeof r.image!=='string'||typeof r.sha256!=='string')continue;const k=key(r.image,r.sha256,r.caption_sha256);if(!byKey.has(k))byKey.set(k,new Map());byKey.get(k).set(r.stage,r.summary)}
 const result=[];for(const row of rows){const m=byKey.get(key(row.path,row.imageHash,access?row.captionHash:null));if(!m)continue;
  const tech=m.get('technical'),t=tech?.technical??{},clip=m.get('clip_semantic')??m.get('clip_full'),region=m.get('adaptive_regions')??m.get('clip_crop'),near=m.get('dataset_similarity'),mirage=m.get('mirage'),captioner=m.get('captioner'),nearest=Array.isArray(tech?.nearest_fingerprints)?tech.nearest_fingerprints.filter(n=>valid(n.distance)):[],flags=[];
  if(valid(t.megapixels)&&t.megapixels<.5)flags.push({type:'technical',text:'Low source resolution (<0.5 MP)'});
  if(valid(clip?.subject_margin)&&clip.subject_margin<=0)flags.push({type:'semantic',text:'Alternative subject scores at least as high'});
  if(valid(clip?.caption_margin)&&clip.caption_margin<=0)flags.push({type:'semantic',text:'Shuffled caption scores at least as high'});
  if(Array.isArray(clip?.groups)){const n=clip.groups.filter(g=>g.kind==='attribute'&&valid(g.margin)&&g.margin<=0).length;if(n)flags.push({type:'semantic',text:n+' attribute contrast'+(n===1?'':'s')+' worth checking'})}
  if(nearest.some(n=>n.distance<=4))flags.push({type:'duplicate',text:'Close perceptual fingerprint (distance ≤ 4)'});
  const item={row,t,clip,region,near,mirage,captioner,nearest,flags,hasEvidence:!!(valid(t.megapixels)||valid(clip?.subject_similarity??clip?.subject_cosine)||valid(clip?.caption_similarity??clip?.caption_cosine)||near?.neighbors?.length),source:tech?.source??null};result.push(item)
 }
 // Relative technical outliers only when enough comparable data exist. Never equate artistic texture with defects.
 const blocks=result.map(x=>x.t.multiregion_blockiness_median).filter(valid),mid=median(blocks),mad=median(blocks.map(x=>Math.abs(x-mid)));
 if(blocks.length>=10&&mad>0)for(const x of result)if(valid(x.t.multiregion_blockiness_median)&&x.t.multiregion_blockiness_median>mid+3*1.4826*mad&&x.t.multiregion_blockiness_median>0)x.flags.push({type:'technical',text:'High blockiness relative to analyzed sample'});
 return result
}
export function setupLocalResults({getRows,isBusy,inspect,save}){
 const $=id=>document.getElementById(id),panel=$('local-results'),summary=$('local-results-summary'),list=$('local-results-list'),filter=$('local-results-filter'),sort=$('local-results-sort'),pageLabel=$('local-results-page'),prev=$('local-results-prev'),next=$('local-results-next'),exportButton=$('local-results-export'),origin=$('local-results-source');let report=null,page=0,lastKey='';
 const el=(tag,content,cls)=>{const e=document.createElement(tag);if(content!=null)e.textContent=String(content);if(cls)e.className=cls;return e};
 function setReport(b){if(!b||!['preflight-mirage-browser-v6','preflight-mirage-browser-v7'].includes(b.schema))return;report=b;page=0;lastKey='';render()}
 function render(){
  if(!panel)return;const all=localResults(report,getRows()),busy=isBusy();panel.hidden=!all.length;exportButton.disabled=busy||!all.length;if(!all.length){list.replaceChildren();lastKey='';return}
  const assessed=all.filter(x=>x.hasEvidence),flagged=assessed.filter(x=>x.flags.length),semantic=assessed.filter(x=>valid(x.clip?.subject_margin)||valid(x.clip?.caption_margin)),technical=assessed.filter(x=>valid(x.t.megapixels));
  origin.textContent=(report.schema.endsWith('v7')?'Experiment 7 · optimized semantic screening':'Experiment 6 · imported multi-model evidence')+' · '+(report.complete?'completed report':'partial report')+' · local/free';
  summary.replaceChildren(...[['Analyzed',assessed.length+' / '+getRows().length],['Review suggested',flagged.length],['No heuristic flags',assessed.length-flagged.length],['Semantic evidence',semantic.length],['Technical evidence',technical.length]].map(([k,v])=>{const box=el('div',null,'local-result-stat');box.append(el('small',k),el('strong',v));return box}));
  let data=assessed.filter(x=>filter.value==='all'||filter.value==='flagged'&&x.flags.length||filter.value==='clear'&&!x.flags.length||x.flags.some(f=>f.type===filter.value));const rank=(x,k)=>valid(x.clip?.[k])?x.clip[k]:Infinity;
  if(sort.value==='subject')data.sort((a,b)=>rank(a,'subject_margin')-rank(b,'subject_margin'));else if(sort.value==='resolution')data.sort((a,b)=>(a.t.megapixels??Infinity)-(b.t.megapixels??Infinity));else if(sort.value==='similarity')data.sort((a,b)=>(b.near?.neighbors?.[0]?.cosine??-Infinity)-(a.near?.neighbors?.[0]?.cosine??-Infinity));else data.sort((a,b)=>b.flags.length-a.flags.length||a.row.path.localeCompare(b.row.path));
  const pages=Math.max(1,Math.ceil(data.length/24));page=Math.max(0,Math.min(page,pages-1));pageLabel.textContent=(data.length?page*24+1:0)+'–'+Math.min(data.length,(page+1)*24)+' of '+data.length;prev.disabled=busy||page===0;next.disabled=busy||page>=pages-1;
  const signature=JSON.stringify([report.finished_utc,report.records.length,filter.value,sort.value,page,busy,data.map(x=>[x.row.id,x.row.captionHash,x.row.decision,x.flags.length])]);if(signature===lastKey)return;lastKey=signature;
  list.replaceChildren(...data.slice(page*24,page*24+24).map(x=>{
   const card=el('article',null,'local-result-card'),head=el('div',null,'local-result-head'),preview=el('button',null,'local-result-preview');preview.type='button';preview.disabled=busy;preview.title='Inspect image';preview.onclick=()=>inspect(x.row);if(x.row.thumb){const img=el('img');img.src=x.row.thumb;img.alt=x.row.path;img.loading='lazy';preview.append(img)}else preview.textContent='Inspect';
   const detail=el('div',null,'local-result-detail'),name=el('strong',x.row.path),flag=el('span',x.flags.length?'REVIEW SUGGESTED':'NO HEURISTIC FLAGS','local-result-state '+(x.flags.length?'attention':'clear'));detail.append(name,flag,el('small','Dataset decision: '+(x.row.decision==='auto'?'Unmarked':x.row.decision)));head.append(preview,detail);card.append(head);
   const metrics=el('div',null,'local-result-metrics');for(const [k,v] of [['Resolution',valid(x.t.megapixels)?fmt(x.t.megapixels,2)+' MP':'—'],['Blockiness',fmt(x.t.multiregion_blockiness_median)],['Subject similarity',fmt(x.clip?.subject_similarity??x.clip?.subject_cosine)],['Subject margin',fmt(x.clip?.subject_margin)],['Caption margin',fmt(x.clip?.caption_margin)],['Attribute margin',fmt(x.clip?.attribute_margin)]]){const m=el('div');m.append(el('small',k),el('b',v));metrics.append(m)}card.append(metrics);
   if(x.flags.length){const reasons=el('ul',null,'local-result-reasons');for(const f of x.flags)reasons.append(el('li',f.text));card.append(reasons)}
   const evidence=el('details'),title=el('summary','Evidence and neighbors');evidence.append(title);
   if(Array.isArray(x.clip?.groups))for(const g of x.clip.groups){evidence.append(el('p',g.concept+' · similarity '+fmt(g.similarity)+' · margin '+fmt(g.margin)))}
   else if(Array.isArray(x.clip?.scores))for(const q of x.clip.scores.filter(q=>q.role==='expected_subject'||q.role==='expected_attribute'))evidence.append(el('p',(q.concept??q.role)+' · similarity '+fmt(q.cosine)));
   if(x.region?.best)evidence.append(el('p','Candidate crop margin '+fmt(x.region.best.subject_margin)+' (full '+fmt(x.region.full_subject_margin)+'); not a verified subject box.'));
   else if(x.region?.region)evidence.append(el('p','Experiment 6 crop · subject margin '+fmt(x.region.subject_margin)+' · unverified location'));
   if(Array.isArray(x.near?.neighbors))for(const n of x.near.neighbors.slice(0,3)){const neighbor=getRows().find(r=>r.path===n.image&&r.imageHash===n.sha256),line=el('div',null,'local-result-neighbor');if(neighbor?.thumb){const img=el('img');img.src=neighbor.thumb;img.alt='';line.append(img)}line.append(el('span',String(n.image)+' · cosine '+fmt(n.cosine)));evidence.append(line)}
   if(x.nearest.length)evidence.append(el('p','Nearest fingerprint: '+x.nearest[0].image+' · distance '+x.nearest[0].distance));
   if(x.captioner?.generated)evidence.append(el('p','Independent caption: '+x.captioner.generated));card.append(evidence);return card
  }));if(!data.length)list.append(el('p','No matching assessed images.'));
 }
 for(const e of [filter,sort])e.onchange=()=>{page=0;render()};prev.onclick=()=>{page--;render()};next.onclick=()=>{page++;render()};
 exportButton.onclick=()=>{if(isBusy())return;const items=localResults(report,getRows()).map(({row,t,clip,region,near,nearest,flags,source})=>({image:row.path,sha256:row.imageHash,caption_sha256:row.captionHash,decision:row.decision,technical:t,semantic:clip??null,region:region??null,neighbors:near??null,fingerprints:nearest,review_flags:flags,source}));save({schema:'preflight-local-results-v1',report_schema:report.schema,report_finished:report.finished_utc,caption_access:report.caption_access,items,note:'Review flags are experimental, not validated quality scores or decisions.'},'preflight-local-results.json').catch(e=>{origin.textContent='Export failed: '+e.message})};
 return {setReport,render}
}
