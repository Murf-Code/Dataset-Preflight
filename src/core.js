import {isPoor} from './review.js';
export const SCHEMA='preflight-manifest-v1';
export const pathOf=f=>f.webkitRelativePath||f.name;
export const stem=p=>p.replace(/\.[^/.]+$/,'');
export async function sha(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')}
export function pairFiles(files){const images=[],caps=new Map(),paths=new Set(),stems=new Set();for(const f of files){const p=pathOf(f);if(paths.has(p.toLowerCase()))throw Error('Duplicate path: '+p);paths.add(p.toLowerCase());if(/\.(bmp|gif|avif)$/i.test(p))throw Error("Unsupported image for Civitai ZIP: "+p+". Convert to PNG, JPEG or WebP before import.");if(/\.(png|jpe?g|webp)$/i.test(p)){const k=stem(p).toLowerCase();if(stems.has(k))throw Error("Ambiguous image/caption stem: "+p);stems.add(k);images.push(f);}else if(/\.txt$/i.test(p)){if(caps.has(stem(p).toLowerCase()))throw Error('Ambiguous caption: '+p);caps.set(stem(p).toLowerCase(),f)}}return images.sort((a,b)=>pathOf(a).localeCompare(pathOf(b))).map(f=>({file:f,captionFile:caps.get(stem(pathOf(f)).toLowerCase())||null,path:pathOf(f)}))}
// Metrics are computed on a downsampled local preview, not a learned quality score.
export function pixelStats(data,w,h){
 if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||data.length!==4*w*h)throw Error('Invalid pixel buffer');
 const lum=new Float64Array(w*h);let sum=0,sq=0,opaque=0,visible=0,dark=0,bright=0,chroma=0,visibleSum=0,visibleSq=0;
 for(let i=0;i<lum.length;i++){const a=data[4*i+3]/255,r=data[4*i],g=data[4*i+1],b=data[4*i+2],raw=.2126*r+.7152*g+.0722*b,v=raw*a+127*(1-a);lum[i]=v;sum+=v;sq+=v*v;opaque+=a;if(a>=.95){visible++;visibleSum+=raw;visibleSq+=raw*raw;if(raw<=5)dark++;if(raw>=250)bright++;chroma+=Math.max(r,g,b)-Math.min(r,g,b)}}
 let edge=0,n=0;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x,d=4*lum[i]-lum[i-1]-lum[i+1]-lum[i-w]-lum[i+w];edge+=d*d;n++}
 return {contrast:Math.sqrt(Math.max(0,sq/lum.length-(sum/lum.length)**2)),edgeEnergy:n?edge/n:0,alphaCoverage:opaque/lum.length,localPixelsVersion:1,opaquePixelFraction:visible/lum.length,meanLuminance:visible?visibleSum/visible:null,opaqueContrast:visible?Math.sqrt(Math.max(0,visibleSq/visible-(visibleSum/visible)**2)):null,nearBlackFraction:visible?dark/visible:null,nearWhiteFraction:visible?bright/visible:null,meanChroma:visible?chroma/visible:null}
}
export function localPixelFlags(r){
 if(r.localPixelsVersion!==1)return [];
 const flags=[];
 if(r.alphaCoverage<.01)flags.push('Almost fully transparent — inspect');
 if(r.opaquePixelFraction>=.95){
  if(r.nearBlackFraction>=.99)flags.push('Almost entirely black — inspect');
  else if(r.nearWhiteFraction>=.99)flags.push('Almost entirely white — inspect');
  else if(r.opaqueContrast<=1&&r.meanChroma<=1&&r.edgeEnergy<=1)flags.push('Nearly uniform grayscale image — inspect');
 }
 return flags;
}
export function manifest(rows){return {schema:SCHEMA,items:rows.map(({id,path,imageHash,captionHash,caption,width,height})=>({id,path,imageHash,captionHash,caption,width,height}))}}
export function validateRatings(bundle,rows){if(bundle?.schema!=='preflight-ratings-v1'||typeof bundle.source!=='string'||!bundle.source.trim()||!Array.isArray(bundle.items))throw Error('Invalid ratings bundle');const map=new Map(rows.map(r=>[r.id,r]));const scores=new Map();for(const s of bundle.items){const r=map.get(s.id);if(!r||s.imageHash!==r.imageHash||s.captionHash!==r.captionHash)throw Error('Rating does not match current image/caption: '+s.id);if(scores.has(s.id)||typeof s.rating!=='number'||!Number.isFinite(s.rating))throw Error('Invalid or duplicate rating: '+s.id);scores.set(s.id,s.rating)}if(scores.size!==rows.length)throw Error('Ratings must cover the entire dataset');return scores}
export function csvToBundle(csv,m,source){if(m?.schema!==SCHEMA||!Array.isArray(m.items))throw Error('Invalid reference manifest');const lines=csv.trim().split(/\r?\n/);if(lines.shift()?.replace(/^\uFEFF/,'').trim()!=='id,rating')throw Error('Expected id,rating header');const byId=new Map(m.items.map(r=>[r.id,r]));const items=lines.filter(l=>l.trim()).map(l=>{const p=l.split(',');if(p.length!==2||!p[1].trim())throw Error('Invalid CSV row');const id=p[0].trim().replace(/^"|"$/g,''),r=byId.get(id);if(!r)throw Error('Unknown rating id: '+id);return {id,imageHash:r.imageHash,captionHash:r.captionHash,rating:Number(p[1])}});return {schema:'preflight-ratings-v1',source,items}}
function rng(seed){let s=seed>>>0;return ()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return (s+.5)/4294967296}}
export function select(rows,{mode='random',percent=80,seed=42,center=60,spread=25}={}){if(!Number.isFinite(percent)||percent<0||percent>100||!Number.isFinite(center)||center<0||center>100||!Number.isFinite(spread)||spread<=0||!Number.isInteger(seed))throw Error('Invalid selection settings');if(!['random','rating'].includes(mode))throw Error('Unknown selection mode');const locked=rows.filter(r=>r.decision==='keep'),available=rows.filter(r=>!isPoor(r)&&r.decision!=='keep'&&!r.error);const target=Math.round(rows.length*percent/100);const count=Math.max(0,Math.min(available.length,target-locked.length));const rand=rng(seed);let pool=available.map(r=>({r,weight:1}));if(mode==='rating'){if(rows.some(r=>!Number.isFinite(r.rating)))throw Error('Import complete reference ratings first');const sorted=[...rows].sort((a,b)=>a.rating-b.rating||a.id.localeCompare(b.id));const ranks=new Map();for(let i=0;i<sorted.length;){let j=i+1;while(j<sorted.length&&sorted[j].rating===sorted[i].rating)j++;const rank=sorted.length===1?50:100*(i+j-1)/2/(sorted.length-1);for(let k=i;k<j;k++)ranks.set(sorted[k].id,rank);i=j}pool=pool.map(({r})=>({r,weight:Math.max(1e-12,Math.exp(-.5*((ranks.get(r.id)-center)/spread)**2))}))}const ranked=pool.map(({r,weight})=>({r,key:-Math.log(rand())/weight})).sort((a,b)=>a.key-b.key);return new Set([...locked,...ranked.slice(0,count).map(x=>x.r)].map(r=>r.id))}
