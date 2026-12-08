// Wider gradient sketch, with per-draw normalization and coarse timestep centering.
// Keep discovery and confirmation banks separate; no cross-bank fitted statistics.
import {normalize} from './aurora100-groups.js';
const BINS=8,DIM=128*16;
export class GradientBank{
 constructor(n){this.rows=Array.from({length:n},()=>new Float64Array(DIM));this.hist=Array.from({length:n},()=>new Uint16Array(BINS));this.sums=Array.from({length:BINS},()=>new Float64Array(DIM));this.counts=new Uint32Array(BINS)}
 add(i,t,g){if(g.length!==DIM)throw Error('Unexpected wide gradient');const v=normalize(g),b=Math.min(BINS-1,Math.max(0,Math.floor(t*BINS)));this.hist[i][b]++;this.counts[b]++;for(let j=0;j<DIM;j++){this.rows[i][j]+=v[j];this.sums[b][j]+=v[j]}}
 finish(){return this.rows.map((row,i)=>{
  const adjusted=Float64Array.from(row);
  // Leave the image's own contributions in the cohort means, as all images
  // are transformed identically. Sparse bins are left uncentered.
  for(let b=0;b<BINS;b++)if(this.counts[b]>=10){const weight=this.hist[i][b]/this.counts[b];for(let j=0;j<DIM;j++)adjusted[j]-=weight*this.sums[b][j]}
  return normalize(adjusted);
 })}
}
