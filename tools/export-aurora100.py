"""Export pinned Aurora100M encoder, conditioner and frozen features. Developer-only tool.
Weight storage is INT8/FP16; arithmetic is FP32, not native INT8 execution.
"""
import argparse, base64, hashlib, json, pathlib, shutil, types
import numpy as np
import torch
from torch import nn
import torch.nn.functional as F
from safetensors.torch import load_file
import onnx
import onnxruntime as ort

MODEL = "AuroraAI-Research/AuroraIMG2-100M"
REV = "8a79ccc3e1c3de521f820c1a5f0544b46debdae8"

def load_component(root, sub, source, cls):
    folder = root / sub
    code = (folder / source).read_text(encoding="utf-8")
    # Diffusers registration wrappers do not affect the forward calculation.
    code = "\n".join(x for x in code.splitlines() if not x.startswith("from diffusers."))
    code = code.replace('enabled=dt in ("cuda", "cpu")', 'enabled=False')
    ns = dict(ModelMixin=nn.Module, ConfigMixin=type("ConfigMixin", (), {}),
              register_to_config=lambda fn: fn, Transformer2DModelOutput=types.SimpleNamespace)
    exec(compile(code, str(folder / source), "exec"), ns)
    cfg = {k:v for k,v in json.loads((folder / "config.json").read_text()).items() if not k.startswith("_")}
    model = ns[cls](**cfg)
    model.config = types.SimpleNamespace(**cfg)
    model.load_state_dict(load_file(folder / "diffusion_pytorch_model.safetensors"), strict=True)
    return model.float().eval()

class StoredWeight(nn.Module):
    def __init__(self, source):
        super().__init__()
        w = source.weight.detach().float()
        scale = (w.reshape(w.shape[0], -1).abs().amax(1) / 127).clamp_min(1e-12)
        scale = scale.reshape([-1] + [1]*(w.ndim-1))
        self.register_buffer("q", (w/scale).round().clamp(-127,127).to(torch.int8))
        self.register_buffer("scale", scale)
        self.register_buffer("bias", source.bias.detach() if getattr(source,"bias",None) is not None else None)
        self.kind = type(source)
        if isinstance(source, nn.Conv2d):
            self.stride, self.padding, self.dilation, self.groups = source.stride, source.padding, source.dilation, source.groups
    def forward(self, x):
        w = self.q.float()*self.scale
        if self.kind is nn.Linear: return F.linear(x,w,self.bias)
        if self.kind is nn.Embedding: return F.embedding(x,w)
        return F.conv2d(x,w,self.bias,self.stride,self.padding,self.dilation,self.groups)

def quantize(m):
    for name, child in list(m.named_children()):
        if type(child) in (nn.Linear,nn.Embedding,nn.Conv2d): setattr(m,name,StoredWeight(child))
        else: quantize(child)
    return m

# Explicit standard ONNX-compatible operations; same mathematical attention/norm.
def rms(x,shape,weight=None,eps=None):
    y=x*torch.rsqrt(x.square().mean(-1,keepdim=True)+(eps if eps is not None else torch.finfo(x.dtype).eps))
    return y if weight is None else y*weight

def attention(q,k,v,attn_mask=None,**kw):
    score=(q@k.transpose(-2,-1))*(q.shape[-1]**-.5)
    if attn_mask is not None: score=score.masked_fill(~attn_mask,-1e9)
    return score.softmax(-1)@v

class Encoder(nn.Module):
    def __init__(self, root):
        super().__init__()
        source=load_file(root/"vae"/"diffusion_pytorch_model.safetensors")
        self.names={}
        for k,v in source.items():
            if k.startswith(("encoder.","quant_conv.","bn.")):
                name="w"+str(len(self.names));self.names[k]=name
                self.register_buffer(name,v.float() if k.startswith("bn.") else v.half())
    def w(self,k): return getattr(self,self.names[k]).float()
    def conv(self,x,k,p=0,stride=1): return F.conv2d(x,self.w(k+".weight"),self.w(k+".bias"),stride,p)
    def norm(self,x,k): return F.group_norm(x,32,self.w(k+".weight"),self.w(k+".bias"),1e-6)
    def linear(self,x,k): return F.linear(x,self.w(k+".weight"),self.w(k+".bias"))
    def res(self,x,k):
        h=self.conv(F.silu(self.norm(x,k+".norm1")),k+".conv1",1)
        h=self.conv(F.silu(self.norm(h,k+".norm2")),k+".conv2",1)
        if k+".conv_shortcut.weight" in self.names:x=self.conv(x,k+".conv_shortcut")
        return x+h
    def forward(self,image):
        x=self.conv(image,"encoder.conv_in",1)
        for i in range(4):
            k=f"encoder.down_blocks.{i}"
            for j in range(2): x=self.res(x,k+f".resnets.{j}")
            if i<3: x=self.conv(F.pad(x,(0,1,0,1)),k+".downsamplers.0.conv",0,2)
        k="encoder.mid_block";x=self.res(x,k+".resnets.0");a=k+".attentions.0"
        h=self.norm(x,a+".group_norm").flatten(2).transpose(1,2)
        q,kk,v=[self.linear(h,a+".to_"+n)[:,None] for n in ("q","k","v")]
        h=attention(q,kk,v)[:,0]
        x=x+self.linear(h,a+".to_out.0").transpose(1,2).reshape_as(x)
        x=self.res(x,k+".resnets.1")
        x=self.conv(F.silu(self.norm(x,"encoder.conv_norm_out")),"encoder.conv_out",1)
        mean=self.conv(x,"quant_conv")[:,:32]
        p=mean.reshape(1,32,16,2,16,2).permute(0,1,3,5,2,4).reshape(1,128,16,16)
        return (p-self.w("bn.running_mean").reshape(1,-1,1,1))/(self.w("bn.running_var").reshape(1,-1,1,1)+1e-4).sqrt()

class Velocity(nn.Module):
    def __init__(self,model):
        super().__init__();self.model=model;self.features=None
        self.model.out_linear.register_forward_pre_hook(self.capture)
        self.model.blocks[11].register_forward_hook(self.capture_block12)
    def capture(self,module,args): self.features=args[0]
    def capture_block12(self,module,args,out): self.block12=out.mean(dim=1)
    def forward(self,latent,timestep,context,mask):
        v=self.model(latent,timestep,context,mask,return_dict=False)[0]
        return v,self.features,self.block12

def export(module,args,names,outputs,path):
    with torch.no_grad():
        expected=module(*args)
        if isinstance(expected,torch.Tensor):expected=(expected,)
        expected=[v.detach().cpu().numpy() for v in expected]
        torch.onnx.export(module,args,str(path),input_names=names,output_names=outputs,
                          opset_version=17,do_constant_folding=False,dynamo=False)
    graph=onnx.load(str(path));onnx.checker.check_model(graph)
    stored=sum(np.prod(i.dims)*onnx.helper.tensor_dtype_to_np_dtype(i.data_type).itemsize for i in graph.graph.initializer)
    options=ort.SessionOptions();options.intra_op_num_threads=4
    sess=ort.InferenceSession(str(path),sess_options=options,providers=["CPUExecutionProvider"])
    actual=sess.run(None,{n:v.numpy() for n,v in zip(names,args)})
    errors={}
    for n,a,b in zip(outputs,expected,actual):
        if a.dtype==np.bool_: 
            if not np.array_equal(a,b):raise RuntimeError(n+" mask parity failed")
            errors[n]=0.
        else:
            if not np.isfinite(b).all():raise RuntimeError(n+" nonfinite")
            e=float(np.sqrt(np.mean((a-b)**2))/max(1e-8,np.sqrt(np.mean(a*a))))
            if e>0.005:raise RuntimeError(n+" relative RMS parity failed: "+str(e))
            errors[n]=e
    print(path.name, path.stat().st_size, errors, flush=True)
    return errors

def main():
    p=argparse.ArgumentParser();p.add_argument("--source",type=pathlib.Path);p.add_argument("--output",type=pathlib.Path,required=True);a=p.parse_args()
    if not a.source:
        from huggingface_hub import snapshot_download
        a.source=pathlib.Path(snapshot_download(MODEL,revision=REV,allow_patterns=["transformer/*","text_encoder/*","tokenizer/*","vae/*"]))
    root=a.source;out=a.output;out.mkdir(parents=True,exist_ok=True)
    # Never leave a stale readiness manifest when an export fails.
    (out/"manifest.json").unlink(missing_ok=True)
    torch.set_num_threads(4);torch.manual_seed(42)
    F.rms_norm=rms;F.scaled_dot_product_attention=attention
    image=torch.linspace(-1,1,3*256*256).reshape(1,3,256,256)
    ids=torch.zeros(1,192,dtype=torch.long);ids[0,:5]=torch.tensor([2,32,123,345,3])
    encoder=Encoder(root).eval()
    text=quantize(load_component(root,"text_encoder","modeling_auroraimg2_text.py","AuroraTextEncoder"))
    velocity=Velocity(quantize(load_component(root,"transformer","modeling_auroraimg2.py","AuroraTransformer2DModel"))).eval()
    with torch.no_grad():
        z=encoder(image);context,mask=text(ids)
    # A small pinned end-to-end reference fixture for browser/backend checks.
    # Compare uniformly spaced samples of every output, with full finite/shape checks in JS.
    def signature(t):
        a=t.detach().cpu().numpy().reshape(-1)
        ix=np.linspace(0,len(a)-1,min(256,len(a)),dtype=np.int64)
        return dict(length=len(a),indices=ix.tolist(),values=a[ix].astype(float).tolist())
    with torch.no_grad():
        v,features,block12=velocity(z,torch.tensor([.5]),context,mask)
        null=text.null_prompt.detach().float().reshape(1,192,512)
        null_mask=torch.ones(1,192,dtype=torch.bool)
        nv,nf,nb=velocity(z,torch.tensor([.5]),null,null_mask)
        gradient=2*v.reshape(128,256)@features.reshape(256,512)/v.numel()
    self_test=dict(latent=signature(z),context=signature(context),velocity=signature(v),features=signature(features),block12=signature(block12),gradient=signature(gradient),null_velocity=signature(nv),null_features=signature(nf),null_block12=signature(nb))
    parity={}
    parity["encoder"]=export(encoder,(image,),["image"],["latent"],out/"encoder.onnx")
    parity["text"]=export(text,(ids,),["ids"],["context","mask"],out/"text.onnx")
    parity["velocity"]=export(velocity,(z,torch.tensor([.5]),context,mask),["latent","timestep","context","mask"],["velocity","features","block12"],out/"velocity.onnx")
    shutil.copyfile(root/"tokenizer"/"tokenizer.json",out/"tokenizer.json")
    names=["encoder.onnx","text.onnx","velocity.onnx","tokenizer.json"]
    files=[dict(name=n,bytes=(out/n).stat().st_size,sha256=hashlib.file_digest(open(out/n,"rb"),"sha256").hexdigest()) for n in names]
    if sum(f["bytes"] for f in files)>300_000_000:raise RuntimeError("Storage target exceeded; inspect constant folding/weight types before publishing")
    manifest=dict(schema="preflight-aurora100-assets-v1",model=MODEL,revision=REV,files=files,
                  graph_contract="aurora100-flow-head-v2",null_context_b64=base64.b64encode(null.cpu().numpy().astype("<f4").tobytes()).decode("ascii"),precision="INT8/FP16 storage, FP32 arithmetic",
                  parity_relative_rms=parity,self_test=self_test,encoder_reference="custom mean-patchify-BN path; upstream encoder parity pending")
    (out/"manifest.json").write_text(json.dumps(manifest,indent=2))
if __name__=="__main__":main()
