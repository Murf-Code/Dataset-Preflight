// Soft, conservative two-way splits, confirmed on independent gradient draws.
import {rng} from './probe-math.js';
export const thresholds=k=>k===2?[.15,.20]:k===3?[.25,.35]:k===4?[.35,.55]:k===5?[.45,.70]:[Math.min(.95,.45+.05*(k-5)),Math.min(.95,.70+.05*(k-5))];
export function normalize(a){let n=0;for(const x of a)n+=x*x;n=Math.sqrt(n);return Float32Array.from(a,x=>n?x/n:0)}
const dot=(a,b)=>{let v=0;for(let i=0;i<a.length;i++)v+=a[i]*b[i];return v};
function centroid(v,ids){const sum=new Float32Array(v[0].length);for(const i of ids)for(let j=0;j<sum.length;j++)sum[j]+=v[i][j];return normalize(sum)}
function split(v,ids){
 if(ids.length<6)return null;
 // Farthest deterministic seeds, then spherical 2-means.
 const center=centroid(v,ids),a=ids.reduce((p,i)=>dot(v[i],center)<dot(v[p],center)?i:p,ids[0]),b=ids.reduce((p,i)=>dot(v[i],v[a])<dot(v[p],v[a])?i:p,ids[0]);
 let x=v[a],y=v[b],last='',groups;
 for(let n=0;n<20;n++){groups=[[],[]];for(const i of ids)groups[dot(v[i],x)>=dot(v[i],y)?0:1].push(i);
  if(groups.some(g=>g.length<3))return null;const sig=groups[0].join(',');if(sig===last)break;last=sig;x=centroid(v,groups[0]);y=centroid(v,groups[1]);
 }return groups;
}
function gap(v,groups){let within=0,n=0,across=0,m=0;for(const g of groups)for(let a=0;a<g.length;a++)for(let b=a+1;b<g.length;b++){within+=dot(v[g[a]],v[g[b]]);n++}for(const a of groups[0])for(const b of groups[1]){across+=dot(v[a],v[b]);m++}return within/n-across/m}
const pairs=n=>n*(n-1)/2;
export function ari(a,b){
 if(!b)return -1;const n=a.flat().length,row=a.map(g=>pairs(g.length)).reduce((x,y)=>x+y,0),col=b.map(g=>pairs(g.length)).reduce((x,y)=>x+y,0);
 let sum=0;for(const g of a)for(const h of b){const set=new Set(h);sum+=pairs(g.filter(i=>set.has(i)).length)}
 const expected=row*col/pairs(n),max=(row+col)/2;return max===expected?0:(sum-expected)/(max-expected);
}
export function conservativeGroups(a,b,max=8){
 const groups=[a.map((_,i)=>i)],decisions=[];
 while(groups.length<max){
  const k=groups.length+1,[minGap,minARI]=thresholds(k),options=groups.flatMap((ids,index)=>{
   const proposal=split(a,ids);if(!proposal)return [];
   const discovery=gap(a,proposal),confirmation=gap(b,proposal),stability=ari(proposal,split(b,ids));
   return [{index,proposal,discovery,confirmation,stability,accepted:discovery>=minGap&&confirmation>=minGap&&stability>=minARI}];
  }).sort((x,y)=>y.confirmation-x.confirmation);
  const best=options.find(o=>o.accepted)??options[0];if(!best)break;
  decisions.push({k,child_sizes:best.proposal.map(x=>x.length),discovery:best.discovery,confirmation:best.confirmation,stability:best.stability,required_gap:minGap,required_ari:minARI,accepted:best.accepted});
  if(!best.accepted)break;groups.splice(best.index,1,...best.proposal);
 }
 const labels=Array(a.length);groups.forEach((g,i)=>g.forEach(j=>labels[j]=i+1));return {labels,groups,decisions};
}
export function foldsFor(rows,groups){
 const folds=Array(rows.length),seen=new Map(),random=rng(42);
 for(const members of groups){const shuffled=[...members];for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]]}
  shuffled.forEach((i,j)=>{const hash=rows[i].imageHash;const fold=seen.get(hash)??j%5;seen.set(hash,fold);folds[i]=fold});
 }return folds;
}
