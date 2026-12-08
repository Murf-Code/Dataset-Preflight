// DB text-region approximation: 8-connected components, convex hull, minimum area
// rectangle, probability mean, DB expansion, union of clipped text rectangles.
// Coverage is region area, not glyph ink. Browser parity needs validation.
export const TEXT_CUTOFF=.12;
export function textTier(coverage){return !Number.isFinite(coverage)||coverage<0||coverage>1?'unavailable':coverage>=TEXT_CUTOFF?'red':coverage>=.05?'orange':coverage>=.02?'yellow':'green'}
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function hull(points){points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const half=p=>{const h=[];for(const x of p){while(h.length>=2&&cross(h.at(-2),h.at(-1),x)<=0)h.pop();h.push(x)}return h};return [...half(points).slice(0,-1),...half(points.reverse()).slice(0,-1)]}
function rectangle(points){let best;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(!len)continue;const c=dx/len,s=dy/len;let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const [x,y] of points){const u=c*x+s*y,v=-s*x+c*y;x0=Math.min(x0,u);x1=Math.max(x1,u);y0=Math.min(y0,v);y1=Math.max(y1,v)}const area=(x1-x0)*(y1-y0);if(!best||area<best.area)best={c,s,x0,x1,y0,y1,area}}return best}
function corners(r,d=0){const {c,s,x0,x1,y0,y1}=r;return [[x0-d,y0-d],[x1+d,y0-d],[x1+d,y1+d],[x0-d,y1+d]].map(([u,v])=>[c*u-s*v,s*u+c*v])}
function pixels(r,w,h,d,fn){const q=corners(r,d),minX=Math.max(0,Math.floor(Math.min(...q.map(p=>p[0])))),maxX=Math.min(w-1,Math.ceil(Math.max(...q.map(p=>p[0])))),minY=Math.max(0,Math.floor(Math.min(...q.map(p=>p[1])))),maxY=Math.min(h-1,Math.ceil(Math.max(...q.map(p=>p[1]))));for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){const u=r.c*x+r.s*y,v=-r.s*x+r.c*y;if(u>=r.x0-d-.00001&&u<=r.x1+d+.00001&&v>=r.y0-d-.00001&&v<=r.y1+d+.00001)fn(y*w+x)}}
export function textRegions(p,w,h){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||p.length!==w*h||!p.every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw Error('Invalid text probability map');
 const seen=new Uint8Array(p.length),mask=new Uint8Array(p.length),queue=new Int32Array(p.length),regions=[];
 for(let i=0;i<p.length;i++){if(seen[i]||p[i]<=.3)continue;let head=0,tail=1;queue[0]=i;seen[i]=1;const boundary=[];
  while(head<tail){const k=queue[head++],x=k%w,y=Math.floor(k/w);let edge=false;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const xx=x+dx,yy=y+dy;if(xx<0||xx>=w||yy<0||yy>=h){edge=true;continue}const j=yy*w+xx;if(p[j]<=.3){edge=true;continue}if(!seen[j]){seen[j]=1;queue[tail++]=j}}if(edge)boundary.push([x,y])}
  if(boundary.length<4)continue;const r=rectangle(hull(boundary));if(!r)continue;const rw=r.x1-r.x0,rh=r.y1-r.y0;if(Math.min(rw,rh)<3)continue;let sum=0,n=0;pixels(r,w,h,0,j=>{sum+=p[j];n++});if(!n||sum/n<.6)continue;
  const d=1.5*r.area/(2*(rw+rh));if(Math.min(rw,rh)+2*d<5)continue;
  pixels(r,w,h,d,j=>{mask[j]=1});regions.push({score:sum/n,polygon:corners(r,d).map(([x,y])=>[Math.max(0,Math.min(1,x/w)),Math.max(0,Math.min(1,y/h))])});
 }
 let count=0;for(const v of mask)count+=v;return {coverage:count/mask.length,regions};
}
const key=r=>r.imageHash+'\0'+r.captionHash;
export function routeText(rows,evidence){
 const protectedHashes=new Set(rows.filter(r=>r.decision==='keep').map(r=>r.imageHash)),scan=[],skipped=new Map();
 for(const r of rows){const e=evidence[r.imageHash];if(textTier(e?.coverage)==='red'&&!protectedHashes.has(r.imageHash)){if(!skipped.has(key(r)))skipped.set(key(r),r)}else scan.push(r)}
 return {scan,skipped:[...skipped.values()]};
}
export function combineTextReport(report,rows,evidence,meta,method){
 const {scan,skipped}=routeText(rows,evidence);
 const fallback=new Map();for(const r of scan)if(!fallback.has(key(r))||r.decision==='keep')fallback.set(key(r),r);
 const make=(r,status,code,reason)=>({image:r.path,sha256:r.imageHash,caption_sha256:r.captionHash,group:1,method,status,evidence:code,reason,manual_keep:r.decision==='keep',diffusion_skipped:true,text_screen:evidence[r.imageHash]??null});
 // Keep diffusion records in their original order: numeric reference indices refer to that order.
 const records=report?report.records.map(r=>({...r,text_screen:evidence[r.sha256]??null,diffusion_skipped:false})):[...fallback.values()].map(r=>make(r,'yellow','insufficient-diffusion-pool','Fewer than ten distinct images remained after text screening; diffusion was not run.'));
 records.push(...skipped.map(r=>make(r,'red','excessive-text','Excessive embedded text ('+(100*evidence[r.imageHash].coverage).toFixed(1)+'% region coverage). Diffusion skipped; review before removing.')));
 const text_screen={...meta,threshold:TEXT_CUTOFF,eligible:rows.length,skipped:skipped.length,skipped_rows:rows.length-scan.length,remaining:scan.length,distinct_remaining:new Set(scan.map(r=>r.imageHash)).size};
 return {...(report??{schema:'preflight-local-analysis-v1',method,complete:true,model:'AuroraIMG2-100M',mode:'quick',conditioning:'adaptive',calls:{encode:0,text:0,denoiser:0,optimizer:0},groups:[],reference_summary:{},protocol:{model:'AuroraIMG2-100M',limits:'Diffusion not run: insufficient remaining distinct images.'}}),records,text_screen,protocol:{...(report?.protocol??{model:'AuroraIMG2-100M'}),text_screen:'PP-OCRv5 Mobile first; 12% text-region coverage skips diffusion except protected Keep images. Experimental advisory; no removal. Unavailable measurements continue.'},wall_ms:(report?.wall_ms??0)+(meta.wall_ms??0)};
}
