# Experiment 6 — browser-local multi-model comparison

Default 50 images, seed 42, captions on. Use the same original images and import Experiment 5 JSON using "Import prior Mirage report / labels". Matching image and caption SHA-256, pinned Mirage model/engine, caption access and trigger are required before reuse. Import does not change Keep/Remove. Research labels are optional; label all 50 via Quick Review for meaningful comparison.

## Model inventory
The prior repository contained one browser-local AI model (Mirage); the 26 provider presets in model-policy.js are external paid workflows and remain completely unchanged. Experiment 6 adds two independently loadable, pinned browser-local ONNX models using Transformers.js 3.8.1, single-threaded WASM. No credentials, paid submissions or image/caption uploads.

- Mirage Cactus 4.1.4 / 22 MB; reuse or run blind + keyword descriptions.
- CLIP ViT-B/32 (MIT), Xenova/clip-vit-base-patch32 at 6ef1ebc8b0766a7a8d11b146462c99cdf74dd22d, q8 split vision/text weights (~154 MB), default enabled. Supports raw normalized embedding cosine; not calibrated probabilities.
- ViT-GPT2 captioner (Apache-2.0), Xenova/vit-gpt2-image-captioning at 918fd8579b3bda533eb09955c1ab5ac25bafaf7a, q8 (~247 MB), optional checkbox, disabled by default to avoid unnecessary download. Blind generated text and token comparison; never edits captions. Not BLIP.
- Classical CV, existing fingerprint distance, regional measurements.

Other candidate models including MobileCLIP, artwork-specific taggers and BLIP are not integrated in this first comparison. We selected established ONNX exports with explicit licenses; actual compatibility and speed need browser testing.

## Stages
Technical measurements; Mirage inventory and localization; CLIP full image vs bounded caption chunks, shuffled captions and subject alternatives; CLIP crop vs identical text queries; 10-image blank and strong-blur controls; optional independent captioner; embedding nearest neighbors. Imported Experiment 5 reference boxes are treated as unverified crop candidates. No ground-truth annotation, false-rejection policy or calibrated hybrid score is claimed. Shuffled captions may share legitimate concepts. Every stage returns measured, unavailable, skipped, or error; a model-load failure does not abort other models. Stop exports partial logs; in-flight third-party model download or inference may finish before abort is honored. Models are loaded sequentially and disposed before switching.

## Runtime packaging
The developer build prepares the exact npm browser distribution with npm pack (no lifecycle scripts), verifies the tarball against npm-reported integrity and stores per-file hashes in the excluded .cache directory. Published build includes the pinned JS, WASM loader and ~21 MB WASM binary as static assets. Source submission stays small; models are never packaged. The dev server serves only explicit runtime asset names and prepares them on first request. No external executable module import at user runtime; remote model files are pinned by revision, not independently checksum-verified in this prototype. Browser Cache API is used only when permitted; opaque sandbox can force repeat downloads. Actual Civitai deployed-asset limits and live host behavior remain unverified; don't relax sandbox privileges. Use the 10-image option for initial smoke testing and the 50-image option for matched research. No extra end-user install.

Sources: https://huggingface.co/Xenova/clip-vit-base-patch32/tree/6ef1ebc8b0766a7a8d11b146462c99cdf74dd22d/onnx ; https://huggingface.co/Xenova/vit-gpt2-image-captioning/tree/918fd8579b3bda533eb09955c1ab5ac25bafaf7a/onnx ; https://github.com/huggingface/transformers.js/tree/3.8.1 ; https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/
