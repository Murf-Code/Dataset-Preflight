// Experimental port of the contribution protocol to 100M. This is not a validated
// replacement for the historical 6M research runs. No selection quota or auto removal.
import {captionFrequencies} from './aurora100-runtime.js';
import {head,cloneHead,lossGradient,train,update,meanLoss} from './aurora100-head.js';
import {normalize,conservativeGroups,foldsFor} from './aurora100-groups.js';
import {rng,LEVELS} from './probe-math.js';
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const ident=r=>({image:r.path,sha256:r.imageHash,caption_sha256:r.captionHash});
const shuffle=(a,seed)=>{a=[...a];const random=rng(seed);for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const seedFor=(i,phase,seed,j)=>(Math.imul(i+1,0x9e3779b9)^Math.imul(phase+1,0x85ebca6b)^Math.imul(seed+1,0xc2b2ae35)^Math.imul(j+1,0x27d4eb2d))>>>0;
const EPS=1e-5;
export function classify(observations,confirmed=false){
 if(!observations.length)return {status:'yellow',reason:'Too few independent compatible validation peers.'};
 const delta=avg(observations.map(x=>x.delta)),sham=avg(observations.map(x=>x.vs_sham));
 const consistent=(field,sign)=>{
  if(observations.filter(x=>sign*x[field]>0).length<Math.ceil(.75*observations.length))return false;
  for(const key of ['seed','candidate_bank','eval_bank','pass'])for(const value of new Set(observations.map(x=>x[key])))
   if(sign*avg(observations.filter(x=>x[key]===value).map(x=>x[field]))<=EPS)return false;
  return true;
 };
 if(consistent('delta',1)&&consistent('vs_sham',1))return {status:'green',reason:'Positive contribution across independent comparisons.'};
 const passes=[...new Set(observations.map(x=>x.pass))];
 const red=delta<0&&sham<0&&(!confirmed||passes.length===2&&passes.every(p=>{const a=observations.filter(x=>x.pass===p);return avg(a.map(x=>x.delta))<0&&avg(a.map(x=>x.vs_sham))<0}));
 return {status:red?'red':'yellow',reason:red?'Negative average contribution against both controls; priority review, not proven harmful.':'Mixed or weak contribution evidence.'};
}
export async function analyze100({rows,engine,mode,signal,progress=()=>{}}){
 const started=performance.now(),deep=mode==='deep',coreEpochs=deep?4:2,groupDraws=deep?10:5,candidateDraws=5,evalDraws=deep?3:2;
 const unique=new Map();for(const r of rows){const k=r.imageHash+'\0'+r.captionHash;if(!unique.has(k)||r.decision==='keep')unique.set(k,r)}
 rows=[...unique.values()].sort((a,b)=>a.path.localeCompare(b.path));
 if(rows.length<10)throw Error('At least ten distinct image/caption pairs are needed for contribution analysis.');
 const report={schema:'preflight-local-analysis-v1',complete:false,model:'AuroraIMG2-100M',mode,backend:engine.backend,backend_detail:engine.backend_detail,fallback:engine.fallback??null,backend_self_test:engine.selfTest??null,started_utc:new Date().toISOString(),records:[],calls:{encode:0,text:0,denoiser:0,optimizer:0},protocol:{model:'AuroraIMG2-100M · mixed-storage research build',grouping:'Two independent frozen-head gradient banks; conservative confirmed spherical splits; grouping exposed all inputs',scoring:'Five disjoint candidate/validation/core folds; two initializations; isolated rank-4 AdamW candidate updates; checkpoint and momentum-only controls; capped validation peers (up to one Keep preference plus representative peers); exact duplicate hashes excluded from candidate peers',adaptive:'New candidate and validation draws for first-pass yellow/red only',limits:'Experimental 100M protocol, fewer draws than original 6M tests; not calibrated against Krea 2 inclusion effects; source and near-duplicate independence unverified; grouping is approximate',core_epochs:coreEpochs,group_draws_per_bank:groupDraws,candidate_draws_per_bank:candidateDraws,eval_draws_per_peer_bank:evalDraws}};
 const encoded=[],frequencies=captionFrequencies(rows),call=async(i,phase,seed,j,t)=>{
  signal.throwIfAborted();const e=encoded[i],s=await engine.predict(e.z,e.text,t,seedFor(i,phase,seed,j));report.calls.denoiser++;return s
 };
 const phase=(name,n,total,detail)=>progress({phase:name,n,total,detail,calls:{...report.calls}});
 for(let i=0;i<rows.length;i++){
  signal.throwIfAborted();phase('Encoding images and captions',i,rows.length,rows[i].path);
  const z=await engine.encodeImage(rows[i].file);report.calls.encode++;const text=await engine.encodeText(rows[i].caption,frequencies);report.calls.text++;encoded.push({z,text});
 }
 await engine.finishEncoding?.();
 const banks=[[],[]],groupHead=head(42);
 for(let i=0;i<rows.length;i++){
  phase('Discovering compatible groups',i,rows.length,rows[i].path);
  for(let bank=0;bank<2;bank++){const g=new Float32Array(512);
   for(let j=0;j<groupDraws;j++){const s=await call(i,10+bank,42,j,LEVELS[j%5]),v=lossGradient(s,groupHead,true).gb;for(let k=0;k<g.length;k++)g[k]+=v[k]}
   banks[bank].push(normalize(g))
  }
 }
 const grouping=conservativeGroups(...banks),folds=foldsFor(rows,grouping.groups);
 report.split_decisions=grouping.decisions;report.folds=[];report.groups=grouping.groups.map((g,i)=>({group:i+1,count:g.length,keep:g.filter(j=>rows[j].decision==='keep').length}));
 let completed=0;
 for(let fold=0;fold<5;fold++){
  const candidates=rows.map((_,i)=>i).filter(i=>folds[i]===fold),validation=rows.map((_,i)=>i).filter(i=>folds[i]===(fold+1)%5),core=rows.map((_,i)=>i).filter(i=>folds[i]!==fold&&folds[i]!==(fold+1)%5);
  if(!candidates.length)continue;
  report.folds.push({fold,core:core.map(i=>rows[i].path),validation:validation.map(i=>rows[i].path),candidates:candidates.map(i=>rows[i].path)});
  const records=new Map(candidates.map(i=>[i,{...ident(rows[i]),group:grouping.labels[i],fold,observations:[],caption_tokens:encoded[i].text.original_tokens,retained_tags:encoded[i].text.retained_tags,total_tags:encoded[i].text.total_tags,manual_keep:rows[i].decision==='keep'}]));
  // Fixed bounded evaluation set per group, same for all candidates in the fold.
  const peers=new Map();
  for(let group=1;group<=grouping.groups.length;group++){
   const seen=new Set(),pool=shuffle(validation.filter(i=>grouping.labels[i]===group),42+fold+group).filter(i=>{const h=rows[i].imageHash;if(seen.has(h))return false;seen.add(h);return true});
   const preferred=pool.find(i=>rows[i].decision==='keep'),rest=pool.filter(i=>i!==preferred);
   const selected=(preferred===undefined?rest:[preferred,...rest]).slice(0,deep?5:3);peers.set(group,selected);
  }
  const active=candidates.filter(i=>peers.get(grouping.labels[i]).length>=3&&core.length>=3);
  if(active.length){
   const checkpoints=[];
   for(const s of [42,43]){
    const w=head(s);
    for(let ep=0;ep<coreEpochs;ep++){const order=shuffle(core,s+ep+fold*100);
     for(let j=0;j<order.length;j++){phase('Training fresh reference adapters',completed,rows.length,'Fold '+(fold+1)+'/5 · seed '+s+' · epoch '+(ep+1)+'/'+coreEpochs+' · '+(j+1)+'/'+order.length);const i=order[j];train(w,await call(i,100+fold,s,ep,LEVELS[(i+ep)%5]));report.calls.optimizer++}
    }checkpoints.push({seed:s,w})
   }
   for(let pass=0;pass<2;pass++){
    const target=active.filter(i=>pass===0||records.get(i).first_status!=='green');if(!target.length)continue;
    const evals=new Map();
    for(const group of new Set(target.map(i=>grouping.labels[i]))){
     const data=[[],[]];for(let bank=0;bank<2;bank++)for(const i of peers.get(group))for(let j=0;j<evalDraws;j++)
      data[bank].push(await call(i,200+fold*10+pass*2+bank,42,j,LEVELS[(i+j+bank)%5]));
     evals.set(group,data)
    }
    for(const i of target){
     phase(pass?'Confirming uncertain images':'Measuring individual contribution',completed,rows.length,rows[i].path+' · fold '+(fold+1)+'/5');
     const record=records.get(i),data=evals.get(grouping.labels[i]);
     for(const {seed,w} of checkpoints){
      const baseline=data.map(b=>meanLoss(b,w)),sham=cloneHead(w);for(let j=0;j<candidateDraws;j++){update(sham,null);report.calls.optimizer++}
      const shamLoss=data.map(b=>meanLoss(b,sham));
      for(let bank=0;bank<2;bank++){
       const candidate=cloneHead(w);
       for(let j=0;j<candidateDraws;j++){train(candidate,await call(i,300+fold*10+pass*2+bank,seed,j,LEVELS[j%5]));report.calls.optimizer++}
       for(let ev=0;ev<2;ev++){const after=meanLoss(data[ev],candidate);record.observations.push({seed,candidate_bank:bank,eval_bank:ev,pass,delta:baseline[ev]-after,vs_sham:shamLoss[ev]-after,peers:peers.get(record.group).length})}
      }
     }
     if(pass===0){const classification=classify(record.observations);record.first_status=classification.status;record.first_mean_vs_sham=avg(record.observations.map(x=>x.vs_sham))}
    }
   }
  }
  for(const record of records.values()){const result=classify(record.observations,record.first_status!=='green');Object.assign(record,result,{mean_vs_sham:avg(record.observations.map(x=>x.vs_sham)),mean_broad_delta:avg(record.observations.map(x=>x.delta))});report.records.push(record);completed++}
  phase('Contribution assessment',completed,rows.length,'Fold '+(fold+1)+' complete');
 }
 report.complete=report.records.length===rows.length;report.wall_ms=Math.round(performance.now()-started);report.finished_utc=new Date().toISOString();return report;
}
