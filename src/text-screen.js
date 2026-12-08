import {loadProbeRuntime} from './runtime-cache.js';
import {textModelBytes,TEXT_MODEL} from './text-screen-assets.js';
import {textRegions,textTier} from './text-screen-math.js';
export async function scanText({rows,signal,progress=()=>{}}){
 const started=performance.now(),evidence=Object.create(null),unique=new Map(rows.map(r=>[r.imageHash,r]));let session,error,measured=0;
 try{
  progress({phase:'Initializing text detector',detail:TEXT_MODEL.name});
  const ort=await loadProbeRuntime('cpu',{signal,status:detail=>progress({phase:'Initializing text detector',detail})});
  session=await ort.InferenceSession.create(await textModelBytes({signal}),{executionProviders:['wasm'],graphOptimizationLevel:'basic'});
  let n=0;
  for(const [hash,row] of unique){signal.throwIfAborted();progress({phase:'Checking embedded text',n,total:unique.size,detail:row.path});
   try{const bmp=await createImageBitmap(row.file);try{const scale=960/Math.max(bmp.width,bmp.height),w=Math.max(32,Math.round(bmp.width*scale/32)*32),h=Math.max(32,Math.round(bmp.height*scale/32)*32),canvas=new OffscreenCanvas(w,h),g=canvas.getContext('2d',{willReadFrequently:true});g.fillStyle='#808080';g.fillRect(0,0,w,h);g.drawImage(bmp,0,0,w,h);const p=g.getImageData(0,0,w,h).data,x=new Float32Array(3*w*h),mean=[.485,.456,.406],sd=[.229,.224,.225];
    for(let i=0;i<w*h;i++)for(let c=0;c<3;c++)x[c*w*h+i]=(p[4*i+2-c]/255-mean[c])/sd[c];
    const input=new ort.Tensor('float32',x,[1,3,h,w]);let result;try{result=await session.run({x:input});const out=Object.values(result)[0],dims=out?.dims;if(!dims||dims.length!==4||dims[0]!==1||dims[1]!==1)throw Error('Unexpected text model output shape');const {coverage,regions}=textRegions(out.data,dims[3],dims[2]);evidence[hash]={coverage,tier:textTier(coverage),regions};measured++}finally{input.dispose?.();for(const v of Object.values(result??{}))v.dispose?.()}
   }finally{bmp.close()}}catch(e){if(signal.aborted)throw e;evidence[hash]={coverage:null,tier:'unavailable',error:String(e?.message??e)}}
   n++;
  }
  progress({phase:'Text screening complete',n:unique.size,total:unique.size,detail:measured+' distinct images measured'});
 }catch(e){if(signal.aborted)throw e;error=String(e?.message??e)}finally{await session?.release().catch(()=>{})}
 return {evidence,meta:{model:TEXT_MODEL.name,sha256:TEXT_MODEL.sha256,backend:'wasm',measured,unavailable:unique.size-measured,error:error??null,wall_ms:Math.round(performance.now()-started)}};
}
