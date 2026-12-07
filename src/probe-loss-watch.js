// Fizgig PerImageLossWatch numerical port, source fizgig-wip 926d50f8, loss_logger.py.
export const BUCKETS=40;
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
const slope=(xs,ys)=>{const x=avg(xs),y=avg(ys),d=xs.reduce((s,v)=>s+(v-x)**2,0);return d?xs.reduce((s,v,i)=>s+(v-x)*(ys[i]-y),0)/d:0};
export class LossWatch{
 constructor(){this.records=[];this.sums=Array(BUCKETS).fill(0);this.counts=Array(BUCKETS).fill(0);this.epochs=new Set();this.state=new Map();this.latest=Object.create(null)}
 observe(key,epoch,t,loss){if(!Number.isFinite(loss)||!Number.isFinite(t)||!Number.isInteger(epoch)||epoch<1)throw Error('Invalid loss observation');const b=Math.min(BUCKETS-1,Math.max(0,Math.floor(t*BUCKETS)));this.records.push({key,epoch,b,loss});this.sums[b]+=loss;this.counts[b]++;this.epochs.add(epoch)}
 multiplier(key){return this.latest[key]?.multiplier??1}
 boundary(epoch){
  if(this.epochs.size<2)return {};
  const means=this.sums.map((v,i)=>this.counts[i]?v/this.counts[i]:0),group=new Map();
  for(const r of this.records){if(!group.has(r.key))group.set(r.key,new Map());const m=group.get(r.key);if(!m.has(r.epoch))m.set(r.epoch,[]);m.get(r.epoch).push(r.loss-means[r.b])}
  const stats=Object.create(null);
  for(const [key,m] of group){const epochs=[...m.keys()].sort((a,b)=>a-b),series=epochs.map(e=>avg(m.get(e))),tw=Math.min(8,series.length-series.length%2);let first=0,last=0,se=0;
   if(tw>=4){const a=series.slice(-tw,-tw/2),b=series.slice(-tw/2),n=tw/2;first=avg(a);last=avg(b);se=Math.sqrt(2*(a.reduce((s,v)=>s+(v-first)**2,0)+b.reduce((s,v)=>s+(v-last)**2,0))/Math.max(tw-2,1)/n)}
   const baseline=avg(series.slice(0,3));stats[key]={mean_residual:avg(series.slice(-5)),slope:slope(epochs.slice(-5),series.slice(-5)),first,last,se,trend_epochs:tw,baseline,total_drop:tw>=4?baseline-last:0,epochs:series.length}}
  const ordered=Object.values(stats).map(s=>s.mean_residual).sort((a,b)=>a-b),n=ordered.length,at=q=>ordered[Math.floor(q*(n-1))],hi=at(.66),lo=at(.33),med=ordered[Math.floor(n/2)],iqr=at(.75)-at(.25),ext=Math.max(med+1.5*iqr,hi),wild=Math.max(med+3*iqr,hi);
  for(const [key,s] of Object.entries(stats)){let q=this.state.get(key);if(!q){q={stuck:0,clear:0,suspect:0,exhaust:0,tenure:0,confirmed:false,healthy:0,improve:0};this.state.set(key,q)}
   const improving=s.trend_epochs>=4&&s.first-s.last>=Math.max(.12*Math.max(s.first,0),.02,s.se),good=s.trend_epochs>=4&&s.baseline>0&&s.total_drop>=Math.max(.3*s.baseline,.04);
   q.improve=improving?q.improve+1:0;if(s.mean_residual<hi||good)q.healthy++;
   const vote=s.trend_epochs>=4&&s.mean_residual>=ext&&s.mean_residual>s.se&&s.last>0&&!improving&&!good;
   if(q.confirmed){q.tenure++;q.clear=vote?0:q.clear+1;if(q.clear>=3){q.confirmed=false;q.clear=0;q.stuck=0}}
   else{q.stuck=vote?q.stuck+1:0;if(q.stuck>=2){q.confirmed=true;q.clear=0;q.tenure++}}
   const extreme=s.mean_residual>=ext&&!improving&&!good&&(s.trend_epochs<4||s.mean_residual>s.se);q.suspect=extreme?q.suspect+1:0;
   const suspect=!q.confirmed&&(q.suspect>=2||(q.suspect>=1&&s.mean_residual>=wild));
   q.exhaust=good&&!improving&&s.last>0?q.exhaust+1:0;
   let verdict='mid',multiplier=1;
   if(q.confirmed){verdict='stuck';multiplier=Math.max(.25,.5*.5**Math.floor((q.tenure-1)/2))}
   else if(suspect){verdict='suspect';multiplier=.7}
   else if(q.exhaust>=2){verdict='exhausted';multiplier=.6}
   else if(vote)verdict='watch';
   else if(s.mean_residual>=hi)verdict='learning';
   else if(s.mean_residual<=lo&&this.epochs.size>=3){verdict='easy';multiplier=1.1}
   Object.assign(s,{verdict,multiplier,improving,good_run:good,stuck_vote:vote,stuck_votes:q.stuck,release_votes:q.confirmed?q.clear:0,stuck_epochs:q.tenure,healthy_epochs:q.healthy,improving_streak:q.improve,outlier_fence:ext,high_threshold:hi,low_threshold:lo})
  }
  this.latest=stats;return stats
 }
}
