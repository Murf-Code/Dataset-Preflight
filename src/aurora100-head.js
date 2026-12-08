// Configurable rank-4 or rank-16 output head; same 512 input features and 128 channels as the 100M pilot.
import {gaussian} from './probe-math.js';
const F=512,C=128,P=256,N=C*P;
export function head(seed,R=4){if(![4,16].includes(R))throw Error('Unsupported output head rank');const a=gaussian(seed,F*R);for(let i=0;i<a.length;i++)a[i]*=.02;const b=new Float32Array(C*R);return {rank:R,a,b,ma:new Float32Array(a.length),va:new Float32Array(a.length),mb:new Float32Array(b.length),vb:new Float32Array(b.length),step:0}}
export function cloneHead(w){return Object.fromEntries(Object.entries(w).map(([k,v])=>[k,typeof v==='number'?v:v.slice()]))}
export function lossGradient(s,w,gradient=false){
 const R=w.rank??4,{features:h,residual:e}=s;if(h.length!==P*F||e.length!==N)throw Error('Unexpected head input shape');
 const ga=gradient?new Float32Array(F*R):null,gb=gradient?new Float32Array(C*R):null;
 let sum=0;const v=new Float64Array(R),dv=new Float64Array(R);
 for(let p=0;p<P;p++){
  v.fill(0);dv.fill(0);for(let f=0;f<F;f++){const x=h[p*F+f],i=f*R;for(let j=0;j<R;j++)v[j]+=x*w.a[i+j]}
  for(let c=0;c<C;c++){let y=e[c*P+p];const i=c*R;for(let j=0;j<R;j++)y+=v[j]*w.b[i+j];sum+=y*y;
   if(gradient){const g=2*y/N;for(let j=0;j<R;j++){gb[i+j]+=g*v[j];dv[j]+=g*w.b[i+j]}}}
  if(gradient)for(let f=0;f<F;f++){const x=h[p*F+f];for(let j=0;j<R;j++)ga[f*R+j]+=dv[j]*x}
 }
 if(!Number.isFinite(sum))throw Error('Nonfinite head loss');
 return {loss:sum/N,ga,gb};
}
export function frozenLoss(s){let sum=0;for(const x of s.residual)sum+=x*x;if(!Number.isFinite(sum))throw Error('Nonfinite frozen loss');return sum/N}
export function update(w,g,lr=.001){
 let norm=0;for(const arr of [g?.ga,g?.gb])if(arr)for(const x of arr)norm+=x*x;
 if(!Number.isFinite(norm))throw Error('Nonfinite gradient');
 const scale=Math.min(1,1/Math.max(Math.sqrt(norm),1e-12)),t=++w.step,c1=1-.9**t,c2=1-.999**t;
 for(const [k,m,v,arr] of [['a','ma','va',g?.ga],['b','mb','vb',g?.gb]])for(let i=0;i<w[k].length;i++){
  const x=(arr?.[i]??0)*scale;w[m][i]=.9*w[m][i]+.1*x;w[v][i]=.999*w[v][i]+.001*x*x;
  w[k][i]-=lr*(w[m][i]/c1)/(Math.sqrt(w[v][i]/c2)+1e-8);if(!Number.isFinite(w[k][i]))throw Error('Nonfinite adapter weight');
 }
 return w;
}
export const train=(w,s)=>update(w,lossGradient(s,w,true));
export const meanLoss=(samples,w)=>samples.reduce((v,s)=>v+lossGradient(s,w).loss,0)/samples.length;
