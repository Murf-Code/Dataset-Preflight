// Adapted from the supplied TagBench dupe-match.ts (dHash + 4x4 color grid).
// SHA-256 is already computed by Preflight; failed decodes never enter visual matching.
export const isPoor=r=>r.decision==='poor'||r.decision==='exclude';
export const eligible=r=>!r.error&&!isPoor(r);
export function captionWords(c=''){return (c.trim().match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)||[]).length}
export function captionFlag(c='',min=3){const n=captionWords(c);return !n?'Missing caption':n<min?`Short caption (${n} words/tokens)` : null}
export function fingerprint(bitmap,exact){const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('Canvas unavailable');canvas.width=9;canvas.height=8;ctx.drawImage(bitmap,0,0,9,8);const data=ctx.getImageData(0,0,9,8).data;let hash=0n,bit=0n;for(let y=0;y<8;y++)for(let x=0;x<8;x++){const i=(y*9+x)*4,j=i+4;const lum=k=>data[k]*.3+data[k+1]*.59+data[k+2]*.11;if(lum(i)>lum(j))hash|=1n<<bit;bit++}canvas.width=4;canvas.height=4;ctx.drawImage(bitmap,0,0,4,4);const d=ctx.getImageData(0,0,4,4).data,color=new Uint8Array(48);for(let i=0;i<16;i++)color.set(d.subarray(i*4,i*4+3),i*3);return {hash,color,exact}}
export function distance(a,b){if(a.exact===b.exact)return 0;let x=a.hash^b.hash,n=0,c=0;while(x){n++;x&=x-1n}for(let i=0;i<48;i+=3){let s=0;for(let j=0;j<3;j++)s+=(a.color[i+j]-b.color[i+j])**2;if(s>1600)c++}return Math.max(n,c)}
export function groups(rows,threshold=4){if(!Number.isInteger(threshold)||threshold<0||threshold>16)throw Error('Invalid duplicate threshold');const p=rows.map((_,i)=>i);const find=i=>{while(p[i]!==i){p[i]=p[p[i]];i=p[i]}return i};for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){const a=rows[i],b=rows[j];if((a.imageHash&&a.imageHash===b.imageHash)||(a.finger&&b.finger&&distance(a.finger,b.finger)<=threshold))p[find(i)]=find(j)}const m=new Map();rows.forEach((r,i)=>{const k=find(i);if(!m.has(k))m.set(k,[]);m.get(k).push(r)});return [...m.values()].filter(g=>g.length>1)}
// Duplicate review uses the current eligible members of the scanned groups, not historical matches.
export function activeDuplicateIds(groups){const ids=new Set();for(const group of groups){const active=group.filter(eligible);if(active.length>1)for(const r of active)ids.add(r.id)}return ids}
export function suggestedKeep(group){const locked=group.filter(r=>r.decision==='keep');if(locked.length)return locked.map(r=>r.id);const available=group.filter(eligible);return available.length?[...available].sort((a,b)=>captionWords(b.caption)-captionWords(a.caption)||b.width*b.height-a.width*a.height||a.path.localeCompare(b.path)).slice(0,1).map(r=>r.id):[]}
export function applyDuplicateReview(group,retained){const ids=new Set(retained);for(const r of group)if(r.decision==='keep')ids.add(r.id);if(!group.some(r=>ids.has(r.id)&&!isPoor(r)&&!r.error))throw Error('Retain at least one eligible image in each group');for(const r of group)if(!ids.has(r.id)&&r.decision!=='keep')r.decision='poor';return group}

// Only complete comma-separated items are compared. Never remove repeated words in prose.
const tagKey=t=>t.trim().normalize('NFC').replace(/\s+/gu,' ').toLowerCase();
// Conservative classification: comma-delimited short labels only. Sentence-like
// clauses, conjunctions, pronouns and punctuation mean preserve the whole text.
// Users can also disable cleanup for ambiguous captions before import.
export function isTagCaption(c=''){
 const text=c.trim();if(!text.includes(',')||/[.!?;:\n\r]/u.test(text))return false;
 return text.split(',').every(raw=>{const t=tagKey(raw);if(!t)return true;
  if(t.split(/\s+/u).length>6)return false;
  if(/^the style of [\p{L}\p{N}_ -]+$/u.test(t))return true;
  if(/^(?:a|an|the|this|that|these|those|he|she|it|they|we|i|you|there|and|but|while|when|because|although|then|as|which|who)\b/u.test(t))return false;
  if(/\b(?:is|are|was|were|has|have|had|does|do|did|will|would|could|should|can|cannot|must|appears|seems|stands|sits|walks|runs|looks|shows|wears|holds|contains|features|depicts|and|but|because|while|which|who)\b/u.test(t)&&t.includes(' '))return false;
  return true;
 });
}
// Preserve each removed occurrence (including its original spelling) for the cleanup report.
export function repeatedTagEntries(c=''){if(!isTagCaption(c))return [];const seen=new Set(),repeated=[];for(const raw of c.split(',')){const k=tagKey(raw);if(!k)continue;if(seen.has(k))repeated.push(raw.trim());else seen.add(k)}return repeated}
export function duplicateTags(c=''){const unique=new Map();for(const tag of repeatedTagEntries(c)){const k=tagKey(tag);if(!unique.has(k))unique.set(k,tag)}return [...unique.values()]}
export function dedupeTags(c=''){if(!duplicateTags(c).length)return c;const seen=new Set();return c.split(',').filter(raw=>{const k=tagKey(raw);if(!k)return true;if(seen.has(k))return false;seen.add(k);return true}).join(',')}
export function hasTrigger(c='',trigger=''){const term=tagKey(trigger);if(!term)return true;const escaped=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return new RegExp('(?:^|[^\\p{L}\\p{N}_])'+escaped+'(?=$|[^\\p{L}\\p{N}_])','u').test(tagKey(c))}
export function captionIssues(c='',min=3,trigger=''){const repeats=duplicateTags(c);return [captionFlag(c,min),repeats.length?`Repeated tags: ${repeats.join(', ')}`:null,!hasTrigger(c,trigger)?'Missing trigger word':null].filter(Boolean)}

// Plan all removals before mutating anything, so an invalid group cannot partially apply.
export function planDuplicateRemovals(groups, retainFor){
 const changes=[];
 for(const group of groups){
  const available=group.filter(eligible);
  if(available.length<2)continue;
  const retained=new Set(retainFor(group));
  for(const r of available)if(r.decision==='keep')retained.add(r.id);
  if(!available.some(r=>retained.has(r.id)))throw Error('Retain at least one eligible image in each duplicate group. No changes applied.');
  for(const r of available)if(!retained.has(r.id))changes.push({id:r.id,before:r.decision,after:'poor'});
 }
 return changes;
}
