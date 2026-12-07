# Mirage Gauntlet — experiment 1

Standalone local companion for Dataset Preflight. The hosted Civitai block is unchanged: it cannot directly launch the Python runtime. This experiment never submits Civitai requests or changes dataset files, ratings, or keep/remove decisions. The SDK downloads the runtime and weights on first use; subsequent inference is local. Anonymous SDK telemetry is disabled via CACTUS_TELEMETRY=0.

## Run on Windows

From the repository root:

```powershell
py -3 -m venv .mirage-venv
.\.mirage-venv\Scripts\python.exe -m pip install -r experiments/requirements-mirage.txt
.\.mirage-venv\Scripts\python.exe experiments/mirage_gauntlet.py
```

The final command opens a folder picker. Put exactly ten representative images (ideally five known-good, five known-poor; include some difficult but useful images) in a folder, with optional matching .txt captions. Alternatively pass a folder path as the first argument. If it contains more than ten images, the runner selects a repeatable random sample with seed 42. The same inputs and seed reproduce the sample; choose exactly ten to control the sample yourself.

Optional `--labels labels.csv` with columns `image,label`, relative paths and labels good/poor/uncertain. Optional `--weights path/to/mirage.cact` records the archive SHA-256; default SDK model identity is not independently pinned. `--output path` selects a new report directory; existing directories are never overwritten. Ctrl+C saves completed stages and exits. A native crash may leave only the flushed JSONL journal; do not treat partial results as complete.

## Stages (all run, including after a failed stage)

1. Technical quality: fixed-scale Laplacian variance, brightness, contrast, clipped fractions, native 8px blockiness proxy.
2. Text detection: OCR text regions, boxes and scores, no automatic watermark conclusion.
3. Subject recognition: open detector output, main-object heuristic, six-choice form with raw probabilities and abstention.
4. Visual clarity: subject visibility form.
5. Composition: framing form, normalized box size, center and edge contact.
6. Obstruction: occlusion form.
7. Subject isolation: polygon mask, union coverage, polygon count and box fill proxy.
8. Attribute recognition: object and region descriptions.
9. Scene comprehension: scene, objects, regions, relations and events.
10. Caption agreement: lexical overlap with the observed description, not semantic entailment; missing captions are unavailable.
11. Transformation consistency: flipped, two resized, two JPEG qualities, two blur levels, subject crop; compare original label probabilities and choices.
12. Recognition stability: alternative question keys and reversed choice order, comparing labels and probability shifts.

These are deliberately uncalibrated signals. No combined score, thresholds, pass/fail, or rejection. Confidence depends on the choice set; abstentions are not zeros. Geometry and lexical proxies can fail on valid unusual images. A small model can confidently misclassify. The ten-image pilot is for refining tests, not establishing production accuracy.

## Reports

Every completed stage is appended and flushed to stages.jsonl, including raw model outputs, options, per-call wall time, image and caption hashes, status and metrics. report.json collects the records; stages.csv offers one row per image and stage; report.html is a local expandable stage-by-stage view. manifest.json records selection, versions and startup metadata. Reports can contain private filenames, OCR text, captions tokens and model descriptions; inspect before sharing. No image bytes are embedded. Send report.json for analysis, or stages.jsonl if interrupted.

## Verification

`python -m unittest discover -s tests -p test_mirage_gauntlet.py` uses a mock Mirage API and synthetic images. It does not prove model quality or real runtime compatibility. Actual Windows execution is the next gate.

API references: https://github.com/cactus-compute/cactus/blob/main/llms.txt and https://www.cactuscompute.com/blog/mirage ; probabilities are conditional on alternatives: https://www.cactuscompute.com/blog/structured-perception .
