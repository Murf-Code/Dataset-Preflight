import {captionFrequencies} from './aurora100-runtime.js';
import {outputGradient,unit,scoreBank,fence,verdict} from './aurora100-influence-math.js';
import {spearman} from './probe-fizgig-comparison.js';
export const INFLUENCE_METHOD='frozen-influence-v1';
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const SEEDS=[130001,230003,330007,430009];
export function influencePlan(mode){return {timesteps:[.5,.7],drawsPerTimestep:mode==='deep'?2:1,banks:4}}
function seedFor(hash,b,t,r){let x=(SEEDS[b]^Number.parseInt(hash.slice(0,8),16)^Math.imul(t+1,0x9e3779b9)^Math.imul(r+1,0x85ebca6b))>>>0;return x}
export async function analyzeInfluence({rows,engine,mode='quick',conditioning='captions',signal,progress=()=>{}}){
 if(!engine.influence)throw Error('Frozen Influence requires the version 2 Aurora model package. Refresh model availability and retry.');
 if(!['captions','null'].includes(conditioning))throw Error('Invalid conditioning mode');
 if(conditioning==='null'&&!engine.nullContext)throw Error('Learned null context unavailable');
 const started=performance.now(),{timesteps,drawsPerTimestep}=influencePlan(mode),unique=new Map();
 for(const row of rows){if(row.error||row.decision==='poor')continue;const key=row.imageHash+'\0'+row.captionHash;if(!unique.has(key)||row.decision==='keep')unique.set(key,row)}
 rows=[...unique.values()].sort((a,b)=>a.path.localeCompare(b.path)||a.imageHash.localeCompare(b.imageHash)||a.captionHash.localeCompare(b.captionHash));
 const hashes=rows.map(r=>r.imageHash),n=rows.length;if(new Set(hashes).size<10)throw Error('Frozen Influence needs at least ten distinct image hashes.');
 const calls={encode:0,text:0,denoiser:0,optimizer:0},encoded=[],freq=captionFrequencies(rows),total=n*4*timesteps.length*drawsPerTimestep;
 const phase=(phase,n,total,detail)=>progress({phase,n,total,detail,calls:{...calls}});
 // Encoding kept local. Shared learned null is exact upstream context, not an empty caption.
 for(let i=0;i<n;i++){signal.throwIfAborted();phase('Encoding images and captions',i,n,rows[i].path);const z=await engine.encodeImage(rows[i].file);calls.encode++;let text=engine.nullContext;if(conditioning==='captions'){text=await engine.encodeText(rows[i].caption,freq);calls.text++}encoded.push({z,text})}
 await engine.finishEncoding?.();
 async function bank(b){
  const out=[];
  for(let i=0;i<n;i++){
   const gradient=new Float64Array(65536),feature=new Float64Array(512),loss=[];
   for(let t=0;t<timesteps.length;t++)for(let r=0;r<drawsPerTimestep;r++){
    signal.throwIfAborted();phase('Frozen model measurements',calls.denoiser,total,'Bank '+(b+1)+'/4 · '+rows[i].path);
    const {features,residual,block12}=await engine.predict(encoded[i].z,encoded[i].text,timesteps[t],seedFor(hashes[i],b,t,r));calls.denoiser++;
    if(block12?.length!==512)throw Error('Missing pooled block-12 features');
    const g=outputGradient(features,residual),f=unit(block12);let l=0;
    for(let j=0;j<g.length;j++)gradient[j]+=g[j];for(let j=0;j<f.length;j++)feature[j]+=f[j];for(const x of residual)l+=x*x;
    loss.push(l/residual.length);
   }
   out.push({gradient:Float32Array.from(gradient,x=>x/loss.length),feature:unit(feature),loss:mean(loss)});
  }return out;
 }
 // Limit memory to two banks at once. The four seeds are disjoint across candidate/reference roles.
 const results=[];
 for(let b=0;b<4;b+=2){const candidate=await bank(b),reference=await bank(b+1);phase('Comparing independent references',0,n,'Reference comparison '+(b/2+1)+'/2');results.push(scoreBank(candidate,reference,hashes,(i,total)=>phase('Comparing independent references',i,total,'Comparison '+(b/2+1)+'/2'),signal))}
 // Calibrated cutoffs from small native pilots are not transferable to arbitrary datasets.
 // Use a conservative descriptive lower outlier fence; never force a fixed quota.
 const reps=hashes.map((h,i)=>hashes.indexOf(h)===i?i:-1).filter(i=>i>=0);
 const first=results[0],second=results[1],fa=fence(reps.map(i=>first[i].score)),fb=fence(reps.map(i=>second[i].score));
 const rho=spearman(reps.map(i=>first[i].score),reps.map(i=>second[i].score)),stable=rho!==null&&rho>=.5;
 const report={schema:'preflight-local-analysis-v1',method:INFLUENCE_METHOD,complete:true,model:'AuroraIMG2-100M',mode,conditioning,backend:engine.backend,backend_detail:engine.backend_detail,fallback:engine.fallback??null,backend_self_test:engine.selfTest??null,calls,groups:[{group:1,count:n,keep:rows.filter(r=>r.decision==='keep').length}],protocol:{model:'AuroraIMG2-100M',method:INFLUENCE_METHOD,training:'None; frozen model, full output-gradient cosine only',conditioning:conditioning==='null'?'Learned null context (visual-only diagnostic)':'Existing frequency-prioritized captions',timesteps,draws_per_timestep_per_bank:drawsPerTimestep,noise_banks:SEEDS,candidate_reference_pairs:[[0,1],[2,3]],reference:'Automatic, leave-one-exact-image-hash-out, top 75% by median pooled block-12 similarity within other distinct images; reference gradients use independent noise. No manual labels used. Exact duplicate images count once. Near duplicates require manual review.',scoring:'Two independent cosine scores. Red only below Q1 - 1.5 IQR in both banks; green positive and not below either fence. All uncertain if rank agreement below 0.5, absent, or score spread too small. Provisional descriptive cutoffs, not calibrated harm probabilities.',limits:'Experimental transfer of native CPU pilot to browser. No forced groups, no automatic removal, no caption rewrites. Majority references can fail on high contamination or valid minority styles. Cannot infer user intent or predict actual LoRA harm. Keep is protected manual review, not a reference label.'},reference_summary:{distinct_images:reps.length,bank_spearman:rho,rank_gate_passed:stable,lower_fences:[fa,fb]},records:[]};
 for(let i=0;i<n;i++){const r=rows[i],a=first[i],b=second[i],x=encoded[i].text,sa=a.score,sb=b.score,valid=Number.isFinite(sa)&&Number.isFinite(sb);report.records.push({image:r.path,sha256:r.imageHash,caption_sha256:r.captionHash,group:1,method:INFLUENCE_METHOD,...verdict(sa,sb,fa,fb,stable),mean_cosine:valid?(sa+sb)/2:null,bank_scores:[sa,sb],reference_counts:[a.reference_count,b.reference_count],reference_indices:[a.reference_indices,b.reference_indices],...(n<=400?{reference_images:[a,b].map(v=>v.reference_indices.map(j=>rows[j].imageHash))}:{}),mean_frozen_loss:mean([a.mean_loss,b.mean_loss]),manual_keep:r.decision==='keep',...(conditioning==='captions'?{caption_tokens:x.original_tokens,retained_tags:x.retained_tags,total_tags:x.total_tags}:{})})}
 report.wall_ms=Math.round(performance.now()-started);report.finished_utc=new Date().toISOString();phase('Analysis complete',total,total,'All eligible images assessed · zero optimizer updates');return report;
}
