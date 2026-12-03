// Sample a small neighborhood around the pointer, rather than scanning thousands of buttons.
// Existing click/focus targets are unchanged. No document-level pointer capture.
export function installProximityBorders(doc){
 const win=doc.defaultView;
 const selector='button:not(:disabled):not(.primary):not(.glass-action):not(.dupe-preview):not(.inspect-trigger):not(.rail-image):not([data-stage]),.pick';
 const range=60, offsets=Array.from({length:9},(_,i)=>(i-4)*15);
 let active=new Set(),frame=0,point=null;
 const clear=()=>{for(const b of active)b.style.setProperty('--near-alpha','0');active.clear()};
 function update(){frame=0;if(!point)return;const {x,y}=point,found=new Set();
  for(const dx of offsets)for(const dy of offsets){const px=x+dx,py=y+dy;if(px<0||py<0||px>=win.innerWidth||py>=win.innerHeight)continue;const b=doc.elementFromPoint(px,py)?.closest(selector);if(b&&!b.matches(':disabled')&&!b.querySelector(':disabled')&&b.getClientRects().length)found.add(b)}
  const next=new Set();for(const b of found){const r=b.getBoundingClientRect();const d=Math.hypot(Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom));if(d>=range)continue;
   b.classList.add('proximity-border');if(win.getComputedStyle(b).position==='static')b.classList.add('proximity-position');
   b.style.setProperty('--near-x',`${x-r.left}px`);b.style.setProperty('--near-y',`${y-r.top}px`);b.style.setProperty('--near-alpha',String(Math.max(0,1-d/range)));next.add(b);
  }for(const b of active)if(!next.has(b))b.style.setProperty('--near-alpha','0');active=next;
 }
 function move(e){if(e.pointerType==='touch'||!win.matchMedia('(hover: hover)').matches)return;point={x:e.clientX,y:e.clientY};if(!frame)frame=win.requestAnimationFrame(update)}
 function leave(){point=null;if(frame)win.cancelAnimationFrame(frame);frame=0;clear()}
 doc.addEventListener('pointermove',move,{passive:true});doc.addEventListener('pointerout',e=>{if(!e.relatedTarget)leave()},{passive:true});win.addEventListener('blur',leave);doc.addEventListener('scroll',leave,{capture:true,passive:true});
}
