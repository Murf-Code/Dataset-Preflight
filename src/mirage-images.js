import {bbox} from './mirage-gauntlet.js';
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
function sized(w,h,max){const s=Math.min(1,max/Math.max(w,h));return [Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s))]}
function draw(source,max=768){const c=canvas(...sized(source.width,source.height,max)),g=c.getContext('2d',{willReadFrequently:true});g.fillStyle='#808080';g.fillRect(0,0,c.width,c.height);g.drawImage(source,0,0,c.width,c.height);return c}
function rgb(c){const rgba=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data,out=new Uint8Array(c.width*c.height*3);for(let i=0,j=0;i<rgba.length;i+=4){out[j++]=rgba[i];out[j++]=rgba[i+1];out[j++]=rgba[i+2]}return {rgb:out.buffer,width:c.width,height:c.height}}
export async function imageContext(file,row,caption){const bmp=await createImageBitmap(file);try{if(bmp.width*bmp.height>64*1024*1024)throw Error('Image exceeds 64 MP');const source=draw(bmp),native=canvas(Math.min(1024,bmp.width),Math.min(1024,bmp.height));native.getContext('2d').drawImage(bmp,0,0,native.width,native.height,0,0,native.width,native.height);return {source,native,base:rgb(source),width:bmp.width,height:bmp.height,caption,row}}finally{bmp.close()}}
export function technical(ctx){const c=draw(ctx.source,512),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data,w=c.width,h=c.height,l=new Float64Array(w*h);let sum=0,sq=0,lo=0,hi=0;
 for(let i=0;i<l.length;i++){const v=(.2126*a[4*i]+.7152*a[4*i+1]+.0722*a[4*i+2])/255;l[i]=v;sum+=v;sq+=v*v;lo+=v<=.02;hi+=v>=.98}
 let lap=0,lsq=0,n=0;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x,d=l[i-1]+l[i+1]+l[i-w]+l[i+w]-4*l[i];lap+=d;lsq+=d*d;n++}
 const q=ctx.native.getContext('2d').getImageData(0,0,ctx.native.width,ctx.native.height).data,nw=ctx.native.width,nh=ctx.native.height,L=i=>(.2126*q[i*4]+.7152*q[i*4+1]+.0722*q[i*4+2]);let border=0,bn=0,other=0,on=0;for(let y=0;y<nh;y++)for(let x=0;x<nw;x++){const i=y*nw+x;for(const [valid,adj,edge] of [[x>0,i-1,x%8===0],[y>0,i-nw,y%8===0]])if(valid){const d=Math.abs(L(i)-L(adj));if(edge){border+=d;bn++}else{other+=d;on++}}}
 return {width:ctx.width,height:ctx.height,megapixels:ctx.width*ctx.height/1e6,analysis_size:[w,h],laplacian_variance:n?Math.max(0,lsq/n-(lap/n)**2):null,brightness:sum/l.length,contrast_std:Math.sqrt(Math.max(0,sq/l.length-(sum/l.length)**2)),dark_fraction:lo/l.length,bright_fraction:hi/l.length,blockiness_proxy:bn&&on?border/bn-other/on:null,note:'Native top-left 8px discontinuity proxy, not a compression diagnosis.'}
}
export async function variant(ctx,tag){const s=ctx.source,w=s.width,h=s.height;if(tag.startsWith('resize_'))return rgb(draw(s,Number(tag.split('_')[1])));
 if(tag.startsWith('jpeg_')){const blob=await new Promise((resolve,reject)=>s.toBlob(b=>b?resolve(b):reject(Error('JPEG encoding failed')),'image/jpeg',Number(tag.split('_')[1])/100));const b=await createImageBitmap(blob);try{return rgb(draw(b))}finally{b.close()}}
 if(tag==='subject_crop'){const b=bbox(ctx.main);if(!b)return null;const dx=(b[2]-b[0])*.1,dy=(b[3]-b[1])*.1,x=Math.max(0,Math.floor((b[0]-dx)*w/1000)),y=Math.max(0,Math.floor((b[1]-dy)*h/1000)),x1=Math.min(w,Math.ceil((b[2]+dx)*w/1000)),y1=Math.min(h,Math.ceil((b[3]+dy)*h/1000));const c=canvas(x1-x,y1-y);c.getContext('2d').drawImage(s,x,y,c.width,c.height,0,0,c.width,c.height);return rgb(c)}
 const c=canvas(w,h),g=c.getContext('2d');if(tag==='flip'){g.translate(w,0);g.scale(-1,1);g.drawImage(s,0,0)}
 else if(tag.startsWith('blur_')){const r=Number(tag.split('_')[1])*Math.max(w,h)/512;if(!('filter' in g))throw Error('Canvas blur unavailable');g.fillStyle='#808080';g.fillRect(0,0,w,h);g.filter='blur('+r+'px)';g.drawImage(s,0,0);g.filter='none'}else throw Error('Unknown variant');return rgb(c)
}

export function noisePixels(data,sigma,seed){let state=seed>>>0;const u=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return (state+.5)/4294967296};for(let i=0;i<data.length;i+=4){const n=Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u())*sigma;for(let c=0;c<3;c++)data[i+c]=Math.round(Math.max(0,Math.min(255,data[i+c]+n)))}return data}
export function exposurePixels(data,stops){for(let i=0;i<data.length;i+=4)for(let c=0;c<3;c++){const s=data[i+c]/255,l=s<=.04045?s/12.92:((s+.055)/1.055)**2.4,v=Math.min(1,l*2**stops);data[i+c]=Math.round(255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055))}return data}
export function obstructionRect(b,w,h,f){if(!Array.isArray(b)||b.length!==4||!b.every(Number.isFinite)||b[2]<=b[0]||b[3]<=b[1])return null;const q=Math.sqrt(f),bw=(b[2]-b[0])*w/1000,bh=(b[3]-b[1])*h/1000,cx=(b[0]+b[2])*w/2000,cy=(b[1]+b[3])*h/2000,x=Math.max(0,Math.floor(cx-bw*q/2)),y=Math.max(0,Math.floor(cy-bh*q/2)),x1=Math.min(w,Math.ceil(cx+bw*q/2)),y1=Math.min(h,Math.ceil(cy+bh*q/2));return {x,y,width:x1-x,height:y1-y,actual_box_fraction:(x1-x)*(y1-y)/(bw*bh)}}
export function rasterTechnical(ctx){const c=ctx.source;return technical({source:c,native:c,width:c.width,height:c.height})}
export async function degrade(ctx,spec,subject,seed){
 const s=ctx.source,w=s.width,h=s.height,c=canvas(w,h),g=c.getContext('2d',{willReadFrequently:true});let parameters={operation:spec.operation,value:spec.value};
 if(spec.operation==='blur'){
 if(!('filter' in g))throw Error('Canvas blur unavailable');
 const radius=spec.value*Math.max(w,h)/512,pad=Math.ceil(radius*4),p=canvas(w+2*pad,h+2*pad),pg=p.getContext('2d');pg.drawImage(s,pad,pad);
 for(const a of [[0,0,w,1,pad,0,w,pad],[0,h-1,w,1,pad,pad+h,w,pad],[0,0,1,h,0,pad,pad,h],[w-1,0,1,h,pad+w,pad,pad,h],[0,0,1,1,0,0,pad,pad],[w-1,0,1,1,pad+w,0,pad,pad],[0,h-1,1,1,0,pad+h,pad,pad],[w-1,h-1,1,1,pad+w,pad+h,pad,pad]])pg.drawImage(s,...a);
 g.filter='blur('+radius+'px)';g.drawImage(p,-pad,-pad);g.filter='none';parameters.radius_px=radius;
 }else if(spec.operation==='jpeg'){const blob=await new Promise((resolve,reject)=>s.toBlob(b=>b?resolve(b):reject(Error('JPEG encoding failed')),'image/jpeg',spec.value/100));const b=await createImageBitmap(blob);try{g.drawImage(b,0,0);parameters.encoded_bytes=blob.size}finally{b.close()}}
 else{g.drawImage(s,0,0);if(spec.operation==='noise'||spec.operation==='exposure'){const p=g.getImageData(0,0,w,h);if(spec.operation==='noise'){parameters.seed=(seed^(parseInt(ctx.row?.imageHash?.slice(0,8)||'0',16)||0))>>>0;noisePixels(p.data,spec.value,parameters.seed)}else exposurePixels(p.data,spec.value);g.putImageData(p,0,0)}
 else if(spec.operation==='obstruction'){const b=bbox(subject),r=obstructionRect(b,w,h,spec.value);if(!r)return null;g.fillStyle='#808080';g.fillRect(r.x,r.y,r.width,r.height);parameters={...parameters,...r,baseline_bbox:b}}
 else throw Error('Unknown degradation')}
 return {image:rgb(c),technical:rasterTechnical({source:c}),parameters}
}
