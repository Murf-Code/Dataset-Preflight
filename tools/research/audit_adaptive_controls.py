"""Native CPU smoke on procedurally generated images with matched noise.

python tools/research/audit_adaptive_controls.py MODEL_DIR OUTPUT.json
Requires onnxruntime, tokenizers, numpy and Pillow. Uses verified v2 assets and
no source photos. Two independent caption-conditioned banks, not the browser's
cross-conditioning verdict. Run from a local research environment.
"""
import hashlib
import io
import json
from pathlib import Path
import sys

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
from tokenizers import Tokenizer


def scene(seed, simple=False):
    r = np.random.default_rng(seed)
    pixels = r.integers(25, 120, (256, 256, 3), dtype=np.uint8)
    image = Image.fromarray(pixels).filter(ImageFilter.GaussianBlur(6))
    draw = ImageDraw.Draw(image)
    x, y = r.integers(40, 90, 2)
    draw.ellipse((x, y, x+110, y+110), fill=(220, 120, 60), outline=(245, 210, 170), width=4)
    if not simple:
        for _ in range(24):
            a, b = r.integers(2, 226, 2)
            draw.line((a,b,a+28,b+18), fill=tuple(map(int,r.integers(30,240,3))), width=2)
    return image


def variants(image, seed):
    r = np.random.default_rng(seed+591)
    a = np.asarray(image)
    shuffled = np.zeros_like(a)
    for i, j in enumerate(r.permutation(16)):
        shuffled[i//4*64:i//4*64+64,i%4*64:i%4*64+64] = a[j//4*64:j//4*64+64,j%4*64:j%4*64+64]
    buffer = io.BytesIO()
    image.save(buffer, format='JPEG', quality=4)
    overlay = image.copy()
    draw = ImageDraw.Draw(overlay)
    for y in range(0, 235, 32):
        draw.rectangle((0,y,255,y+13), fill=(245,245,245))
        draw.text((20,y), 'SYNTHETIC OVERLAY   SYNTHETIC OVERLAY', fill=(0,0,0))
    return dict(original=image, moderate_blur=image.filter(ImageFilter.GaussianBlur(2)),
                severe_blur=image.filter(ImageFilter.GaussianBlur(12)),
                noise=Image.fromarray(np.clip(a.astype(float)+r.normal(0,55,a.shape),0,255).astype(np.uint8)),
                jpeg=Image.open(buffer).convert('RGB'), shuffled_regions=Image.fromarray(shuffled),
                caption_mismatch=image, overlay=overlay, low_detail=scene(seed, simple=True),
                brightness=ImageEnhance.Brightness(image).enhance(1.12),
                contrast=ImageEnhance.Contrast(image).enhance(1.12))


def cosine(g, center):
    return float(np.dot(g,center)/(np.linalg.norm(g)*np.linalg.norm(center)))


def main(root, output):
    manifest=json.loads((root/'manifest.json').read_text())
    assert manifest['graph_contract']=='aurora100-flow-head-v2'
    for item in manifest['files']:
        with (root/item['name']).open('rb') as f:
            assert hashlib.file_digest(f,'sha256').hexdigest()==item['sha256']
    opts=ort.SessionOptions()
    opts.intra_op_num_threads=4
    opts.inter_op_num_threads=1
    opts.graph_optimization_level=ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
    encoder, text, model=[ort.InferenceSession(str(root/(name+'.onnx')),opts,providers=['CPUExecutionProvider']) for name in ['encoder','text','velocity']]
    tokenizer=Tokenizer.from_file(str(root/'tokenizer.json'))
    def context(c):
        ids=([2]+tokenizer.encode(' '+c,add_special_tokens=False).ids[:190]+[3])
        return text.run(None,{'ids':np.array([ids+[0]*(192-len(ids))],dtype=np.int64)})
    correct=context('orange circle, abstract drawing, geometric pattern')
    wrong=context('a green bicycle beside a parked truck in a snowy city')
    calls=0
    def measure(image, seed, conditioning):
        nonlocal calls
        pixels=np.moveaxis(np.asarray(image).astype(np.float32)/127.5-1,-1,0)[None]
        z,=encoder.run(None,{'image':pixels})
        ctx,mask=conditioning
        gradients=[]
        for bank in range(4):
            accum=[]
            for t in (.5,.7):
                noise=np.random.default_rng(seed*10009+bank*130003+int(t*10)).standard_normal(z.shape,dtype=np.float32)
                v,h,_=model.run(None,{'latent':(1-t)*z+t*noise,'timestep':np.array([t],dtype=np.float32),'context':ctx,'mask':mask})
                accum.append(((v-(noise-z)).reshape(128,256)@h.reshape(256,512)).reshape(-1)*(2/32768))
                calls+=1
            gradients.append(np.mean(accum,axis=0))
        return gradients
    anchors=[measure(scene(i),i,correct) for i in range(1,9)]
    centers=[np.mean([a[b] for a in anchors],axis=0) for b in (1,3)]
    rows=[]
    for seed in [31,32,33]:
        original=None
        for kind, image in variants(scene(seed),seed).items():
            g=measure(image,seed,wrong if kind=='caption_mismatch' else correct)
            scores=[cosine(g[b],center) for b,center in zip((0,2),centers)]
            if kind=='original': original=scores
            rows.append(dict(family=seed,variant=kind,score=scores,paired_delta=[a-b for a,b in zip(scores,original)]))
        print('Measured family',seed,'denoiser calls',calls,flush=True)
    output.write_text(json.dumps(dict(model_revision=manifest['revision'],anchor_count=len(anchors),calls=calls,
                                      limitations='Procedural color/shape scenes, 3 matched families, caption only, fixed clean anchors; no LoRA labels.',records=rows),indent=2))


if __name__=='__main__':
    main(*map(Path,sys.argv[1:]))
