// Frozen output-projection gradient, directional compatibility, independent references.
// E is channel-major [128,256]; H is spatial-major [256,512].
// Accumulate in JS Number (FP64), store FP32. No training or covariance required.
export function outputGradient(features,residual,F=512,C=128,P=256){
 if(features.length!==P*F||residual.length!==C*P)throw Error('Unexpected output projection shape');
 const transposed=new Float32Array(F*P),g=new Float32Array(C*F),scale=2/(C*P);
 for(let p=0;p<P;p++)for(let f=0;f<F;f++)transposed[f*P+p]=features[p*F+f];
 for(let c=0;c<C;c++)for(let f=0;f<F;f++){
  let x=0;const u=c*P,v=f*P;
  for(let p=0;p<P;p++)x+=residual[u+p]*transposed[v+p];
  if(!Number.isFinite(x))throw Error('Nonfinite output gradient');g[c*F+f]=x*scale;
 }
 return g;
}
export const dot=(a,b)=>{if(a.length!==b.length)throw Error('Inconsistent vector shapes');let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s};
export const unit=a=>{const n=Math.sqrt(dot(a,a));if(!Number.isFinite(n))throw Error('Nonfinite diagnostic vector');return Float32Array.from(a,x=>n?x/n:0)};
export const cosine=(a,b)=>{const d=Math.sqrt(dot(a,a)*dot(b,b));return d?Math.max(-1,Math.min(1,dot(a,b)/d)):null};
export function quantile(a,p){if(!a.length)return null;const v=[...a].sort((x,y)=>x-y),k=(v.length-1)*p,i=Math.floor(k);return v[i]+(v[Math.min(i+1,v.length-1)]-v[i])*(k-i)}
export function fence(values){const a=values.filter(Number.isFinite),q1=quantile(a,.25),q3=quantile(a,.75);return a.length>=10&&q3-q1>1e-6?q1-1.5*(q3-q1):null}
export function selectReferences(features,hashes,i,similarities){
 // Exact duplicate images contribute at most once. Exclude all candidate hashes.
 const seen=new Set([hashes[i]]),pool=[];
 for(let j=0;j<hashes.length;j++)if(!seen.has(hashes[j])){seen.add(hashes[j]);pool.push(j)}
 if(pool.length<9)return [];
 const sim=similarities??features.map(a=>features.map(b=>dot(a,b)));
 const ranked=pool.map(j=>({j,m:quantile(pool.filter(k=>k!==j).map(k=>sim[j][k]),.5)}));
 ranked.sort((a,b)=>b.m-a.m||a.j-b.j);
 return ranked.slice(0,Math.max(3,Math.ceil(.75*pool.length))).map(x=>x.j);
}
export function scoreBank(candidate,reference,hashes,onProgress=()=>{},signal,withPeers=false){
 const n=hashes.length,features=candidate.map(x=>x.feature),sim=features.map(a=>Float32Array.from(features,b=>dot(a,b))),result=[],cache=new Map();
 const nearest = withPeers ? sim.map((scores,i) => {
  const seen = new Set([hashes[i]]);
  return Array.from(scores.keys()).sort((a,b)=>scores[b]-scores[a]||a-b).filter(j=>{
   if(seen.has(hashes[j]))return false;
   seen.add(hashes[j]);return true;
  }).slice(0,8);
 }) : null;
 for(let i=0;i<n;i++){
  signal?.throwIfAborted();const refs=selectReferences(features,hashes,i,sim),key=[...refs].sort((a,b)=>a-b).join(',');
  let center=cache.get(key);
  if(!center&&refs.length){const sum=new Float64Array(reference[0].gradient.length);for(const j of refs)for(let k=0;k<sum.length;k++)sum[k]+=reference[j].gradient[k];center=unit(sum);if(cache.size>=16)cache.delete(cache.keys().next().value);cache.set(key,center)}
  const score=center&&dot(center,center)>0?cosine(candidate[i].gradient,center):null;
  result.push({score,reference_indices:refs,reference_count:refs.length,mean_loss:candidate[i].loss});
  if (nearest) {
   const peers = nearest[i].filter(j => nearest[j].includes(i) && sim[i][j] > 0);
   let peerScore = null;
   if (peers.length >= 3) {
    const sum = new Float64Array(candidate[i].gradient.length);
    for (const j of peers) for(let k=0;k<sum.length;k++) sum[k] += reference[j].gradient[k];
    peerScore = cosine(candidate[i].gradient,sum);
   }
   Object.assign(result[i], {peers, peerScore});
  }
  onProgress(i+1,n);
 }
 return result;
}
export function verdict(a,b,fa,fb,stable){
 if(!Number.isFinite(a)||!Number.isFinite(b)||!stable||fa===null||fb===null)return {status:'yellow',reason:'Insufficient independent reference agreement or score spread; inspect manually.'};
 if(a<fa&&b<fb)return {status:'red',reason:'Unusually low directional compatibility in both independent reference comparisons. Priority review only; not proof of training harm.'};
 if(a>=fa&&b>=fb&&a>0&&b>0)return {status:'green',reason:'Positive directional compatibility in both comparisons. Not proof of image quality or training benefit.'};
 return {status:'yellow',reason:'Mixed, negative, or borderline directional evidence; no removal recommendation.'};
}
