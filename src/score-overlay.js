// Presentation only. Never turn model ratings into a review decision.
const METRICS=[
 ['technical_quality','Technical quality','Technical quality'],
 ['subject_clarity','Subject clarity','Subject clarity'],
 ['caption_accuracy','Caption accuracy','Caption accuracy'],
 ['estimated_suitability','Overall suitability','Estimated suitability (advisory)']
];
const valid=v=>Number.isInteger(v)&&v>=0&&v<=100;
export function scoreSummary(grades){
 const current=Array.isArray(grades)?grades:[];
 const rated=current.filter(g=>g?.status==='rated'&&valid(g.technical_quality)&&valid(g.subject_clarity)&&valid(g.estimated_suitability)&&(g.caption_accuracy===null||valid(g.caption_accuracy)));
 if(!rated.length)return null;
 const metrics=METRICS.map(([key,label,description])=>{
  const values=rated.map(g=>g[key]).filter(valid);
  const min=values.length?Math.min(...values):null,max=values.length?Math.max(...values):null;
  return {key,label,description,min,max,count:values.length,value:min===null?'—':min===max?String(min):min+'–'+max};
 });
 const classes=new Set(rated.map(g=>g.classification).filter(c=>['GOOD','POOR','UNCERTAIN','EASY'].includes(c)));
 const classification=rated.length===current.length&&classes.size===1&&rated.every(g=>classes.has(g.classification))?[...classes][0]:null;
 return {rated:rated.length,total:current.length,metrics,classification,source:rated.some(g=>g.imported)?'Includes imported AI estimates':'AI estimates'};
}
export function createScoreOverlay(doc,grades){
 const summary=scoreSummary(grades);if(!summary)return null;
 const panel=doc.createElement('div');panel.className='image-score-overlay';
 panel.setAttribute('role','group');panel.setAttribute('aria-label','Advisory AI image scores out of 100');
 const header=doc.createElement('div');header.className='image-score-heading';
 header.textContent='Image assessment';
 if(summary.classification){const badge=doc.createElement('span');badge.className='image-score-class';badge.dataset.classification=summary.classification;badge.textContent=summary.classification.charAt(0)+summary.classification.slice(1).toLowerCase();header.append(badge)}
 const source=doc.createElement('div');source.className='image-score-source';source.textContent=summary.source+(summary.total>1?' · '+summary.rated+'/'+summary.total+' rated':'');
 panel.append(header,source);
 const grid=doc.createElement('div');grid.className='image-score-grid';
 for(const metric of summary.metrics){
  const item=doc.createElement('div');item.className='image-score-metric';
  item.dataset.metric=metric.key;
  const label=doc.createElement('span');label.textContent=metric.label;
  const value=doc.createElement('b');value.textContent=metric.min===null?'—':metric.value+'/100';
  const track=doc.createElement('div');track.className='image-score-track';track.setAttribute('aria-hidden','true');
  if(metric.min!==null){
   if(metric.max!==metric.min){const range=doc.createElement('span');range.className='image-score-range';range.setAttribute('style','width:'+metric.max+'%');track.append(range)}
   const fill=doc.createElement('span');fill.className='image-score-fill';fill.setAttribute('style','width:'+metric.min+'%');track.append(fill)
  }
  item.setAttribute('aria-label',metric.description+': '+(metric.min===null?'not assessed':metric.value+' out of 100')+(metric.count<summary.rated&&metric.count>0?' ('+metric.count+' of '+summary.rated+' rated assessments)':''));
  if(metric.min!==null)item.dataset.band=metric.min<50?'low':metric.min<80?'mid':'high';
  item.append(label,track,value);grid.append(item);
 }
 panel.append(grid);return panel;
}
export function scoreDetails(grades){
 const s=scoreSummary(grades);if(!s)return '';
 return s.metrics.map(m=>m.description+' '+(m.min===null?'not assessed':m.value+'/100')).join(' · ');
}

// The bulk results viewer is limited to valid current AI assessments in gallery order.
// Explicit inspection of an unrated image remains a single-image preview, not a review queue.
export function assessmentBrowseIds(visibleRows,gradesFor,inspectId=null){
 const rated=visibleRows.filter(r=>scoreSummary(gradesFor(r))).map(r=>r.id);
 if(inspectId!==null&&!rated.includes(inspectId))return visibleRows.some(r=>r.id===inspectId)?[inspectId]:[];
 return rated;
}
