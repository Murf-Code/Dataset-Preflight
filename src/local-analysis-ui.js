import {getManifest,cacheState,downloadModel,clearModelCache,probeGPU,MODEL} from './local-analysis-assets.js';
import {matchAnalysis,groupSummary,reviewExplanation,LABELS,COLORS} from './local-analysis-results.js';
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=String(text);if(cls)e.className=cls;return e};
const mb=n=>(n/1e6).toFixed(1)+' MB';
export function setupLocalAnalysis({getRows,isBusy,setBusy,renderApp,save,inspect,openResults}){
 const $=id=>document.getElementById(id),start=$('la-start'),mode=$('la-mode'),device=$('la-device'),download=$('la-download'),remove=$('la-clear'),refresh=$('la-refresh'),stop=$('la-stop'),progress=$('la-progress'),message=$('la-status'),source=$('la-source'),results=$('la-results'),gallery=$('la-gallery'),group=$('la-group'),color=$('la-color'),sort=$('la-sort'),importer=$('la-import'),exporter=$('la-export'),overview=$('la-overview'),diagnostics=$('la-diagnostics');
 let manifest=null,cached=null,controller=null,report=null,gpu='Not checked',assetError='',signature='',generation=0;
 const say=s=>message.textContent=s;
 function render(){
  const busy=isBusy(),rows=getRows(),eligible=rows.filter(r=>!r.error&&r.decision!=='poor'),kept=eligible.filter(r=>r.decision==='keep').length;
  $('la-dataset').textContent=eligible.length+' eligible images · '+kept+' Keep preferences · '+(rows.length-eligible.length)+' excluded';
  $('la-mode-description').textContent=mode.value==='quick'?'Screen all eligible images; confirm only uncertain or flagged results.':'More independent confirmation draws for uncertain images. No fixed removal quota.';
  $('la-device-description').textContent=device.value==='gpu'?gpu+'; explicit GPU request, no silent fallback.':device.value==='cpu'?'CPU WebAssembly requested.':'Auto will choose a validated backend; actual backend must be reported.';
  $('la-cache-status').textContent=manifest?(cached?.complete?'Files cached · '+mb(cached.bytes)+' (verified again when loaded)':mb(cached?.bytes??0)+' / '+mb(manifest.bytes)+' cached'):'Estimated one-time download ~250 MB; browser model package not available or not checked.';
  download.disabled=busy||!manifest||!!cached?.complete;remove.disabled=busy||!globalThis.caches;refresh.disabled=busy;stop.disabled=!controller;mode.disabled=device.disabled=importer.disabled=busy;
  // Fail closed. No production 100M runner has passed browser integration yet.
  start.disabled=true;start.textContent='Analysis engine not packaged';start.title='100M browser runtime and contribution runner require validation.';
  diagnostics.textContent='Requested: '+device.value+' · Actual backend: none · '+gpu+' · '+(manifest?'Revision '+manifest.revision:'No verified manifest')+(assetError?' · '+assetError:'')+' · Browser analysis unavailable in this build.';
  let matches=[];if(report){try{matches=matchAnalysis(report,rows)}catch{report=null}}
  results.hidden=!report;exporter.disabled=busy||!matches.length;$('la-view').disabled=busy||!matches.length;
  const sig=JSON.stringify([report?.schema,report?.records?.length,matches.map(({row,r})=>[row.id,row.captionHash,row.decision,r.group,r.status]),group.value,color.value,sort.value,busy]);
  if(sig===signature)return;signature=sig;
  const summary=groupSummary(matches),selected=group.value;group.replaceChildren(new Option('All groups','all'),...summary.map(g=>new Option('Group '+g.group+' · '+g.total,String(g.group))));group.value=[...group.options].some(o=>o.value===selected)?selected:'all';
  source.textContent=report?'Imported research evidence · '+matches.length+'/'+rows.length+' exact image + caption matches · '+(report.complete?'complete source':'partial source')+' · '+(report.protocol?.model??report.model??'model unspecified'):'';
  overview.replaceChildren();for(const c of COLORS){const count=matches.filter(x=>x.r.status===c).length,b=el('button',null,'la-stat la-'+c);b.type='button';b.append(el('strong',count),el('span',LABELS[c]));b.disabled=busy;b.onclick=()=>{color.value=c;render()};overview.append(b)}
  $('la-groups').replaceChildren(...summary.map(g=>{const b=el('button',null,'la-group-card');b.type='button';b.disabled=busy;b.append(el('strong','Group '+g.group+' · '+g.total),el('small',g.green+' positive · '+g.yellow+' uncertain · '+g.red+' review'));b.onclick=()=>{group.value=String(g.group);color.value='all';render()};return b}));
  const shown=matches.filter(({r})=>(group.value==='all'||String(r.group)===group.value)&&(color.value==='all'||color.value===r.status));
  shown.sort((a,b)=>sort.value==='path'?a.row.path.localeCompare(b.row.path):sort.value==='positive'?(b.r.mean_vs_sham??0)-(a.r.mean_vs_sham??0): (a.r.mean_vs_sham??0)-(b.r.mean_vs_sham??0));
  $('la-showing').textContent=shown.length+' displayed · '+(rows.length-matches.length)+' unscored or changed';
  gallery.replaceChildren(...shown.map(({row,r})=>{const card=el('article',null,'la-image la-'+r.status),b=el('button',null,'la-preview');b.type='button';b.disabled=busy;b.onclick=()=>inspect(row);if(row.thumb){const im=el('img');im.src=row.thumb;im.alt=row.path;im.loading='lazy';b.append(im)}else b.textContent='Inspect image';const body=el('div',null,'la-image-body');body.append(el('strong',row.path),el('span',LABELS[r.status]+' · Group '+r.group,'la-label'),el('small',reviewExplanation(r)),el('small',row.decision==='keep'?'Keep · protected':row.decision==='poor'?'Removed manually':'Unmarked'));if(Number.isFinite(r.mean_vs_sham))body.append(el('small','Paired contribution '+r.mean_vs_sham.toExponential(3)));card.append(b,body);return card}));
  if(!shown.length)gallery.append(el('p','No matching images for these filters. Changed captions require fresh analysis.'));
 }
 async function operation(fn){if(isBusy())return;controller=new AbortController();setBusy(true);renderApp();render();try{await fn(controller.signal)}catch(e){assetError=controller.signal.aborted?'Cancelled; verified completed files retained.':String(e.message??e);say(assetError)}finally{controller=null;setBusy(false);renderApp();render()}}
 refresh.onclick=()=>operation(async signal=>{say('Checking model package and GPU availability…');gpu=await probeGPU();manifest=await getManifest(signal);cached=await cacheState(manifest);assetError='';say('Model package checked. Browser execution is not validated.');});
 download.onclick=()=>operation(async signal=>{if(!manifest)throw Error('Check for a verified model package first.');progress.hidden=false;cached=await downloadModel(manifest,{signal,onProgress:(n,total,name)=>{progress.max=total;progress.value=n;say('Downloading '+name+' · '+mb(n)+' / '+mb(total))}});assetError='';say('Model files cached and verified. Execution runtime still pending.');});
 remove.onclick=()=>{if(!confirm('Remove only the cached Aurora 100M model files? Dataset images and review decisions are unchanged.'))return;operation(async()=>{await clearModelCache();cached=null;manifest=null;progress.hidden=true;assetError='';say('Local 100M model cache cleared.')})};
 stop.onclick=()=>controller?.abort();
 importer.onchange=async e=>{const file=e.target.files?.[0];e.target.value='';if(!file||isBusy())return;const token=++generation;try{if(file.size>50*1024*1024)throw Error('Report exceeds 50 MiB.');const next=JSON.parse(await file.text());if(token!==generation||isBusy())return;const matches=matchAnalysis(next,getRows());if(!matches.length)throw Error('No exact image and caption hash matches.');report=next;signature='';say('Imported '+matches.length+' matching research records. No new analysis performed.');render();renderApp()}catch(e){say(String(e.message??e))}};
 exporter.onclick=()=>{if(report&&!isBusy())save(report,'preflight-analysis-evidence.json').catch(e=>say(e.message))};
 $('la-view').onclick=openResults;
 for(const control of [mode,device,group,color,sort])control.onchange=render;
 probeGPU().then(v=>{gpu=v;render()});
 render();
 return {render,reset(){generation++;report=null;signature='';render()},get count(){return report?matchAnalysis(report,getRows()).length:0},get finished(){return false}};
}
