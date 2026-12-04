# Vision investigation ledger — 2026-12-03

## Release hold
Baseline main: 383bd2879f0b0520824f6632e2b7c5638b80e3c8 (0.10.22). Sol independently reviewed the full synthetic sweep; user supplied the audit in chat. 26 submissions, zero verified passes; 22 released responses, none with correct code; 39 reported Buzz plus two unresolved charges. 114 estimates echoed 30 Buzz. Upload starts spaced >=10 s; upload completion to submit 46–102 ms. No captions. Same app-side hash, host converted source to JPEG. None proves provider-side pixels. Two model pricing rejections and two withheld outputs are separate categories, not vision incompatibility. Two Gemini outputs were incomplete before parsing.

Host reference: https://github.com/civitai/civitai/blob/a3600d3659a59ba0efa8c8ed554e875689c1e4e1/src/server/routers/blocks.router.ts#L14169-L14198
URL refresh: https://github.com/civitai/civitai/blob/6235a4a74e1e0709ec2e1e3f13f682ddc444df35/src/server/services/orchestrator/workflows.ts#L361-L430
Documented contract: https://github.com/civitai/civitai-developer-docs/blob/main/orchestration/recipes/chat-completion.md

## App-side first patch
- Disable broad paid model sweeps in production setup; require a successful single-model diagnostic before grading, including handler guard.
- Preserve recovery of unresolved payment evidence; no assumption that a missing workflow ID means zero cost.
- Preserve nested rate-limit metadata from estimate snapshots; pause instead of skipping model.
- Raise single challenge completion cap to 1024 as a testable mitigation, not established root cause.
- Extend existing preview pixel statistics with local luminance, opaque contrast, clipping fractions and chroma. Very conservative inspect-only flags; no automatic exclusion. Preview statistics are not aesthetic scores or proof of blur.
- No paid requests, no dataset uploads in this work.

## Remote investigation gate
Ask Civitai to trace one existing workflow privately: worker image part, URL fetch HTTP status/MIME/decoded dimensions, provider route/model, outgoing image part, finish reason/token usage. Do not disclose signed URLs, raw withheld output, or credentials. No new paid sweep. If developer requires reproduction, text-only control then one-word color probe with approved public synthetic image and identical freshly uploaded private pixels, same model. Obtain consent and quote for each. A public pass/private fail implicates private-media handling; two failures do not prove model incompatibility. Only after verifying pixels test caption presence, JSON schema, and full grading. Dedicated mediaCaptioning is a separate possible route only after the platform confirms supported moderation-approved caption release.

## Local research milestones
1. Extend pixel metrics (implemented first patch), inspect-only triage; OCR pilot on local images (pending). Keep source images on device. OCR finds text, not proof of watermark.
2. Florence-2-base-ft ONNX captioning pilot; compare SmolVLM-256M instruction-following. Source: https://huggingface.co/onnx-community/Florence-2-base-ft/tree/main/onnx . Sol estimated selected graphs at ~275 MB and ~179–264 MB respectively; verify exact revisions, licenses, graph variants, actual total transfer, runtime files and compatibility before download. No external runtime or weights added yet.
3. In actual Civitai iframe, probe WebGPU and WASM, network policy, cache persistence across versions, origin/storage availability, quota/eviction and cold/warm latency. Use explicit opt-in for downloads; pin code and weights; no CDN script injection, no fallback upload, no model output automatically accepted. Avoid claiming persistent storage before measurement.
4. Benchmark on synthetic challenges and a small reviewed diverse holdout: decode success, caption factuality, hallucination, OCR, peak memory, throughput, cache hits. Compare existing captions and preserve user review/Keep protections. Do not assign technical quality or suitability from captioning alone.
5. Integrate optional local caption proposals only after live pilot. Remote remains gated until verified. No broad inference rerun until root cause/trace reviewed.

## Pending
Civitai developer trace; OCR implementation; pinned ONNX runtime/model integration; iframe cold/warm benchmark; independent review of branch. Source-side pixel metrics do not resolve remote delivery. Keep main unchanged until review of research changes.

## Local workbench first implementation
Pinned Transformers.js 3.8.1 browser bundle is staged by `npm run vision:runtime` from its npm package (no install scripts); the dev server permits only the three exact runtime assets. Model downloads require explicit browser consent. Florence-2 revision c08885ed6e828ef96fa098377b8e028a166e6c4f, q8; SmolVLM revision 2bb3f5c5ebd5d778f62f35655fe6dc3628e4f776, q8. One model in memory, explicit WebGPU or WASM, no paid fallback, fixed synthetic source or user-selected local file. Reports record capabilities, output, timings, source hash and weight progress; cache probe is not proof of cross-version retention. Real browser/model integration and download behavior remain unverified.

## Research-only diagnostic controls restored
At the user's request, the research app permits manually authorized synthetic model sweeps again. The previous zero-pass result and unresolved provider-side delivery issue remain unchanged. A single-model diagnostic is recommended first. The existing consent, quote approval, fresh-price checks, throttling pauses, settlement safeguards and verified-vision requirement for ordinary dataset grading remain active. Main is unchanged. No paid request was made by this change.

## Storage persistence investigation
Civitai CLI documentation describes the dev tunnel as an opaque-origin sandbox; published apps ordinarily have a dedicated named origin. See https://github.com/civitai/cli/blob/main/README.md and https://www.npmjs.com/package/@civitai/app-sdk . Do not change sandbox permissions. A separate opt-in tiny-marker probe tests Cache Storage, IndexedDB, OPFS and localStorage; repeated probe after normal refresh checks marker retention. No model downloads or uploads. Live tunnel and published-frame checks still required. No cache backend change yet; a tiny marker is not model-sized storage validation.

## Live local inference observations — 2026-12-04
User screenshots establish Florence-2 mixed-precision WebGPU generated text: synthetic DX9G9U, 23.606 s initialization and 8.866 s inference; correct text and colors, blue diamond mislabeled triangle. Jenkins cat poster warm inference 1.973 s: recognized cat, hat, bow tie and lower text, but confused person/dog references. SmolVLM-256M q8 WebGPU on same poster: subject question 15.812 s initialization, 21.120 s inference; warm caption 42.483 s; both repeated incoherent strings. Nonempty text is not a vision pass. Actual full report pending. Do not use either as an automatic defect classifier. SmolVLM reference demo uses FP32 WebGPU, default image splitting and repetition penalty 1.1 (https://github.com/huggingface/transformers.js-examples/blob/main/smolvlm-webgpu/src/worker.js); current pinned revision is a work-in-progress GQA export. Compare reference before deciding model quality, preferably after solving persistent storage; its FP32 graphs total roughly 1.03 GB. No configuration change or new inference in this observation entry.

## Quality-first benchmark
User requests one final installed model, not captioning; compare all candidates in development. Research workbench adds seven ONNX candidates from 86Cao/IQA-ONNX-Models pinned at 2e32ab1ad40c592da9d199f4c7fb8a2383bbae94. DBCNN, HyperIQA, MUSIQ (single-scale), CLIP-IQA+, MANIQA, TReS, LIQE. Model bundle files total about 2.21 GB for full sweep; sequential sessions, explicit consent, raw model-specific scores, same selected image hashes, per-image latency, five-crop where recommended, report export, no dataset edits. ORT Web 1.22.0 staged separately. All adapters require actual browser and reference parity validation; exporter license does not establish upstream weight redistribution permission. LIQE export currently exposes only scalar score; no promised distortion labels. Q-ReAlign Mini, HADM and MagicAssessor remain queued for reference implementation/conversion, not silently substituted by generic caption models. No winner, no model inference verified. Benchmark manually labeled clean/poor and stylized control images; evaluate within-model rank and false positives before choosing. Cache investigation remains open; avoid repeated full sweeps until useful results are exported.
