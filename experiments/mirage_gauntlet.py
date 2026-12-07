"""Experimental, read-only ten-image Mirage gauntlet. No automatic rejection."""
import argparse
import csv
import hashlib
import html
import importlib.metadata
import io
import json
import math
import os
import platform
import random
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps

SCHEMA = "preflight-mirage-gauntlet-v1"
STAGES = (
    "technical_quality", "text_detection", "subject_recognition", "visual_clarity",
    "composition", "obstruction", "subject_isolation", "attribute_recognition",
    "scene_comprehension", "caption_agreement", "transformation_consistency",
    "recognition_stability",
)
SUBJECTS = ["person", "animal", "vehicle", "object", "landscape", "other"]
EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
LIMIT = 10
MAX_PIXELS = 64 * 1024 * 1024
MAX_BYTES = 64 * 1024 * 1024
STOP_WORDS = set("a an the and or with in on at of to is are as for from by this that it".split())


def digest(data):
    return hashlib.sha256(data).hexdigest()


def clean(value):
    """Do not write NaN/Infinity to JSON; retain unavailable as null."""
    if isinstance(value, dict):
        return {str(k): clean(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [clean(v) for v in value]
    if isinstance(value, np.generic):
        return clean(value.item())
    if isinstance(value, float) and not math.isfinite(value):
        return None
    return value


def dump(value):
    return json.dumps(clean(value), ensure_ascii=False, allow_nan=False)


def probability(value):
    return float(value) if isinstance(value, (float, int)) and not isinstance(value, bool) and math.isfinite(value) and 0 <= value <= 1 else None


def form_answer(raw, key):
    item = raw.get("form", {}).get(key)
    if not isinstance(item, dict):
        raise ValueError("Missing structured form field: " + key)
    probs = item.get("probabilities")
    probs = {str(k): probability(v) for k, v in probs.items()} if isinstance(probs, dict) else {}
    chosen = item.get("value")
    selected = probs.get(str(chosen)) if chosen is not None else None
    ranked = sorted((v for k, v in probs.items() if k != "-" and v is not None), reverse=True)
    return {"value": chosen, "selected_probability": selected, "abstain_probability": probs.get("-"),
            "best_non_abstain_probability": ranked[0] if ranked else None,
            "margin": ranked[0] - ranked[1] if len(ranked) > 1 else None,
            "probabilities": probs, "abstained": chosen is None or chosen == "-"}


def bbox(obj):
    b = obj.get("bbox")
    if not isinstance(b, (list, tuple)) or len(b) != 4:
        return None
    if not all(isinstance(x, (int, float)) and math.isfinite(x) and 0 <= x <= 1000 for x in b):
        return None
    x0, y0, x1, y1 = b
    return [x0, y0, x1, y1] if x1 > x0 and y1 > y0 else None


def area(box):
    return (box[2] - box[0]) * (box[3] - box[1]) / 1_000_000 if box else None


def objects(raw):
    items = raw.get("objects")
    if not isinstance(items, list):
        raise ValueError("No objects list in Mirage response")
    return [o for o in items if isinstance(o, dict)]


def main_object(items):
    """Heuristic only: combine box area and detector score, not identity confidence."""
    valid = [o for o in items if bbox(o)]
    return max(valid, key=lambda o: area(bbox(o)) * (probability(o.get("score")) or 0.0), default=None)


def tokens(value):
    return set(re.findall(r"\b[\w-]+\b", str(value).casefold())) - STOP_WORDS


def pixel_metrics(im):
    # Fixed analysis scale makes comparisons less dependent on source resolution.
    g = im.convert("L")
    g.thumbnail((512, 512), Image.Resampling.LANCZOS)
    a = np.asarray(g, dtype=np.float64) / 255.0
    if min(a.shape) < 3:
        raise ValueError("Image too small for quality metrics")
    lap = a[:-2, 1:-1] + a[2:, 1:-1] + a[1:-1, :-2] + a[1:-1, 2:] - 4*a[1:-1, 1:-1]
    # JPEG blockiness proxy on unresized pixels, capped to avoid large allocations.
    native = np.asarray(im.convert("L").crop((0, 0, min(im.width, 1024), min(im.height, 1024))), dtype=np.float64)
    diffs = []
    for v in (native, native.T):
        d = np.abs(np.diff(v, axis=1))
        idx = np.arange(d.shape[1])
        border = idx % 8 == 7
        if border.any() and (~border).any():
            diffs.append(float(d[:, border].mean() - d[:, ~border].mean()))
    return {"width": im.width, "height": im.height, "megapixels": im.width*im.height/1e6,
            "analysis_size": list(g.size), "laplacian_variance": float(lap.var()),
            "brightness": float(a.mean()), "contrast_std": float(a.std()),
            "dark_fraction": float((a <= .02).mean()), "bright_fraction": float((a >= .98).mean()),
            "blockiness_proxy": float(np.mean(diffs)) if diffs else None,
            "blockiness_note": "8px boundary discontinuity, top-left native crop; not a compression diagnosis"}


def polygons(mask):
    # Accept nested point pairs and flat coordinate lists. Unsupported shapes stay unmeasured.
    if isinstance(mask, dict):
        for k in ("polygons", "polygon", "points", "coordinates"):
            if k in mask:
                return polygons(mask[k])
        return []
    if not isinstance(mask, (list, tuple)) or not mask:
        return []
    num = lambda x: isinstance(x, (int, float)) and math.isfinite(x) and 0 <= x <= 1000
    if len(mask) >= 3 and all(isinstance(p, (list, tuple)) and len(p) == 2 and all(num(x) for x in p) for p in mask):
        return [mask]
    if len(mask) >= 6 and len(mask) % 2 == 0 and all(num(x) for x in mask):
        return [[mask[i:i+2] for i in range(0, len(mask), 2)]]
    return [p for part in mask for p in polygons(part)]


def mask_metrics(obj):
    from PIL import ImageDraw
    if obj is None:
        return {"coverage": None, "components": None, "bbox_fill": None}
    ps = polygons(obj.get("mask"))
    if not ps:
        return {"coverage": None, "components": None, "bbox_fill": None}
    grid = Image.new("1", (256, 256))
    draw = ImageDraw.Draw(grid)
    for p in ps:
        draw.polygon([(round(x*255/1000), round(y*255/1000)) for x,y in p], fill=1)
    coverage = float(np.asarray(grid).mean())
    ba = area(bbox(obj))
    return {"coverage": coverage, "polygon_count": len(ps), "bbox_fill": coverage/ba if ba else None,
            "note": "Rasterized union; polygon count is not verified connected-component count"}


def crop_subject(im, obj):
    b = bbox(obj) if obj else None
    if not b:
        return None
    x0,y0,x1,y1 = b
    # Include 10% box margin, preserving image boundaries.
    dx,dy = (x1-x0)*.1, (y1-y0)*.1
    return im.crop((max(0, int((x0-dx)*im.width/1000)), max(0, int((y0-dy)*im.height/1000)),
                    min(im.width, math.ceil((x1+dx)*im.width/1000)), min(im.height, math.ceil((y1+dy)*im.height/1000))))


def transformed(im, main):
    yield "flip", ImageOps.mirror(im)
    for size in (384, 192):
        v = im.copy()
        v.thumbnail((size,size), Image.Resampling.LANCZOS)
        yield "resize_" + str(size), v
    for quality in (60, 25):
        v = io.BytesIO()
        im.save(v, "JPEG", quality=quality)
        v.seek(0)
        with Image.open(v) as jpg:
            yield "jpeg_" + str(quality), jpg.convert("RGB")
    # Blur scaled to source dimensions so a 4k image is not tested with a tiny kernel.
    for radius in (1.5, 4.0):
        yield "blur_" + str(radius), im.filter(ImageFilter.GaussianBlur(radius * max(im.size)/512))
    crop = crop_subject(im, main)
    if crop is not None:
        yield "subject_crop", crop
    else:
        yield "subject_crop", None


def comparison(base, other):
    a, b = base["value"], other["value"]
    if base["abstained"] or other["abstained"]:
        match = None
    else:
        match = a == b
    p0 = base["probabilities"].get(str(a))
    p1 = other["probabilities"].get(str(a))
    return {"same_label": match, "original_label_probability": p1,
            "original_label_probability_delta": p1-p0 if a is not None and p0 is not None and p1 is not None else None}


class Gauntlet:
    def __init__(self, model):
        self.model = model
        self.calls = []

    def call(self, method, image, *args, **kwargs):
        start = time.perf_counter()
        entry = {"method": method, "args": args, "options": kwargs, "image_size": list(image.size)}
        self.calls.append(entry)
        try:
            result = getattr(self.model, method)(image, *args, **kwargs)
            if not isinstance(result, dict) or result.get("error"):
                raise ValueError("Unexpected Mirage response: " + str(result)[:300])
            entry["raw"] = result
            return result
        except Exception as exc:
            entry["error"] = f"{type(exc).__name__}: {exc}"
            raise
        finally:
            entry["elapsed_ms"] = round((time.perf_counter()-start)*1000, 3)

    def classify(self, im, key, options):
        return form_answer(self.call("extract", im, {key: {"enum": options}}), key)

    def stage(self, name, im, ctx):
        if name == "technical_quality":
            return pixel_metrics(im)
        if name == "text_detection":
            raw = self.call("describe", im, sections=["text"], fields=["bbox", "score"], text_conf=.1)
            text = raw.get("text")
            if not isinstance(text, list):
                raise ValueError("No text list in Mirage response")
            return {"regions": text, "count": len(text), "note": "Visible text is not automatically a watermark; Latin OCR only."}
        if name == "subject_recognition":
            raw = self.call("describe", im, sections=["objects"], fields=["bbox","score"], conf=.1)
            items = objects(raw)
            ctx["main"] = main_object(items)
            ans = self.classify(im, "main_subject", SUBJECTS)
            ctx["subject"] = ans
            return {"classification": ans, "objects": items, "main_object": ctx["main"],
                    "detector_scores": [probability(o.get("score")) for o in items]}
        if name == "visual_clarity":
            return {"clarity": self.classify(im, "main_subject_visibility", ["clear","partly clear","unclear"]),
                    "note": "Semantic visibility prediction, not calibrated sharpness."}
        if name == "composition":
            main = ctx.get("main")
            b = bbox(main) if main else None
            return {"framing": self.classify(im, "subject_framing", ["close up","medium shot","wide shot","cropped","unclear"]),
                    "box_coverage": area(b), "center": [(b[0]+b[2])/2000,(b[1]+b[3])/2000] if b else None,
                    "touches_border": any(v<=5 for v in b[:2]) or any(v>=995 for v in b[2:]) if b else None}
        if name == "obstruction":
            return {"occlusion": self.classify(im, "main_subject_occlusion", ["unobstructed","partly obstructed","mostly obstructed","unclear"])}
        if name == "subject_isolation":
            raw = self.call("describe", im, sections=["objects"], fields=["bbox","score","mask"], mask_format="polygons", conf=.1)
            obs = objects(raw)
            main = main_object(obs)
            # Match the previously selected candidate by name and geometry when possible.
            prev = ctx.get("main")
            if prev:
                candidates = [o for o in obs if o.get("name") == prev.get("name") and bbox(o)]
                if candidates:
                    main = min(candidates, key=lambda o: sum(abs(a-b) for a,b in zip(bbox(o),bbox(prev))))
            return {"object": main, **mask_metrics(main)}
        if name == "attribute_recognition":
            raw = self.call("describe", im, sections=["objects","regions"], conf=.1)
            items = objects(raw)
            return {"objects": [{"name": o.get("name"), "description": o.get("description")} for o in items],
                    "regions": raw.get("regions"), "note": "Observed attributes are predictions; missing details are not failures."}
        if name == "scene_comprehension":
            raw = self.call("describe", im, sections=["scene","objects","regions","relations","events"], conf=.1)
            ctx["scene"] = raw
            return {k: raw.get(k) for k in ("scene","objects","regions","relations","events")}
        if name == "caption_agreement":
            if not ctx.get("caption"):
                return {"status": "unavailable", "reason": "No nonempty matching caption"}
            raw = ctx.get("scene")
            if raw is None:
                raw = self.call("describe", im, sections=["scene","objects","regions","relations","events"])
            # Grounded lexical proxy, not a semantic entailment model.
            observed = tokens(dump({k: raw.get(k) for k in ("scene","objects","regions","relations","events")}))
            expected = tokens(ctx["caption"])
            if not expected:
                return {"status":"unavailable", "reason":"No meaningful caption tokens"}
            return {"caption_token_count":len(expected), "matched_tokens":sorted(expected & observed),
                    "unmatched_tokens":sorted(expected-observed), "lexical_coverage":len(expected & observed)/len(expected),
                    "note":"Lexical overlap only; trigger words, synonyms and unsupported attributes can reduce coverage."}
        if name == "transformation_consistency":
            base = ctx.get("subject")
            if base is None:
                base = self.classify(im, "main_subject", SUBJECTS)
            variants = {}
            for tag, v in transformed(im, ctx.get("main")):
                if v is None:
                    variants[tag] = {"status":"unavailable", "reason":"No usable subject box"}
                    continue
                try:
                    ans = self.classify(v, "main_subject", SUBJECTS)
                    variants[tag] = {"status":"measured", "answer":ans, **comparison(base, ans), "size":list(v.size)}
                except Exception as exc:
                    variants[tag] = {"status":"error", "error":f"{type(exc).__name__}: {exc}"}
            measured = [v for v in variants.values() if v.get("same_label") is not None]
            return {"baseline":base, "variants":variants, "comparable_count":len(measured),
                    "agreement":sum(v["same_label"] for v in measured)/len(measured) if measured else None,
                    "note":"Crop changes context; blur and compression are deliberate stresses, not automatic rejection tests."}
        if name == "recognition_stability":
            base = ctx.get("subject") or self.classify(im, "main_subject", SUBJECTS)
            variants = {}
            for key, opts in (("primary_subject", SUBJECTS), ("dominant_subject", SUBJECTS),
                              ("main_subject", list(reversed(SUBJECTS)))):
                tag = key if key != "main_subject" else "reversed_choices"
                try:
                    ans = self.classify(im, key, opts)
                    variants[tag] = {"status":"measured","answer":ans,**comparison(base,ans)}
                except Exception as exc:
                    variants[tag] = {"status":"error","error":str(exc)}
            comparable = [v for v in variants.values() if v.get("same_label") is not None]
            return {"baseline":base, "variants":variants, "comparable_count":len(comparable),
                    "agreement":sum(v["same_label"] for v in comparable)/len(comparable) if comparable else None}
        raise ValueError("Unknown stage " + name)

    def run_stage(self, name, im, ctx):
        self.calls = []
        start = time.perf_counter()
        try:
            summary = self.stage(name, im, ctx)
            status = summary.pop("status", "measured")
            if "variants" in summary and any(v.get("status") != "measured" for v in summary["variants"].values()):
                status = "partial"
        except Exception as exc:
            status, summary = "error", {"error":f"{type(exc).__name__}: {exc}"}
        return {"stage":name, "status":status, "elapsed_ms":round((time.perf_counter()-start)*1000,3),
                "summary":summary, "calls":self.calls}


def sample(folder, seed):
    # Stable selection without replacement; exclude symlinks and generated report directories.
    files = sorted((p for p in folder.rglob("*") if p.is_file() and not p.is_symlink()
                    and p.suffix.lower() in EXTENSIONS and not any(q.startswith("mirage-results") for q in p.relative_to(folder).parts)),
                   key=lambda p:p.relative_to(folder).as_posix().casefold())
    if len(files) < LIMIT:
        raise ValueError(f"Need at least {LIMIT} supported images; found {len(files)}")
    return random.Random(seed).sample(files, LIMIT) if len(files) > LIMIT else files


def labels_from(path):
    if not path:
        return {}
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    out = {}
    for r in rows:
        k, v = r["image"].replace("\\","/"), r["label"].strip().lower()
        if v not in {"good","poor","uncertain"} or k in out:
            raise ValueError("Labels CSV must contain unique image paths and good/poor/uncertain labels")
        out[k] = v
    return out


def write_reports(output, meta, rows):
    report = {"schema":SCHEMA, "metadata":meta, "stages":list(STAGES), "results":rows}
    (output/"report.json").write_text(json.dumps(clean(report),indent=2,ensure_ascii=False,allow_nan=False),encoding="utf-8")
    with (output/"stages.csv").open("w",encoding="utf-8-sig",newline="") as f:
        fields = ["image","sha256","label","stage","status","elapsed_ms","model_calls","summary_json"]
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for r in rows:
            # Avoid formula execution if opened in Excel.
            safe = lambda s: "'"+s if isinstance(s,str) and s.startswith(("=","+","-","@","\t","\r","\n")) else s
            w.writerow({**{k:safe(r.get(k)) for k in fields[:6]}, "model_calls":len(r.get("calls",[])),
                        "summary_json":dump(r.get("summary",{}))})
    esc = lambda x: html.escape(str(x))
    grouped = {name:[r for r in rows if r["stage"]==name] for name in STAGES}
    contents = []
    for name, records in grouped.items():
        contents.append("<h2>"+esc(name.replace("_"," ").title())+"</h2>")
        for r in records:
            title = f'{r["image"]} | {r.get("label") or "unlabeled"} | {r["status"]} | {r["elapsed_ms"]} ms'
            contents.append("<details><summary>"+esc(title)+"</summary><pre>"+esc(json.dumps(clean(r),indent=2,ensure_ascii=False))+"</pre></details>")
    (output/"report.html").write_text("<!doctype html><meta charset=utf-8><title>Mirage Gauntlet</title><style>body{font:15px system-ui;background:#15181d;color:#eee;max-width:1100px;margin:32px auto;padding:16px}details{background:#242932;border-radius:6px;padding:10px;margin:5px 0}summary{cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere;color:#cbd5e1}h2{margin-top:32px}</style><h1>Mirage Gauntlet — research only</h1><p>"+esc(f'{len(rows)} stage records; no automatic image decisions. Raw model outputs and captions may be private.')+"</p>"+"".join(contents),encoding="utf-8")


def run(folder, output, model, seed=42, labels=None, metadata=None):
    folder = folder.resolve()
    paths = sample(folder, seed)
    output.mkdir(parents=True, exist_ok=False)
    labels = labels or {}
    meta = {"schema":SCHEMA,"seed":seed,"image_count":LIMIT,"started_utc":datetime.now(timezone.utc).isoformat(),
            "selected":[p.relative_to(folder).as_posix() for p in paths],"model":"Cactus-Compute/mirage",
            "experimental":True, "selection":"seeded uniform sample without replacement; explicit ten-image folder recommended",
            **(metadata or {})}
    (output/"manifest.json").write_text(json.dumps(meta,indent=2),encoding="utf-8")
    runner, rows = Gauntlet(model), []
    try:
        with (output/"stages.jsonl").open("x", encoding="utf-8") as journal:
            for i,p in enumerate(paths,1):
                rel = p.relative_to(folder).as_posix()
                key = {"image":rel,"sha256":None,"label":labels.get(rel)}
                try:
                    if p.stat().st_size > MAX_BYTES:
                        raise ValueError("Image exceeds byte limit")
                    data = p.read_bytes()
                    key["sha256"] = digest(data)
                    with Image.open(io.BytesIO(data)) as source:
                        if source.width*source.height > MAX_PIXELS:
                            raise ValueError("Image exceeds pixel limit")
                        im = ImageOps.exif_transpose(source).convert("RGB")
                    side = p.with_suffix(".txt")
                    cap = side.read_bytes() if side.is_file() and not side.is_symlink() and side.stat().st_size<=1024*1024 else b""
                    caption = cap.decode("utf-8-sig",errors="replace").strip()
                    ctx = {"caption":caption}
                    key["caption_sha256"] = digest(cap) if cap else None
                    error = None
                except Exception as exc:
                    error = f"{type(exc).__name__}: {exc}"
                for name in STAGES:
                    result = runner.run_stage(name, im, ctx) if error is None else {"stage":name,"status":"unavailable","elapsed_ms":0,"summary":{"reason":error},"calls":[]}
                    record = clean({**key, **result})
                    rows.append(record)
                    journal.write(dump(record)+"\n")
                    journal.flush()
                    print(f"[{i}/{LIMIT}] {rel} | {name}: {result['status']} ({result['elapsed_ms']} ms)",flush=True)
    finally:
        meta["completed_stage_records"] = len(rows)
        meta["complete"] = len(rows)==LIMIT*len(STAGES)
        write_reports(output,meta,rows)
    return rows


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("folder", type=Path, nargs="?", help="Folder containing at least 10 images and optional .txt captions")
    ap.add_argument("--output",type=Path,help="New report directory")
    ap.add_argument("--seed",type=int,default=42)
    ap.add_argument("--labels",type=Path,help="Optional CSV: image,label (good/poor/uncertain)")
    ap.add_argument("--weights",type=Path,help="Optional local Mirage archive; its SHA-256 will be recorded")
    args = ap.parse_args()
    folder = args.folder
    if folder is None:
        from tkinter import Tk, filedialog
        root = Tk()
        root.withdraw()
        picked = filedialog.askdirectory(title="Choose ten-image Mirage test folder")
        root.destroy()
        if not picked:
            return 0
        folder = Path(picked)
    output = args.output or Path.cwd()/("mirage-results-"+datetime.now().strftime("%Y%m%d-%H%M%S"))
    if not folder.is_dir():
        ap.error("Folder does not exist")
    sample(folder.resolve(),args.seed)
    if output.exists():
        ap.error("Output directory already exists; choose a new one")
    if args.weights and not args.weights.is_file():
        ap.error("Weights file not found")
    # Disable documented anonymous usage telemetry before importing the SDK.
    os.environ["CACTUS_TELEMETRY"] = "0"
    from cactus import Mirage
    print("Loading local Mirage (first use downloads runtime and weights)...",flush=True)
    start = time.perf_counter()
    model = Mirage(weights=str(args.weights)) if args.weights else Mirage()
    meta = {"cactus_compute":importlib.metadata.version("cactus-compute"),
            "pillow":importlib.metadata.version("Pillow"),"numpy":np.__version__,"python":sys.version,
            "platform":platform.platform(),"processor":platform.processor(),
            "model_load_ms":round((time.perf_counter()-start)*1000,3),
            "weights_sha256":digest(args.weights.read_bytes()) if args.weights else None,
            "weights_note":"Default SDK weights not independently fingerprinted" if not args.weights else "Explicit local archive"}
    try:
        run(folder,output,model,args.seed,labels_from(args.labels),meta)
    except KeyboardInterrupt:
        print("\nStopped. Completed stage records are saved.",file=sys.stderr)
        return 130
    finally:
        close = getattr(model,"close",None)
        if callable(close):
            close()
    print("Reports:",output.resolve())
    return 0


if __name__ == "__main__":
    sys.exit(main())
