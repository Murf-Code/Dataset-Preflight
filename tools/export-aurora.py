"""Developer-only exporter. Browser users never run Python.
Pinned upstream Apache-2.0 model; export frozen graphs and check ONNX parity.
"""
import importlib.util
import json
import hashlib
import pathlib
import shutil
import argparse
import numpy as np
import torch
import onnx
import onnxruntime as ort
from huggingface_hub import snapshot_download
from safetensors.torch import load_file
from tokenizers import Tokenizer

MODEL = "AuroraAI-Research/AuroraIMG-6M"
REV = "3d66743c3139d034b832a670d067221f5d544bbb"

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default=".cache/aurora-probe")
    args = parser.parse_args()
    out = pathlib.Path(args.output)
    out.mkdir(parents=True, exist_ok=True)
    (out / "manifest.json").unlink(missing_ok=True)
    root = pathlib.Path(snapshot_download(MODEL, revision=REV, allow_patterns=[
        "pipeline.py", "tokenizer.json", "vae/config.json", "vae/diffusion_pytorch_model.safetensors",
        "text_encoder/config.json", "text_encoder/diffusion_pytorch_model.safetensors",
        "unet/diffusion_pytorch_model.safetensors"]))
    # The pinned custom pipeline was reviewed; never execute arbitrary revisions.
    spec = importlib.util.spec_from_file_location("aurora_pinned", root / "pipeline.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    cfg = json.loads((root / "vae/config.json").read_text())
    tc = json.loads((root / "text_encoder/config.json").read_text())
    vae = mod.VAE(lat_mu=cfg["lat_mu"], lat_sd=cfg["lat_sd"])
    text = mod.TextEncoder(**{k: tc[k] for k in ("vocab", "d", "layers")})
    den = mod.Denoiser()
    for model, folder in [(vae,"vae"), (text,"text_encoder"), (den,"unet")]:
        model.load_state_dict(load_file(str(root / folder / "diffusion_pytorch_model.safetensors")), strict=True)
        model.eval().requires_grad_(False)
    torch.set_num_threads(2)
    torch.manual_seed(42)
    class Encoder(torch.nn.Module):
        def forward(self, x):
            return vae.encode(x)
    class Text(torch.nn.Module):
        def forward(self, ids, mask):
            return text(ids, mask)
    class Velocity(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.model = den
        def forward(self, x, timestep, ctx, mask):
            # Capture the final convolution input while retaining the original forward.
            values = []
            hook = self.model.head[2].register_forward_pre_hook(lambda _, a: values.append(a[0]))
            try:
                v = self.model(x, timestep, ctx, mask)
                return v, values[0]
            finally:
                hook.remove()
    # Register captured encoder modules so export treats weights as parameters, not arbitrary constants.
    enc = Encoder(); enc.add_module("vae", vae)
    txt = Text(); txt.add_module("text", text)
    vel = Velocity()
    ids = torch.zeros((1,64), dtype=torch.int64); ids[0,:3] = torch.tensor([1,42,2])
    mask = ids != 0
    rgb = torch.rand(1,3,64,64)*2-1
    z = torch.randn(1,8,16,16)
    ctx = text(ids,mask)
    entries = [
        ("encoder", enc, (rgb,), ["image"], ["mean","logvar"]),
        ("text", txt, (ids,mask), ["ids","mask"], ["context"]),
        ("velocity", vel, (z,torch.tensor([500.]),ctx,mask), ["latent","timestep","context","mask"], ["velocity","features"])]
    parity = {}
    with torch.no_grad():
        for name, model, inputs, ins, outs in entries:
            path = out / (name+".onnx")
            torch.onnx.export(model, inputs, str(path), input_names=ins, output_names=outs, opset_version=17, dynamo=False)
            onnx.checker.check_model(str(path))
            session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
            expected = model(*inputs); expected = expected if isinstance(expected,tuple) else (expected,)
            actual = session.run(None, {n:x.numpy() for n,x in zip(ins,inputs)})
            errors = []
            for a,b in zip(actual,expected):
                b=b.numpy()
                np.testing.assert_allclose(a,b,rtol=2e-3,atol=2e-4)
                errors.append(float(np.max(np.abs(a-b))))
            parity[name]=errors
    shutil.copyfile(root / "tokenizer.json",out / "tokenizer.json")
    tok=Tokenizer.from_file(str(root / "tokenizer.json"))
    samples=[{"text":s,"ids":tok.encode(s,add_special_tokens=False).ids[:62]} for s in ["a dog running", "fox, blue eyes, black fur", "a red panda", ""]]
    files={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in [out/"encoder.onnx",out/"text.onnx",out/"velocity.onnx",out/"tokenizer.json"]}
    manifest={"schema":"aurora-probe-assets-v1","model":MODEL,"revision":REV,"lat_mu":cfg["lat_mu"],"lat_sd":cfg["lat_sd"],"files":files,"tokenizer_examples":samples,"onnx_parity_max_abs":parity}
    (out/"manifest.json").write_text(json.dumps(manifest,indent=2))
    print(json.dumps(manifest,indent=2))
if __name__=="__main__":
    main()
