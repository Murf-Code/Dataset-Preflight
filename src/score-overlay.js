// Presentation only. Never turn model ratings into a review decision.
const METRICS=[
 ['technical_quality','Quality','Technical quality'],
 ['subject_clarity','Clarity','Subject clarity'],
 ['caption_accuracy','Caption','Caption accuracy'],
 ['estimated_suitability','Overall','Estimated suitability (advisory)']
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
 return {rated:rated.length,total:current.length,metrics,source:rated.some(g=>g.imported)?'Includes imported AI estimates':'AI estimates'};
}
export function createScoreOverlay(doc,grades){
 const summary=scoreSummary(grades);if(!summary)return null;
 const panel=doc.createElement('div');panel.className='image-score-overlay';
 panel.setAttribute('role','group');panel.setAttribute('aria-label','Advisory AI image scores out of 100');
 const header=doc.createElement('div');header.className='image-score-heading';
 header.textContent=summary.source+(summary.total>1?' · '+summary.rated+'/'+summary.total+' rated':'')+' / 100';
 panel.append(header);
 const grid=doc.createElement('div');grid.className='image-score-grid';
 for(const metric of summary.metrics){
  const item=doc.createElement('div');item.className='image-score-metric';
  item.dataset.metric=metric.key;
  const label=doc.createElement('span');label.textContent=metric.label;
  const value=doc.createElement('b');value.textContent=metric.value;
  item.setAttribute('aria-label',metric.description+': '+(metric.min===null?'not assessed':metric.value+' out of 100')+(metric.count<summary.rated&&metric.count>0?' ('+metric.count+' of '+summary.rated+' rated assessments)':''));
  if(metric.min!==null)item.dataset.band=metric.min<50?'low':metric.min<80?'mid':'high';
  item.append(label,value);grid.append(item);
 }
 panel.append(grid);return panel;
}
export function scoreDetails(grades){
 const s=scoreSummary(grades);if(!s)return '';
 return s.metrics.map(m=>m.description+' '+(m.min===null?'not assessed':m.value+'/100')).join(' · ');
}
