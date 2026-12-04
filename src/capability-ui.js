// Human-readable capability results. A GPU adapter is not a successful inference test.
export function capabilitySummary(caps){
 if(!caps)return {state:'unchecked',title:'Not checked',detail:'Check whether this browser supports local vision.',rows:[]};
 const yesNo=(label,value)=>({label,value:value?'Yes':'No',tone:value?'yes':'no'});
 const memory=Number.isFinite(caps.deviceMemoryGiB)&&caps.deviceMemoryGiB>0;
 return {
  state:caps.webgpu?'available':'limited',
  title:caps.webgpu?'GPU acceleration available':'GPU acceleration unavailable',
  detail:caps.webgpu?'WebGPU detected. Model execution still needs testing.':'CPU mode may work. Model execution still needs testing.',
  rows:[
   yesNo('GPU acceleration',caps.webgpu),
   yesNo('Secure browser',caps.secureContext),
   yesNo('Model caching',caps.cacheStorage),
   yesNo('Multithreaded WASM support',caps.crossOriginIsolated),
   {label:'Storage estimate',value:caps.storage&&Number.isFinite(caps.storage.quota)?'Available':'Unknown',tone:'neutral'},
   {label:'Reported system memory',value:memory?caps.deviceMemoryGiB+' GB':'Unknown',tone:'neutral'}
  ],
  note:!caps.cacheStorage?'Model caching unavailable. Downloads may be needed again when reopening the app.':'Cache access works. Persistent model reuse is not guaranteed.'
 };
}
export function renderCapabilities(container,caps){
 const doc=container.ownerDocument,s=capabilitySummary(caps);
 const make=(tag,text,cls)=>{const n=doc.createElement(tag);n.className=cls;if(text)n.textContent=text;return n};
 const head=make('div',null,'capability-heading');head.dataset.state=s.state;
 const mark=make('span',s.state==='available'?'✓':s.state==='limited'?'!':'○','capability-mark');mark.setAttribute('aria-hidden','true');
 const copy=make('div',null,'capability-copy');copy.append(make('strong',s.title,'capability-title'),make('small',s.detail,'capability-detail'));head.append(mark,copy);
 const children=[head];
 if(s.rows.length){
  const grid=make('dl',null,'capability-grid');
  for(const item of s.rows){
   const row=make('div',null,'capability-row'),value=make('dd',item.value,'capability-value');value.dataset.tone=item.tone;
   row.append(make('dt',item.label,'capability-label'),value);grid.append(row)
  }
  children.push(grid,make('small',s.note,'capability-note'));
 }
 container.replaceChildren(...children)
}
