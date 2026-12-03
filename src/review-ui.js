// Shared, reversible image decisions and stable single-image review queue.
export function selectionAfter(order,selected,id,{range=false,toggle=false,anchor=null}={}){
 const next=new Set(selected);if(range&&order.includes(anchor)&&order.includes(id)){const a=order.indexOf(anchor),b=order.indexOf(id);if(!toggle)next.clear();for(const key of order.slice(Math.min(a,b),Math.max(a,b)+1))next.add(key);return next}
 if(toggle){if(next.has(id))next.delete(id);else next.add(id);return next}return new Set([id]);
}
export function createQueue(ids){return {ids:[...new Set(ids)],index:0,visited:[]}}
export function currentId(q){return q?.ids[q.index]??null}
export function advance(q){const id=currentId(q);if(id===null)return q;const visited=[...new Set([...q.visited,id])],done=new Set(visited);let index=q.ids.findIndex((key,i)=>i>q.index&&!done.has(key));if(index<0)index=q.ids.findIndex(key=>!done.has(key));return {...q,visited,index:index<0?q.ids.length:index}}
export function moveTo(q,id){const index=q.ids.indexOf(id);return index<0?q:{...q,index}}
export function decisionChanges(rows,ids,value){if(!['keep','poor','auto'].includes(value))throw Error('Unknown decision');const keys=new Set(ids);return rows.filter(r=>keys.has(r.id)&&r.decision!==value&&!(value==='keep'&&r.error)).map(r=>({id:r.id,before:r.decision,after:value}))}

// Duplicate cleanup exclusions stay out of ordinary review, but remain recoverable in explicit audit filters.
export function visibleInReview(row,filter){return !['poor','exclude'].includes(row.decision)||filter==='poor'||filter==='duplicate-images'&&row.duplicateRemoved===true}

// Single-image review controls toggle an already active mark; bulk actions stay explicit.
export function toggledDecision(row,value){return value==='keep'&&row?.decision==='keep'?'auto':value}
export function clearReviewTargets(rows){return rows.filter(r=>r.decision==='keep').map(r=>r.id)}

// Confirmation is tied to exact targets and context, never to a global armed flag.
export function removalKey(ids,stage,view){return JSON.stringify([stage,view,[...new Set(ids)].sort()])}
export function removalTargets(rows,ids){const set=new Set(ids);return rows.filter(r=>set.has(r.id)&&!['poor','exclude'].includes(r.decision)).map(r=>r.id)}
