import {AUTO_INFLUENCE_METHOD} from './aurora100-adaptive-review.js';
import {getManifest,cacheState,downloadModel,clearModelCache,probeGPU} from './local-analysis-assets.js';
import {matchAnalysis,groupSummary,reviewExplanation,reviewStatus,relativeCompatibility,weakestCompatibilityFirst,LABELS,COLORS,ADAPTIVE_COLORS} from './local-analysis-results.js';
import {runLocalWorker} from './aurora100-runner.js';
import {textCached,textModelBytes,clearTextCache,TEXT_MODEL} from './text-screen-assets.js';
import {routeText,combineTextReport} from './text-screen-math.js';
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=String(text);if(cls)e.className=cls;return e};
const mb=n=>(n/1e6).toFixed(1)+' MB';
const getPref=(key,fallback)=>{try{return localStorage.getItem('preflight-analysis-'+key)||fallback}catch{return fallback}};
const setPref=(key,value)=>{try{localStorage.setItem('preflight-analysis-'+key,value)}catch{}};
const reviewOrder=['excessive-text','gradient-opposition','paired-relative-low','repeated-low','wider-review','visual-only-low','mixed','abstained','missing-caption','compatible-peers','protected','no-signal'];
const identity=r=>r.imageHash+'\0'+r.captionHash;
export function setupLocalAnalysis({getRows,getFile,isBusy,setBusy,renderApp,save,inspect,openResults,decide}){
 const $=id=>document.getElementById(id),start=$('la-start'),mode=$('la-mode'),method=$('la-method'),conditioning=$('la-conditioning'),device=$('la-device'),download=$('la-download'),remove=$('la-clear'),refresh=$('la-refresh'),stop=$('la-stop'),progress=$('la-progress'),analysisProgress=$('la-analysis-progress'),message=$('la-status'),source=$('la-source'),results=$('la-results'),gallery=$('la-gallery'),group=$('la-group'),color=$('la-color'),sort=$('la-sort'),manual=$('la-manual'),search=$('la-search'),importer=$('la-import'),exporter=$('la-export'),overview=$('la-overview'),diagnostics=$('la-diagnostics'),research=$('la-use-research');
 let manifest=null,cached=null,controller=null,report=null,imported=false,gpu='Not checked',actual=null,assetError='',signature='',generation=0,reportVersion=0,textReady=false,textError='';
 const say=(s,tone='neutral')=>{message.textContent=s;message.dataset.tone=tone};
 const automatic=()=>!research.checked;
 const effective=()=>automatic()?{frozen:true,conditioning:'adaptive',mode:'quick',device:'auto'}:{frozen:method.value==='influence',conditioning:conditioning.value,mode:mode.value,device:device.value};
 const eligible=()=>getRows().filter(r=>!r.error&&r.decision!=='poor');
 method.value=getPref('method','training')==='influence'?'influence':'training';conditioning.value=getPref('conditioning','captions')==='null'?'null':'captions';
 mode.value=['quick','deep'].includes(getPref('mode','quick'))?getPref('mode','quick'):'quick';device.value=['auto','cpu','gpu'].includes(getPref('device','auto'))?getPref('device','auto'):'auto';
 function currentMatches(){try{return report?matchAnalysis(report,getRows()):[]}catch{return []}}
 function completeCurrent(matches){const ids=new Set(matches.map(({row})=>identity(row)));return !!report?.complete&&eligible().length>0&&eligible().every(r=>ids.has(identity(r)))}
 function render(){
  const busy=isBusy(),rows=getRows(),pool=eligible(),kept=pool.filter(r=>r.decision==='keep').length,frozen=effective().frozen,uniqueCount=new Set(pool.map(frozen?r=>r.imageHash:identity)).size;
  $('la-conditioning-wrap').hidden=method.value!=='influence'; $('la-method-description').textContent=frozen?'Experimental reference compatibility without training. Requires model package v2; existing matching assets are reused.':'Existing shared-adapter loss watcher (unchanged).';
  $('la-dataset').textContent=pool.length+' eligible images · '+kept+' protected Keep selections · '+(rows.length-pool.length)+' excluded';
  $('la-mode-description').textContent=frozen?(mode.value==='quick'?'8 frozen evaluations per image; two independent reference comparisons.':'16 frozen evaluations per image; extra independent noise draws. No training.') : mode.value==='quick'?'16 epochs: 10 whole-dataset, then 6 group-aware. Rank 16 and rank 4 train on identical samples.':'32 epochs: 16 whole-dataset, then 16 group-aware. More noise draws and longer loss history. Both modes compare rank 16 with rank 4 on the same training samples.';
  $('la-device-description').textContent=device.value==='gpu'?gpu+'; explicit GPU request, no whole-model fallback.':device.value==='cpu'?'CPU WebAssembly requested.':'Try WebGPU, then visibly fall back to CPU if initialization fails.';
  $('la-cache-status').textContent=manifest?(cached?.complete?'Files cached · '+mb(cached.bytes)+' · verified before execution':mb(cached?.bytes??0)+' / '+mb(manifest.bytes)+' cached'):'One-time model download ~225 MB, plus processing runtime. Stored in your browser cache.';
  if(automatic())$('la-cache-status').textContent+=' · Text detector '+(textReady?'cached':'4.8 MB pending')+(textError?' (unavailable; scan continues)':'');
  download.disabled=busy||!manifest||!!cached?.complete&&(!automatic()||textReady);download.hidden=!!cached?.complete&&(!automatic()||textReady);remove.disabled=busy||!globalThis.caches;refresh.disabled=busy;stop.disabled=!controller||controller.signal.aborted;research.disabled=importer.disabled=busy;method.disabled=conditioning.disabled=mode.disabled=device.disabled=busy||automatic();
  start.disabled=busy||uniqueCount<10;start.textContent=busy?'Working…':automatic()?'Start Scan':'Run Research Scan';start.title=uniqueCount<10?'At least ten distinct image/caption pairs required.':frozen?'Experimental frozen-gradient reference assessment.':'Experimental 100M training assessment.';
  $('la-empty').textContent=uniqueCount<10?'Import at least ten distinct eligible images. Small groups may remain uncertain.':'Ready to start an experimental scan. The processing device is checked automatically before analysis.';
  diagnostics.textContent='Requested: '+effective().device+' · Last actual backend: '+(actual?actual.detail:'none')+' · '+(actual?'Backend reference verified':gpu)+' · '+(manifest?'Revision '+manifest.revision+' · '+(manifest.precision??'precision unspecified'):'No verified manifest')+(actual?.fallback?' · Auto fallback: '+actual.fallback:'')+(actual?.self_test?' · Backend parity: '+JSON.stringify(actual.self_test.relative_rms):'')+(assetError?' · '+assetError:'');
  for(const control of [group,color,sort,manual,search,$('la-reset-filters')])control.disabled=busy;
  const matches=currentMatches(),matchedSet=new Set(matches.map(({row})=>identity(row)));
  results.hidden=!report;exporter.disabled=busy||!matches.length;$('la-view').disabled=busy||!matches.length;
  const sig=JSON.stringify([reportVersion,matches.map(({row,r})=>[row.id,row.captionHash,row.decision,r.group,r.status]),group.value,color.value,sort.value,manual.value,search.value,busy,rows.length]);
  if(sig===signature)return;signature=sig;
  const summary=groupSummary(matches),selected=group.value;group.replaceChildren(new Option('All groups','all'),...summary.map(g=>new Option('Group '+g.group+' · '+g.total,String(g.group))));group.value=[...group.options].some(o=>o.value===selected)?selected:'all';
  const model=report?.protocol?.model??report?.model??'model unspecified',watch=report?.method==='fizgig-group-loss-v1',automaticReport=report?.method===AUTO_INFLUENCE_METHOD,influence=automaticReport||report?.method==='frozen-influence-v1';
  $('la-results-heading').textContent=automaticReport?'SCAN RESULTS.':influence?'FROZEN INFLUENCE.':'DATASET LEARNING.';
  const labels=automaticReport?{green:'No weak signal',yellow:'Mixed or uncertain',orange:'Low compatibility',red:'Priority review'}:influence?{green:'Positive compatibility',yellow:'Uncertain',red:'Priority review'}:watch?{green:'Learning / low difficulty',yellow:'Uncertain',red:'Priority review'}:LABELS;
  const displayColors=automaticReport?ADAPTIVE_COLORS:COLORS;
  const status=r=>reviewStatus(r,report?.method);
  color.querySelector('option[value=orange]').hidden=!automaticReport;
  sort.querySelector('option[value=weakest]').hidden=!automaticReport;
  if(!automaticReport&&color.value==='orange')color.value='all';
  if(!automaticReport&&sort.value==='weakest')sort.value='negative';
  overview.classList.toggle('la-four-tiers',automaticReport);
  color.querySelector('option[value=green]').textContent=labels.green;sort.querySelector('option[value=positive]').textContent=influence?'Highest compatibility':watch?'Lowest relative difficulty':'Positive contribution';
  const evidenceNote=$('la-evidence-note');
  evidenceNote.hidden=!automaticReport;
  if(automaticReport){
   const ref=report.reference_summary??{};
   evidenceNote.textContent=(ref.visually_measured??0)+' images received targeted visual confirmation. Red diffusion results require both original banks in both modes to be below 77% of their medians. Excessive text is a separate red result. Orange can include redraw-supported results. Sort by Weakest first to compare the initial banks. These are compatibility measurements for manual review. LoRA impact remains unvalidated.';
  }
  if(automaticReport&&report.text_screen){const t=report.text_screen;evidenceNote.textContent+=' Text screening: '+t.measured+' distinct measured · '+t.skipped_rows+' skipped before diffusion · '+t.remaining+' routed onward · '+t.unavailable+' unavailable.'+(t.error?' Detector unavailable: '+t.error:'');}
  $('la-groups').hidden=automaticReport;
  const stale=report&&(pool.some(r=>!matchedSet.has(identity(r)))||matches.some(({row})=>row.decision==='poor')||matches.some(({row,r})=>typeof r.manual_keep==='boolean'&&r.manual_keep!==(row.decision==='keep')));
  source.textContent=report?(imported?'Imported research evidence':'Local experimental analysis')+' · '+matches.length+'/'+rows.length+' exact image + caption matches · '+(report.complete?'complete source':'partial source')+' · '+String(model)+(report.backend?' · '+report.backend.toUpperCase():'')+(watch?' · Fizgig-style loss watch':influence?' · Frozen Influence':'')+(Number.isFinite(report.wall_ms)?' · '+Math.floor(report.wall_ms/60000)+'m '+Math.floor(report.wall_ms/1000%60)+'s':''):'';
  $('la-stale').hidden=!stale;$('la-stale').textContent='Dataset membership, captions or preferences may have changed. Scores describe the original analysis context. Rerun before relying on them.';
  $('la-report-details').textContent=report?JSON.stringify({mode:report.mode,backend:report.backend_detail,revision:report.revision,backend_self_test:report.backend_self_test,precision:report.precision,wall_ms:report.wall_ms,method:report.method,calls:report.calls,protocol:report.protocol,split_decisions:report.split_decisions,grouping_control:report.grouping_control,capacity_summary:report.capacity_summary,reference_summary:report.reference_summary,conditioning:report.conditioning,text_screen:report.text_screen,checkpoints:report.checkpoints,epochs:report.epochs},null,2):'';
  overview.replaceChildren();for(const c of displayColors){const count=matches.filter(x=>status(x.r)===c).length,b=el('button',null,'la-stat la-'+c);b.type='button';b.setAttribute('aria-pressed',String(color.value===c));b.append(el('strong',count),el('span',labels[c]));b.disabled=busy;b.onclick=()=>{color.value=color.value===c?'all':c;render()};overview.append(b)}
  $('la-groups').replaceChildren(...summary.map(g=>{const b=el('button',null,'la-group-card');b.type='button';b.disabled=busy;b.setAttribute('aria-pressed',String(group.value===String(g.group)));b.append(el('strong','Group '+g.group+' · '+g.total),el('small',g.green+(watch?' learning / low difficulty':influence?' compatible':' positive')+' · '+g.yellow+' uncertain · '+g.red+' review'));const bar=el('div',null,'la-group-bar');bar.setAttribute('aria-hidden','true');for(const c of COLORS){const seg=el('span',null,'la-'+c);seg.style.flexGrow=String(g[c]);bar.append(seg)}b.append(bar);b.onclick=()=>{group.value=group.value===String(g.group)?'all':String(g.group);color.value='all';render()};return b}));
  const query=search.value.trim().toLowerCase();
  const shown=matches.filter(({r,row})=>(group.value==='all'||String(r.group)===group.value)&&(color.value==='all'||color.value===status(r))&&(manual.value==='all'||row.decision===manual.value)&&(!query||row.path.toLowerCase().includes(query)));
  const relative=new Map(automaticReport?shown.map(({r})=>[r,relativeCompatibility(r,report.reference_summary)]):[]);
  const weakest=r=>relative.get(r)?.pairedInitial??null;
  const score=r=>influence&&Number.isFinite(r.mean_cosine)?r.mean_cosine:watch&&Number.isFinite(r.mean_residual)?-r.mean_residual:Number.isFinite(r.mean_vs_sham)?r.mean_vs_sham:0;
  shown.sort((a,b)=>{
   const byName=()=>a.row.path.localeCompare(b.row.path);
   if(sort.value==='path')return byName();
   if(sort.value==='positive')return score(b.r)-score(a.r)||byName();
   if(sort.value==='weakest')return weakestCompatibilityFirst(weakest(a.r),weakest(b.r))||byName();
   return displayColors.indexOf(status(b.r))-displayColors.indexOf(status(a.r))||
    (automaticReport?(reviewOrder.indexOf(a.r.evidence)-reviewOrder.indexOf(b.r.evidence)):0)||
    (automaticReport?weakestCompatibilityFirst(weakest(a.r),weakest(b.r)):score(a.r)-score(b.r))||byName();
  });
  $('la-showing').textContent=shown.length+' displayed · '+(rows.length-matches.length)+' unscored or changed';
  const cards=shown.map(({row,r})=>{const card=el('article',null,'la-image la-'+status(r)),b=el('button',null,'la-preview');b.type='button';b.disabled=busy;b.setAttribute('aria-label','Inspect '+row.path);b.onclick=()=>inspect(row);if(row.thumb){const im=el('img');im.src=row.thumb;im.alt=row.path;im.loading='lazy';im.decoding='async';b.append(im)}else b.textContent='Inspect image';const body=el('div',null,'la-image-body');
   body.append(el('strong',row.path),el('span',labels[status(r)]+(automaticReport?'':' · Group '+r.group),'la-label'),el('small',reviewExplanation(r)),el('small',row.decision==='keep'?'Keep · protected':row.decision==='poor'?'Removed manually':'Unmarked'));
   if(r.text_screen){const t=r.text_screen;body.append(el('small',Number.isFinite(t.coverage)?'Text regions: '+(100*t.coverage).toFixed(1)+'% · '+t.tier+(r.diffusion_skipped?' · Diffusion skipped':''):'Text measurement unavailable · '+(t.error??'')));}
   if(r.first_status&&r.first_status!==r.status)body.append(el('small',(watch?'Initial whole-dataset → final group: ':'After confirmation: ')+labels[r.first_status]+' → '+labels[r.status]));
   const details=el('details');details.append(el('summary','Evidence details'));if(influence){if(Number.isFinite(r.mean_cosine))details.append(el('small','Mean gradient cosine: '+r.mean_cosine.toFixed(5)));if(r.bank_scores)details.append(el('small','Independent scores: '+r.bank_scores.map(v=>Number.isFinite(v)?v.toFixed(5):'unavailable').join(' / ')));if(r.visual_bank_scores)details.append(el('small','Visual confirmation: '+r.visual_bank_scores.map(v=>Number.isFinite(v)?v.toFixed(5):'unavailable').join(' / ')));if(Number.isFinite(r.visual_extra?.score))details.append(el('small','Additional visual measurement: '+r.visual_extra.score.toFixed(5)));if(Number.isFinite(r.caption_reference_agreement))details.append(el('small','Reference agreement: '+Math.round(r.caption_reference_agreement*100)+'% · '+r.shared_peer_count+' shared local peers'));if(r.reference_counts)details.append(el('small','Reference images: '+r.reference_counts.join(' / ')));}if(r.reason&&!watch&&!influence)details.append(el('small',r.reason));if(watch){if(Number.isFinite(r.mean_capacity_gain))details.append(el('small','Rank 16 vs rank 4 mean loss gain: '+r.mean_capacity_gain.toExponential(3)));if(Number.isFinite(r.mean_paired_gain))details.append(el('small','Mean gain vs frozen model: '+r.mean_paired_gain.toExponential(3)));details.append(el('small','Group verdict: '+r.verdict+' · Whole-dataset verdict: '+r.global_verdict));if(Number.isFinite(r.mean_residual))details.append(el('small','Group residual '+r.mean_residual.toFixed(5)+' · Global '+r.global_mean_residual.toFixed(5)));if(Number.isFinite(r.group_stats?.first)&&Number.isFinite(r.group_stats?.last))details.append(el('small','Recent normalized loss: '+r.group_stats.first.toFixed(5)+' → '+r.group_stats.last.toFixed(5)));}if(Number.isFinite(r.mean_vs_sham))details.append(el('small','Paired contribution '+r.mean_vs_sham.toExponential(3)));if(Number.isFinite(r.caption_tokens))details.append(el('small','Original caption: '+r.caption_tokens+' tokens'));if(Number.isFinite(r.retained_tags))details.append(el('small',r.retained_tags+'/'+r.total_tags+' tags retained'));const ratios=relative.get(r);
   if(ratios){const pct=bank=>bank?bank.map(v=>(v*100).toFixed(0)+'%').join(' / '):'unavailable';
    const mode=report.protocol?.conditioning?.startsWith('Learned null context throughout')?'Visual first pass':'First pass';
    details.append(el('small',mode+' as % of bank median: '+pct(ratios.initial)),
      el('small','Visual confirmation as % of control median: '+pct(ratios.visual)),
      el('small','Local peers as % of first-pass median: '+pct(ratios.peers)));
   }
   body.append(details);
   if(decide){const actions=el('div',null,'la-card-actions');for(const [value,label] of [['keep','Keep'],['poor','Remove'],['auto','Skip']]){const a=el('button',label);a.type='button';a.disabled=busy||row.error||row.decision===value||(row.decision==='keep'&&value==='poor');a.setAttribute('aria-label',label+' '+row.path);a.onclick=()=>decide(row,value);actions.append(a)}body.append(actions)}
   card.append(b,body);return card});
  gallery.replaceChildren(...cards);if(!shown.length)gallery.append(el('p','No matching images for these filters. Clear filters or rerun changed captions.'));
 }
 async function operation(fn){
  if(isBusy())return;controller=new AbortController();const signal=controller.signal;assetError='';setBusy(true);renderApp();render();
  try{await fn(signal)}catch(e){assetError=signal.aborted?'Cancelled. Completed model files and previous results were retained.':String(e?.message??e);say(assetError,signal.aborted?'warning':'error')}
  finally{if(manifest)try{cached=await cacheState(manifest)}catch{}if(signal.aborted){analysisProgress.hidden=true;$('la-phase').textContent='';}controller=null;setBusy(false);renderApp();render()}
 }
 async function check(signal){say('Checking model availability…');gpu=await probeGPU();manifest=await getManifest(signal,effective().frozen?'aurora100-flow-head-v2':undefined);cached=await cacheState(manifest);textReady=await textCached();render();return manifest}
 async function prepare(signal){
  if(!manifest)await check(signal);
  textReady=await textCached();const pending=manifest.bytes-(cached?.bytes??0)+(automatic()&&!textReady?TEXT_MODEL.bytes:0);
  if(pending>0&&!confirm('Download '+mb(pending)+' of model files (including text screening for Start Scan)? They will be cached on this device.'))throw Error('Download declined.');
  progress.hidden=false;analysisProgress.hidden=true;
  cached=await downloadModel(manifest,{signal,onProgress:(n,total,name)=>{progress.max=total;progress.value=n;$('la-download-label').textContent='Model download · '+mb(n)+' / '+mb(total);say('Verifying / downloading '+name)}});
  if(automatic()){textError='';try{say('Verifying / downloading text detector');await textModelBytes({signal,download:true});textReady=true}catch(e){signal.throwIfAborted();textReady=false;textError=String(e?.message??e);say('Text detector unavailable; diffusion will continue without text exclusions.','warning')}}
  $('la-download-label').textContent='Model files verified · '+mb(cached.bytes+(textReady?TEXT_MODEL.bytes:0));render();
 }
 refresh.onclick=()=>operation(async signal=>{await check(signal);say('Package available. The actual backend is checked when analysis starts.','success')});
 download.onclick=()=>operation(async signal=>{await prepare(signal);say('Model files verified and cached.','success')});
 start.onclick=()=>operation(async signal=>{
  const pool=eligible(),config=effective(),{frozen}=config;if(new Set(pool.map(frozen?r=>r.imageHash:identity)).size<10)throw Error('At least ten distinct image/caption pairs are required.');
  if(frozen&&manifest?.graph_contract!=='aurora100-flow-head-v2')await check(signal);
  if(frozen&&manifest?.graph_contract!=='aurora100-flow-head-v2')throw Error('Frozen Influence model v2 is not available from this model source yet. Refresh availability or use miniature training.');
  await prepare(signal);progress.hidden=true;analysisProgress.hidden=false;analysisProgress.removeAttribute('value');$('la-phase').textContent='Initializing model';
  actual=null;let last=0,lastPhase='';
  const workerRows=pool.map(r=>({path:r.path,imageHash:r.imageHash,captionHash:r.captionHash,caption:r.caption,decision:r.decision,file:getFile(r.id)}));
  const onProgress=p=>{
   const now=performance.now();if(p.phase===lastPhase&&now-last<100&&p.n!==p.total)return;last=now;lastPhase=p.phase;
   $('la-phase').textContent=p.phase+(Number.isFinite(p.n)?' · '+p.n+'/'+p.total:'');
   if(Number.isFinite(p.total)&&p.total>0){analysisProgress.max=p.total;analysisProgress.value=p.n??0}else analysisProgress.removeAttribute('value');say(p.detail??p.phase);
  };
  let text=null,scanRows=workerRows;
  if(automatic()){
   if(textReady){try{text=await runLocalWorker({manifest,rows:workerRows,device:'cpu',mode:config.mode,task:'text-screen',signal,onProgress})}catch(e){signal.throwIfAborted();textError=String(e?.message??e)}}
   text??={evidence:{},meta:{model:TEXT_MODEL.name,sha256:TEXT_MODEL.sha256,measured:0,unavailable:new Set(workerRows.map(r=>r.imageHash)).size,error:textError||'Text detector unavailable',wall_ms:0}};
   scanRows=routeText(workerRows,text.evidence).scan;
  }
  let next=null;
  if(new Set(scanRows.map(r=>r.imageHash)).size>=10||!automatic())next=await runLocalWorker({manifest,rows:scanRows,mode:config.mode,device:config.device,task:frozen?'frozen-influence':'analysis',conditioning:config.conditioning,signal,onBackend:b=>{actual=b;render();say(b.detail+(b.fallback?' · Auto fallback used':''),b.fallback?'warning':'neutral')},onProgress});
  if(text)next=combineTextReport(next,workerRows,text.evidence,text.meta,AUTO_INFLUENCE_METHOD);
  signal.throwIfAborted();matchAnalysis(next,pool);report=next;imported=false;reportVersion++;signature='';analysisProgress.max=1;analysisProgress.value=1;$('la-phase').textContent='Analysis complete';say('Analysis complete. Review the evidence before changing training selections.','success');render();
 });
 remove.onclick=()=>{if(!confirm('Remove cached Aurora 100M model and processing runtime files? Dataset images and review decisions are unchanged.'))return;operation(async()=>{await clearModelCache();await clearTextCache();textReady=false;textError='';cached=null;manifest=null;progress.hidden=true;analysisProgress.hidden=true;actual=null;assetError='';$('la-download-label').textContent='';say('Local 100M model and runtime cache cleared.','success')})};
 stop.onclick=()=>{say('Cancelling…','warning');stop.disabled=true;controller?.abort()};
 importer.onchange=async e=>{const file=e.target.files?.[0];e.target.value='';if(!file||isBusy())return;const token=++generation;try{if(file.size>50*1024*1024)throw Error('Report exceeds 50 MiB.');const next=JSON.parse(await file.text());if(token!==generation||isBusy())return;const matches=matchAnalysis(next,getRows());if(!matches.length)throw Error('No exact image and caption hash matches.');report=next;imported=true;reportVersion++;signature='';say('Imported '+matches.length+' matching research records. No new analysis performed.','success');render();renderApp()}catch(e){say(String(e?.message??e),'error')}};
 exporter.onclick=()=>{if(report&&!isBusy())save({...report,review_exported_utc:new Date().toISOString(),review_decisions:currentMatches().map(({row})=>({image:row.path,sha256:row.imageHash,caption_sha256:row.captionHash,decision:row.decision}))},'preflight-analysis-evidence.json').catch(e=>say(e.message,'error'))};
 $('la-view').onclick=openResults;
 $('la-reset-filters').onclick=()=>{group.value=color.value=manual.value='all';search.value='';sort.value='negative';render()};
 for(const control of [method,conditioning,mode,device,group,color,sort,manual])control.onchange=()=>{const key=control===method?'method':control===conditioning?'conditioning':control===mode?'mode':control===device?'device':null;if(key)setPref(key,control.value);render()};
 research.onchange=render;
 search.oninput=render;
 probeGPU().then(v=>{gpu=v;render()});
 render();
 return {render,reset(){generation++;reportVersion++;report=null;imported=false;signature='';render()},get count(){return currentMatches().length},get finished(){return completeCurrent(currentMatches())}};
}
