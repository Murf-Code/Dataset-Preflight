// Research-only model adapters. The exporter's preprocessing is used verbatim.
export const IQA_REV='2e32ab1ad40c592da9d199f4c7fb8a2383bbae94';
const base='https://huggingface.co/86Cao/IQA-ONNX-Models/resolve/'+IQA_REV+'/';
const imagenet=[[.485,.456,.406],[.229,.224,.225]],half=[[.5,.5,.5],[.5,.5,.5]],clip=[[.48145466,.4578275,.40821073],[.26862954,.26130258,.27577711]];
export const IQA_MODELS=Object.freeze({
 dbcnn:{name:'DBCNN',stem:'dbcnn_model',mb:62,norm:imagenet,range:'0–100'},
 hyperiqa:{name:'HyperIQA',stem:'hyperiqa_model',mb:110,norm:imagenet,range:'0–1',crops:true},
 musiq:{name:'MUSIQ (single-scale export)',stem:'musiq_model',mb:111,norm:half,range:'0–100'},
 clipiqa:{name:'CLIP-IQA+',stem:'clipiqa_model',mb:154,norm:clip,range:'0–1'},
 maniqa:{name:'MANIQA',stem:'maniqa_model',mb:457,norm:half,range:'continuous',crops:true,single:true},
 tres:{name:'TReS',stem:'tres_model',mb:603,norm:imagenet,range:'0–100',crops:true},
 liqe:{name:'LIQE',stem:'liqe_model',mb:712,norm:clip,range:'1–5',twoStage:true}
});
export const IQA_PENDING=Object.freeze(['Q-ReAlign Mini — reference logits scoring and browser export needed','HADM — detector conversion and artifact-domain evaluation needed','MagicMirror / MagicAssessor — reference prompt and browser export needed']);
export function toTensorData(rgba,norm){if(rgba.length!==224*224*4)throw Error('Expected 224×224 RGBA');const n=224*224,out=new Float32Array(n*3);for(let i=0;i<n;i++)for(let c=0;c<3;c++)out[c*n+i]=(rgba[i*4+c]/255-norm[0][c])/norm[1][c];return out}
export function cropRects(w,h,multi){if(!Number.isFinite(w)||!Number.isFinite(h)||w<1||h<1)throw Error('Invalid image dimensions');if(!multi||w<224||h<224)return [[0,0,w,h]];const xs=[0,w-224],ys=[0,h-224];const coords=[[Math.floor(xs[1]/2),Math.floor(ys[1]/2)],...ys.flatMap(y=>xs.map(x=>[x,y]))];return [...new Map(coords.map(([x,y])=>[x+','+y,[x,y,224,224]])).values()]}
export function scalarScore(tensor){if(!tensor?.data||tensor.data.length!==1||!Number.isFinite(Number(tensor.data[0])))throw Error('Expected one finite quality score');return Number(tensor.data[0])}
export function rankRows(rows){return rows.filter(r=>Number.isFinite(r.score)).slice().sort((a,b)=>a.score-b.score)}
async function fetchAsset(name,progress){
 const url=base+name;const r=await fetch(url,{credentials:'omit',cache:'default',referrerPolicy:'no-referrer'});if(!r.ok)throw Error('Download failed: '+name+' (HTTP '+r.status+')');
 const total=Number(r.headers.get('content-length'))||null;let loaded=0;progress({file:name,status:'download',loaded,total});
 if(!r.body){const data=new Uint8Array(await r.arrayBuffer());progress({file:name,status:'done',loaded:data.length,total:data.length});return data}
 const chunks=[],reader=r.body.getReader();while(true){const {done,value}=await reader.read();if(done)break;chunks.push(value);loaded+=value.length;progress({file:name,status:'progress',loaded,total})}const data=new Uint8Array(loaded);let off=0;for(const c of chunks){data.set(c,off);off+=c.length}progress({file:name,status:'done',loaded,total:loaded});return data;
}
function matrix(data){if(!Array.isArray(data)||!data.length||!Array.isArray(data[0])||!data[0].length)throw Error('Invalid LIQE text feature matrix');const width=data[0].length;if(data.some(r=>!Array.isArray(r)||r.length!==width||r.some(x=>!Number.isFinite(x))))throw Error('Invalid LIQE text feature matrix');return {data:Float32Array.from(data.flat()),dims:[data.length,width]}}
export async function createIqaModel(key,{device='wasm',progress=()=>{},stage=()=>{},loadRuntime=()=>import('./iqa-runtime/ort.all.min.mjs'),loadAsset=fetchAsset}={}){
 if(!Object.hasOwn(IQA_MODELS,key)||!['webgpu','wasm'].includes(device))throw Error('Invalid quality model/backend');
 const spec=IQA_MODELS[key],sessions=[];let text=null,closed=false;stage('runtime');
 const ort=await loadRuntime();ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.wasm.wasmPaths=new URL('./iqa-runtime/',import.meta.url).href;
 const options={executionProviders:[device],graphOptimizationLevel:'all'};
 async function open(stem,single=false){const graph=stem+'.onnx';const data=await loadAsset(graph,progress);const externalData=single?[]:[{path:graph+'.data',data:await loadAsset(graph+'.data',progress)}];stage('model');const session=await ort.InferenceSession.create(data,{...options,externalData});sessions.push(session);return session}
 async function dispose(){if(closed)return;closed=true;for(const s of sessions.reverse())await s.release();text?.dispose?.()}
 try{stage('model');const main=await open(spec.twoStage?'clip_model':spec.stem,spec.single);let head=null;if(spec.twoStage){head=await open(spec.stem);const m=matrix(JSON.parse(new TextDecoder().decode(await loadAsset('text_features.json',progress))));text=new ort.Tensor('float32',m.data,m.dims)}
 return {async score(blob){if(closed)throw Error('Model already released');stage('image');const bmp=await createImageBitmap(blob);try{if(bmp.width*bmp.height>32*1024*1024)throw Error('Image exceeds 32 megapixels');const rects=cropRects(bmp.width,bmp.height,spec.crops),canvas=new OffscreenCanvas(224,224),ctx=canvas.getContext('2d',{willReadFrequently:true});const values=[];
 for(const rect of rects){ctx.fillStyle='#808080';ctx.fillRect(0,0,224,224);ctx.drawImage(bmp,...rect,0,0,224,224);const input=new ort.Tensor('float32',toTensorData(ctx.getImageData(0,0,224,224).data,spec.norm),[1,3,224,224]);let outputs,scored;stage('inference');try{outputs=await main.run({[main.inputNames[0]]:input});const result=outputs[main.outputNames[0]];if(head){scored=await head.run({image_features:result,text_features:text});values.push(scalarScore(scored[head.outputNames[0]]))}else values.push(scalarScore(result))}finally{input.dispose?.();for(const obj of [outputs,scored])for(const t of Object.values(obj||{}))t.dispose?.()}}
 return {score:values.reduce((a,b)=>a+b,0)/values.length,crops:values};}finally{bmp.close()}},dispose};
 }catch(e){await dispose();throw e}
}
