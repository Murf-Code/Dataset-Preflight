"""Experiments 13A/B, 13E and 13G. Native CPU collection only.
Model code executes from trusted, user-supplied archives. Never use unknown ZIPs.
Input JSON rows: archive (path), image (archive member), ids (exact BOS...EOS
token IDs, max 192), split (dev/test), optional cohort. For corruption mode,
one archive may instead be specified with --dataset and images by basename.
Matched mode instead requires subject, cohort, split and pair identifiers, not caption IDs.
No images, captions, weights or per-image results are tracked in Git.
"""
import argparse,os,io,json,time,zipfile,torch,numpy as np,torch.nn.functional as F
from PIL import Image,ImageOps,ImageFilter,ImageEnhance
from safetensors.torch import load
import torch.nn as nn
from types import SimpleNamespace
from frozen_influence import stats,gain,compressed_gain

def get_model(archive,prefix,component,source,cls):
 with zipfile.ZipFile(archive) as z:
  src=z.read(prefix+component+'/'+source).decode()
  src=src.replace('enabled=dt in ("cuda", "cpu")','enabled=False')
  src='\n'.join(l for l in src.splitlines() if not l.startswith('from diffusers.'))
  ns={'ModelMixin':nn.Module,'ConfigMixin':type('ConfigMixin',(),{}),'register_to_config':lambda fn:fn,'Transformer2DModelOutput':SimpleNamespace}
  exec(compile(src,source,'exec'),ns)
  cfg={k:v for k,v in json.loads(z.read(prefix+component+'/config.json')).items() if not k.startswith('_')}
  m=ns[cls](**cfg);m.config=SimpleNamespace(**cfg)
  m.load_state_dict(load(z.read(prefix+component+'/diffusion_pytorch_model.safetensors')),strict=True);m.eval();return m

@torch.no_grad()
def quantized_restore(m):
 state={}
 for k,v in m.state_dict().items():
  v=v.detach().cpu().contiguous()
  if k.endswith('.weight') and v.ndim>=2:
   x=v.reshape(v.shape[0],-1);scale=(x.abs().amax(1)/127).clamp_min(1e-12)
   state[k]=(x/scale[:,None]).round().clamp(-127,127).to(torch.int8).float().mul(scale[:,None]).reshape(v.shape)
  else:state[k]=v.clone()
 m.load_state_dict(state,strict=True)

def encoder(A):
 with zipfile.ZipFile(A) as archive:state=load(archive.read('Aurora100M/vae/diffusion_pytorch_model.safetensors'))
 s={k:(v.half().float() if v.is_floating_point() and not k.startswith('bn.') else v.float()) for k,v in state.items() if k.startswith(('encoder.','quant_conv.','bn.'))}
 del state
 def w(k):return s[k]
 def conv(x,k,p=0,stride=1):return F.conv2d(x,w(k+'.weight'),w(k+'.bias'),stride,p)
 def norm(x,k):return F.group_norm(x,32,w(k+'.weight'),w(k+'.bias'),1e-6)
 def linear(x,k):return F.linear(x,w(k+'.weight'),w(k+'.bias'))
 def res(x,k):
  h=conv(F.silu(norm(x,k+'.norm1')),k+'.conv1',1);h=conv(F.silu(norm(h,k+'.norm2')),k+'.conv2',1)
  if k+'.conv_shortcut.weight' in s:x=conv(x,k+'.conv_shortcut')
  return x+h
 @torch.inference_mode()
 def encode(im):
  x=torch.from_numpy(np.asarray(ImageOps.fit(im.convert('RGB'),(256,256),Image.Resampling.BICUBIC)).copy()).float().permute(2,0,1)[None]/127.5-1;x=conv(x,'encoder.conv_in',1)
  for i in range(4):
   k=f'encoder.down_blocks.{i}'
   for j in range(2):x=res(x,k+f'.resnets.{j}')
   if i<3:x=conv(F.pad(x,(0,1,0,1)),k+'.downsamplers.0.conv',0,2)
  k='encoder.mid_block';x=res(x,k+'.resnets.0');a=k+'.attentions.0';h=norm(x,a+'.group_norm').flatten(2).transpose(1,2);q,kk,v=[linear(h,a+'.to_'+n)[:,None] for n in ['q','k','v']];h=F.scaled_dot_product_attention(q,kk,v)[:,0];x=x+linear(h,a+'.to_out.0').transpose(1,2).reshape_as(x);x=res(x,k+'.resnets.1');x=conv(F.silu(norm(x,'encoder.conv_norm_out')),'encoder.conv_out',1);x=conv(x,'quant_conv');mean=x[:,:32];assert mean.shape==(1,32,32,32)
  p=mean.reshape(1,32,16,2,16,2).permute(0,1,3,5,2,4).reshape(1,128,16,16);return (p-w('bn.running_mean').reshape(1,-1,1,1))/(w('bn.running_var').reshape(1,-1,1,1)+1e-4).sqrt()
 return encode

def run(args):
 torch.set_num_threads(args.threads);start=time.perf_counter();A=args.model
 text=get_model(A,'Aurora100M/','text_encoder','modeling_auroraimg2_text.py','AuroraTextEncoder')
 model=get_model(args.transformer,'','transformer','modeling_auroraimg2.py','AuroraTransformer2DModel')
 encode=encoder(A);quantized_restore(model);quantized_restore(text)
 corruption=args.mode=='corruption';matched=args.mode=='matched'
 seeds=[130001,230003,330007,430009] if corruption else [153001,253003,353007,453009] if matched else [140001,240003,340007,440009]
 ts=[.3,.5,.7] if corruption else [.5,.7]
 spec=json.load(open(args.spec));cache=[];block=[];records=[];calls=0;archives={};checks=[];sources=[]
 if matched:
  pairids={k:j for j,k in enumerate(dict.fromkeys(r['pair'] for r in spec))}
  for key in pairids:
   rr=[r for r in spec if r['pair']==key]
   if len(rr)!=2 or {r['cohort'] for r in rr}!={0,1} or len({(r['subject'],r['split']) for r in rr})!=1:raise ValueError('Invalid matched pair '+key)
 if corruption and len(spec)!=20:raise ValueError("Original Experiment 13B uses 20 sources")
 model.out_linear.register_forward_pre_hook(lambda m,a:cache.append(a[0].detach().float().clone()))
 model.blocks[11].register_forward_hook(lambda m,a,o:block.append(o.detach().float().clone()))
 for i,row in enumerate(spec):
  path=row.get('archive',args.dataset)
  if not path:raise ValueError("Specify archive in input or --dataset")
  if path not in archives:archives[path]=zipfile.ZipFile(path)
  archive=archives[path];member=row['image']
  if member not in archive.namelist():
   matches=[n for n in archive.namelist() if os.path.basename(n)==member]
   if len(matches)!=1:raise ValueError("Missing or ambiguous image")
   member=matches[0]
  im=Image.open(io.BytesIO(archive.read(member))).convert('RGB')
  variants={'original':im};kind='blur' if i%2==0 else 'noise'
  if corruption:
   if kind=='blur':bad=im.filter(ImageFilter.GaussianBlur(min(im.size)/8))
   else:
    nr=np.random.default_rng(71000+i);noise=Image.fromarray(nr.integers(0,256,(256,256,3),dtype=np.uint8)).resize(im.size,Image.Resampling.NEAREST);bad=Image.blend(im,noise,.9)
   variants[kind]=bad
   if i%5==0:variants['brightness']=ImageEnhance.Brightness(im).enhance(1.12)
  split=row.get('split','dev' if i<10 else 'test');tok=row.get('ids',[])
  if not matched and (len(tok)>192 or len(tok)<2 or tok[0]!=2 or tok[-1]!=3):raise ValueError("Invalid caption IDs")
  sources.append({'index':i,'split':split,'corruption':kind if corruption else None})
  with torch.inference_mode():
   ctx,mask=(text.null_prompt[None].detach().float(),torch.ones((1,192),dtype=torch.bool)) if matched else text(torch.tensor([tok+[0]*(192-len(tok))]))
   for variant,im2 in variants.items():
    lat=encode(im2);r={'family':i,'variant':variant,'split':split,'cohort':row.get('cohort'),'subject':row.get('subject'),'pair':row.get('pair'),'banks':[]}
    for b,base in enumerate(seeds):
     gg=[];qq=[];ff=[];loss=[];spatial=[]
     for ti,t in enumerate(ts):
      noise=torch.randn(lat.shape,generator=torch.Generator().manual_seed(base+(pairids[row['pair']] if matched else i)*1009+ti*19));x=(1-t)*lat+t*noise;target=noise-lat;y=model(x,torch.tensor([t]),ctx,mask).sample.float();h=cache.pop()[0].double();f=block.pop()[0].double();e=(y-target).reshape(128,256).T.contiguous().double();calls+=1
      g,q=stats(e,h);gg.append(g);qq.append(q);ff.append(F.normalize(f.mean(0),dim=0));loss.append(float(e.square().mean()));f=F.normalize(f,dim=-1).reshape(16,16,-1);spatial.append(float(((f[1:]*f[:-1]).sum(-1).mean()+(f[:,1:]*f[:,:-1]).sum(-1).mean())/2))
      if i==0 and variant=='original' and ti==0 and corruption:
       d=-.001*g/g.norm();stable=gain(e,h,d);compressed=compressed_gain(g,q,d);old=model.out_linear.weight.detach().clone()
       model.out_linear.weight.add_(d.float())
       try:
        y2=model(x,torch.tensor([t]),ctx,mask).sample.float();cache.pop();block.pop();calls+=1
       finally:model.out_linear.weight.copy_(old)
       actual=(y2-y).reshape(128,256).T.double();dy=h@d.T;rel=(actual-dy).norm()/dy.norm()
       checks.append({'bank':b,'compressed_abs_error':float(abs(stable-compressed)),'actual_output_delta_relative_rms':float(rel)})
       assert abs(stable-compressed)<1e-12 and rel<.02
     r['banks'].append({'g':torch.stack(gg).float(),'q':torch.stack(qq).mean(0).float(),'f':F.normalize(torch.stack(ff).mean(0),dim=0),'spatial':float(np.mean(spatial)),'loss':loss})
    records.append(r)
  print(f'{i+1}/{len(spec)} calls={calls} seconds={time.perf_counter()-start:.1f}',flush=True)
  torch.save(records,args.output+'.stats.pt.tmp');os.replace(args.output+'.stats.pt.tmp',args.output+'.stats.pt')
 for archive in archives.values():archive.close()
 json.dump({'complete':True,'mode':args.mode,'calls':calls,'wall_s':time.perf_counter()-start,'timesteps':ts,'seeds':seeds,'sources':sources,'checks':checks},open(args.output,'w'),indent=2)
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--model',required=True);p.add_argument('--transformer',required=True);p.add_argument('--dataset');p.add_argument('--spec',required=True);p.add_argument('--output',required=True);p.add_argument('--threads',type=int,default=4);p.add_argument('--mode',choices=['corruption','cohort','matched'],required=True);run(p.parse_args())
