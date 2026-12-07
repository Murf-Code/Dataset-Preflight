## 0.10.31 — Experiment 8B calibration

Browser-local optimizer sweep, balanced exposure, independent evaluation and caption crossover. See [training probe protocol](docs/training-probe.md).

# Research branch: diffusion training probe

See [Experiment 8 setup and protocol](docs/training-probe.md). Main is unchanged. This branch replaces AI review with actual miniature diffusion loss measurements.

## 0.10.29 — optimized local semantic screening and Results

[Experiment 7](docs/mirage-experiment-7.md) adds reusable CLIP text embeddings, concept contrasts, adaptive crop ranking and a real local assessment view in Results. Import Experiment 6 for immediate evidence.

## 0.10.28 — multi-model browser-local research

[Experiment 6](docs/mirage-experiment-6.md) compares Mirage, CLIP, an optional independent ViT-GPT2 captioner and technical measurements. Reuse compatible Experiment 5 evidence. Paid workflows remain unchanged.

## 0.10.27 — hybrid Mirage research

[Experiment 5](docs/mirage-experiment-5.md): caption normalization, native keywords, referenced boxes, regional quality metrics, controls and isolated Quick Review labels.

## 0.10.26 — caption-guided Mirage experiment

[Experiment 4](docs/mirage-experiment-4.md) compares four inference arms on adjustable samples of 10, 25 or 50 images, with experimental controls. Both caption naming conventions are supported.

## 0.10.25 — Mirage quality calibration

[Experiment 3](docs/mirage-experiment-3.md) adds controlled degradations, optional human labels, improved subject ranking and watermark evidence. Experiments 1 and 2 remain available.

## 0.10.24 — optimized Mirage research

[Experiment 2](experiments/MIRAGE_EXPERIMENT_2.md): one primary inference per image, random ten-image sample, original gauntlet retained.

## 0.10.23 — browser Mirage gauntlet

Ten-image experimental local screening, twelve stages, opt-in on-demand model download and cache, no paid workflows. See [browser test instructions](experiments/MIRAGE_BROWSER.md). The Python experiment below is developer reference only.

## Experimental local Mirage Gauntlet

Run a read-only, ten-image, twelve-stage screening experiment with zero Buzz. See [setup, stages and report format](experiments/MIRAGE_GAUNTLET.md). The existing browser app and paid providers are unchanged.

## 0.10.22 — actual model test quotes before approval

One synthetic upload obtains individually paced Civitai quotes for each remaining catalog model. No paid submissions occur before approval. The sum of successful host quotes appears at the top of Model Testing with approval, stop and live progress controls. Each approved model receives fresh identical image bytes and a fresh quote; if that quote increases, the batch pauses before submitting that model and requires updated approval. Actual settled charges can still differ; the 30 Buzz per-model diagnostic declaration is unchanged. Quote failures are not vision failures. The results list is scrollable. Normal grading remains unchanged.

## 0.10.21 — paced all-model synthetic vision diagnostics

Replaces the single-dataset-image grading sweep with one fixed synthetic challenge. Each of the 26 catalog models receives the same hash-identified bytes via fresh private upload, a 30 Buzz declaration and fresh quote before submission. The batch requires explicit consent and one authorization of up to 30 Buzz in quoted reservations per model; actual charges can vary. Quotes above 30 or unavailable quotes are not tested. Suspected throttling pauses rather than permanently excludes models. Upload starts are spaced at least ten seconds apart. Five matching fields establish vision for that request; other outcomes are inconclusive, never proof of general incompatibility. Escaped diagnostic output is conservatively omitted, dedicated logs support payment-evidence import, and recovery polls are logged. No dataset rating changes or automatic paid retries. The single-model diagnostic and ordinary grading remain unchanged.

## 0.10.20 — single-image model capability testing

The separate Model Testing panel uses the first eligible unmarked SFW image, fixed by image ID and byte hash for the session. All catalog models are individually quoted against the same image-only input; one explicit approval submits the quoted models once each. A settled model failure or cost above the estimate does not stop other tests. Quote failures are shown as unavailable rather than verified inference failures. Unknown payments, host moderation, daily-limit refusals, and user Stop still pause submissions; after reconciliation, remaining models can be quoted without retrying submitted models. Test results and costs are separate from normal dataset assessments and are included in the AI report. Export model test log saves a dedicated JSON with the fixed image hash, redacted request bodies, quote/submit/poll status and costs, bounded redacted released output, and validation findings. No private media URL, image bytes or withheld text are logged. Review before sharing. No automatic paid retries; one sample cannot establish universal model accuracy or availability.

## 0.10.19 — resilient AI review queue

An isolated settled model-output failure no longer cancels the entire queue. Two consecutive unusable responses from the same model pause paid submissions, while a valid rating resets that model's streak. Host restrictions, workflow failures, uncertain settlement and cost overruns retain their hard stops. Long AI messages wrap within the panel. No automatic paid retries.

## 0.10.18 — one default estimated total

The single Get AI price quote button estimates the full remaining queue by multiplying the first host quote by the number of remaining requests. Only the first image is uploaded for pricing. One explicit approval starts serial upload and review; subsequent images are prepared only after the previous workflow settles, with no further estimate calls. The total is an estimate, not a guaranteed spending limit. Later requests record estimated rather than individually quoted Buzz. Stop, host or workflow failure, unknown settlement or a reported charge above the sampled reservation pauses the queue. Isolated settled model-output failures remain unrated and the next queued image may proceed; two consecutive unusable responses from the same model pause further submissions. A successful rating resets that model's failure streak. Model content-policy and host-withheld results still stop immediately. Long status messages wrap inside the AI review panel. Already reviewed images remain excluded unless explicitly opted in. The optional vision diagnostic remains a separate request. No automatic paid retries. Host upload throttling can still interrupt execution.

## 0.10.17 — resume AI review without paying twice

Previously rated images are skipped by default within the loaded dataset, independent of caption edits, grading settings or single-model switches. Prior submitted attempts for the same model also remain excluded unless explicitly re-reviewed; a different model can be tried after an unsuccessful assessment. Deliberately selected multi-model experiments continue per-model. Stop/restart and Rate All only quote remaining jobs. The optional paid re-review checkbox applies to one queue and clears on stop, completion or invalidation. Historical evidence stays available; stale caption/context results do not automatically become current export ratings. Replacing the dataset or reloading may lose completed in-memory evidence; export review reports first. No automatic retry or change to NSFW eligibility.

## 0.10.16 — Rate All and model catalog audit (2026-12-03)

Rate All obtains an individual host reservation for every remaining eligible job before requesting one aggregate approval. It does not multiply the first quote or submit anything while preparing. After approval, it submits serially, stops on failure, unknown outcomes, user cancellation or a reported charge above that request's reservation. The sum is not a guaranteed maximum because the host may re-quote; no automatic retry or fallback. Prequoting requires private upload of eligible images with existing consent; host rate limits can interrupt preparation. Single-image approval remains available. Model cards retain the successful Gemini 3.1 Flash Lite default, Qwen3.8 Flash and Qwen4 Max, add current vision-capable catalog candidates, and keep all earlier presets selectable for live comparisons. Grok 4.1 Fast is labeled with the observed pricing failure. The 26-model list is grouped by provider; successful rating does not guarantee perception. Public catalog sources: https://openrouter.ai/x-ai/grok-4.20 , https://openrouter.ai/x-ai/grok-4.5 , https://openrouter.ai/x-ai/grok-4.6 , https://openrouter.ai/x-ai/grok-4.7 , https://openrouter.ai/google/gemini-3.5-flash , https://openrouter.ai/google/gemini-3.5-flash-lite , https://openrouter.ai/google/gemini-3.8-flash , https://openrouter.ai/qwen/qwen3.8-omni-flash , https://openrouter.ai/qwen/qwen3.8-27b , https://openrouter.ai/mistralai/mistral-small-2603 , https://openrouter.ai/openai/gpt-6-luna , https://openrouter.ai/openai/gpt-6.2-sol , https://openrouter.ai/openai/gpt-6.2-astra , https://openrouter.ai/anthropic/claude-haiku-5.5 , https://openrouter.ai/anthropic/claude-sonnet-5.5 , https://openrouter.ai/anthropic/claude-opus-5.5 . Civitai live routing and pricing of the new IDs remain unverified. NSFW restrictions unchanged.

## 0.10.15 — unknown submission acknowledgement

When a paid request returns no confirmed workflow ID, the app retains the unknown-cost record and offers an explicit acknowledgement after checking Civitai history. This re-enables new quotes in the current tab without sending a request or claiming the old charge was zero. Known workflows still require read-only recovery. Acknowledgements are session-scoped; reloading a persistent journal requires checking again. The original job is not automatically retried. Host error codes and bounded redacted error details are displayed when provided. No live model availability or image delivery is implied.

## Caption health and AI suggestions

Normal caption access now requests a grounded suggested caption for eligible images flagged missing or short by the configured minimum caption length (including trigger-only captions). Sufficient captions remain read-only unless full caption editing is chosen. Suggestions share the existing paid grading request, are optional if the model cannot safely produce one, and are never applied automatically. Image-only mode never sends or requests captions. Changing the caption minimum invalidates the current quote and assessment context.

## 0.10.14 — sandbox-compatible AI review

The synthetic vision diagnostic is optional and collapsed by default. Normal SFW grading can request a quote without running it. Explicit per-request approval, no automatic retry, pending transaction protection, host moderation, and mature-mode restrictions remain in place. The transaction journal uses persistent browser storage and Web Locks when available; an opaque iframe with unavailable storage uses a same-tab memory journal, and unavailable Web Locks use a same-tab lock. In this mode reloads or other tabs cannot be protected by the app; export reports, use one tab, and reconcile uncertain charges in Civitai history. Accessible but corrupt storage is still blocked rather than discarded. Live vision delivery remains unverified; begin with one ordinary SFW request or the optional diagnostic.

## 0.10.13 — independent follow-up billing repair

An ambiguous `workflowId: failed` response is not a known workflow or proof of zero charge. Unless the host supplies the documented `daily-limit-exceeded` code, keep the attempt unresolved with unknown spend, retain its idempotency key, do not poll the sentinel, and block new paid requests. Old reports containing this sentinel are restored conservatively. A real workflow with missing settlement stays recoverable and cannot produce a selection until a reported terminal cost exists. The diagnostic requires explicit acceptance of variable billing and reconciliation of prior requests. No actual provider delivery has been verified. Continue to hold paid use until the updated implementation is independently checked.

## 0.10.12 scoring revision

The v9 scoring rule rejects explicit missing-image contradictions, distinguishes caption-only mismatches from poor visual quality, and flags very low visual scores even without a coded defect. Older v7/v8 evidence stays historical and cannot qualify as current v9 assessment. Gemini is the initial model selection; availability remains unverified.

## AI repair and vision diagnostic (0.10.12)

Normal paid grading is gated on a successful synthetic vision test for every selected model in the current tab. The test generates a randomized code and two colored shapes; expected answers are not sent in the text prompt, and the synthetic result cannot select dataset images. Every submission requires explicit reservation approval. No NSFW bypass or automatic retry. A minimal local transaction journal preserves unresolved payment identity across resets/reloads on the same origin; browser storage and cross-tab Web Locks are required for paid requests. Known workflow IDs can be polled read-only. Unknown IDs require Civitai history reconciliation; clearing storage or changing origin/browser removes the guard. No private media URLs, image bytes or captions are written to this journal. Keep regular report exports. A passed test establishes only perception of that synthetic image, not universal delivery or grading accuracy. Hold broad paid review until independent audit and live validation.

## AI assessment v8 (0.10.11)

AI returns core visual observations; Preflight derives advisory suitability as the rounded mean of applicable scores. GOOD requires all scores at least 80 and no defects; POOR requires a coded defect and at least one score below 50; otherwise UNCERTAIN. These are conservative heuristic thresholds, not measured training utility. No automatic removals. Old v7 ratings are historical, and unresolved paid v7 submissions remain recoverable. Quotes show the Buzz reservation, not a guaranteed charge. Host-released responses only; export contains bounded field-level diagnostics and no private upload URLs. NSFW eligibility restrictions remain unchanged.

## Review removal confirmation

Keep toggles protection. Remove requires two activations for the same image or selected group, including keyboard shortcuts. Escape or another action cancels confirmation. Removed images are hidden from normal review but remain accessible via Removed and can be restored or exported; originals are untouched. Use Ctrl/Cmd-click, Shift-click or Ctrl+A for bulk operations. The image context menu offers Clear all marks, which clears Keep marks only. Undo restores the last committed action.

## AI integration update

Direct local image bytes now use Civitai's `OPEN_MEDIA_UPLOAD` / `MEDIA_UPLOAD_RESULT` contract with `kind: image`, `purpose: generationSource`. The older `OPEN_IMAGE_UPLOAD` bytes variant explicitly refuses generation-source uploads. The host re-encodes image inputs as JPEG; original local files and hashes remain unchanged. No public display-upload fallback, no direct credentials, and no paid submission before an approved quote. The single-file media upload path is subject to host rate limits (8 uploads / 60 seconds); failures stop the queue. Live host compatibility remains to be verified. Host refusals now identify the request operation and show bounded, redacted details.

## Review controls (current)

Waterfall: Remove / Keep / Inspect. Click an image to enlarge it; Ctrl/Cmd-click or Shift-click selects images for the contextual toolbar. Quick Review: Remove / Keep / Skip, with Inspect above. The enlarged review viewer has Remove / Skip / Keep. Skip clears any manual mark, does not persist a separate status, and advances the Quick Review queue when used there. Unmarked eligible images can be assessed by AI. Complete exports preserve images not included in the final selection in an Unselected folder. Quick Review shortcuts: A/Delete/Left Remove, D/Right Keep, S/Backspace/Down Skip, W/Up Inspect, Ctrl+Z Undo, Esc Waterfall. Waterfall: A/Delete Remove, D Keep, Backspace/S Clear mark, W/Enter Inspect, Q/E or Left/Right move focus, Ctrl+Z Undo. The enlarged review viewer supports A/Delete, D, S/Backspace and Esc; Q/E or Left/Right browse duplicates. Legacy K/R/P/U aliases remain available.

# v0.10.9 — Visible, reversible manual decisions

- Only Keep (lime) and Removed (red) have persistent review indicators. Skip leaves an image unmarked and AI eligible.
- Individual decision changes are deliberate and immediate, without a browser-native confirmation that can be suppressed inside the Civitai iframe. Bulk Keep protection remains in place. Undo restores the previous decision and whether it was explicitly reviewed.
- Quick Review displays the current decision and a persistent decision label in its thumbnail rail.

# v0.10.8 — Interactive dataset statistics

- Seven clickable counters: Images, Flagged, Keep, Removed, AI eligible, Repeated tags, Duplicate images. Reference scores and Proposed removed from the header; reference import remains advanced.
- Counters open the existing Waterfall view with the matching filter. Repeated tags counts occurrences and shows only affected tags in yellow. Duplicate images counts unresolved duplicate members and copies explicitly removed by duplicate removal. Resolved survivors are unmarked.
- Earlier accessible stages use lime outlines and labels, without implying that unfinished work is complete.
- Minimum caption words moved beside the optional trigger word in Caption Health.
- No persistent storage or paid API changes. Live provider availability and pricing still need verification.

# v0.10.7 — Balanced model selector and simpler AI review

- Added Claude Sonnet 4.6 (`anthropic/claude-sonnet-4.6`) as a second High-cost vision candidate, making ten model cards. OpenRouter lists image input and text output; Civitai access and Buzz pricing remain unverified. NSFW compatibility remains unverified.

- Removed the maximum-images field: all eligible unmarked images enter the queue automatically, with the 1,000-request safety limit and explicit per-call approvals unchanged.
- Shortened descriptions, enlarged headings, moved navigation into the title row, and removed duplicate eligibility copy. Stop, report and recovery actions appear when relevant.
- Removed user-facing price and reservation controls; each real quote still needs explicit approval. Internal reservation 5 Buzz, per-call safety ceiling 250 Buzz; manifest declares 250 Buzz. Live prices and behavior remain unverified.
- AI eligible count excludes Keep, Remove and unreadable images. Duplicates removed counts the actual repeated tag entries removed at import, not caption files.

# v0.10.6 — Curated AI models and clear paid review

- Caption/Tag Handling cards appear next to model selection on desktop and immediately below on narrow screens.
- Nine named vision candidates with relative cost and intended use on selectable cards. Qwen3.8 Flash and Qwen4 Max added; Gemini 3.1 Flash Lite is the sole Gemini preset. No custom model IDs. Relative tiers are preliminary, not actual Buzz quotes or benchmark results.
- All models remain unverified for NSFW through Civitai; the NSFW switch disables them without provider fallback.
- Stage 04: choose model and caption permissions, confirm review right here if needed, allow AI review, click **Get AI price quote**, then **Approve quote & run AI assessment**. Every call needs separate approval. Keep and Remove are excluded; untouched images remain unmarked. Skip AI is separate. Unfinished requirements are highlighted in lime; privacy details are expandable.
- A readiness message explains missing consent, review confirmation, host connection, eligible images or conflicting reservation/quote settings. Live inference and native ZIP delivery remain unverified.

# v0.10.5 — Model selection and AI eligibility

- Only unmarked images are eligible for paid assessment. Keep and Remove are excluded.
- Provider-neutral caption and review text. Grok, GPT-4o and Gemini presets plus custom OpenRouter/AIR vision IDs. Civitai access is not live-verified.
- NSFW dataset switch disables unverified models (all current presets and custom IDs). No mature compatibility is asserted, no automatic model fallback, and no upload or paid submit in this mode until a verified compatibility entry is available. Local review/export remain available.

# v0.10.4 — Review workspace and automatic tag cleanup

All imported images begin unmarked (internal `auto`). Duplicate survivors and automatically cleaned captions stay unmarked unless explicitly marked Keep or Remove. Only eligible unmarked images enter paid grading. Caption permissions are prominent selectable cards; filters are stage-aware. The quote action is primary and Skip AI secondary. Navigation progress is separate from completion. Button proximity highlighting starts at 60 CSS pixels.

Exact repeated comma-separated tags are cleaned automatically on import, retaining the first spelling and order. Sentence-like or ambiguous captions are conservatively skipped; users can disable automatic cleanup before importing natural-language datasets. Original caption files are retained and exports use the cleaned working caption only if it changed. This is a heuristic, not a natural-language parser.

Waterfall and Quick Review only; action overlays always enabled. Inspect occupies the top 15%, left/right decisions occupy the middle 60%, and unmarked occupies the bottom 25%. Bulk Keep/Remove applies to eligible, unprotected images matching the current filter, skips removed and protected copies, and is undoable as one operation.

# Dataset Preflight v0.10.3 — live duplicate status

Duplicate labels now reflect current eligible copies within the scanned groups. Unresolved duplicates show an informational lime Duplicate label in Gallery, Waterfall and Quick Review. Resolved survivors and removed images no longer show it; Undo restores it if multiple eligible copies remain. Other flags and decisions remain independent.

# Dataset Preflight v0.10.2 — duplicate removal fixes

- Compact first stage with a dashed dataset drop target, side-by-side Caption Health, and optional advanced tools. Browser folder confirmation remains controlled by the browser.
- Duplicate removal checkbox overlays the top-right of each thumbnail, dimensions overlay the bottom-right. Enlarged comparison places the removal control and comparison position in the corresponding corners.
- No paid inference changes; live integration remains unverified.

# Dataset Preflight v0.10.0 — reliability test candidate

## v0.10.2

- Only selected duplicate images disappear; surviving copies remain visible even in resolved groups.
- Both global buttons say Remove all selected images and apply the current choices directly, without a native confirmation dialog (which may be suppressed in Civitai’s iframe). Undo remains available.
- The final eligible copy cannot be removed in duplicate review; use manual review if desired.

## Before spending Buzz

Run `npm ci`, `npm run build`, `npm test`, then `civitai app validate --no-update-check`. Start `npm run dev:tunnel` and in another terminal `civitai app dev-tunnel dataset-preflight --port 5186`. On the actual Civitai host, import a small permitted dataset, complete local review, leave one eligible image (or set Maximum images to grade to 1), choose one model and one repeat, and inspect the quote. Only click Run quoted assessment if you accept the displayed estimate and requested reservation. The quote is not a hard final-cost guarantee. Export review JSON, grading evidence, and a small dataset ZIP before closing. No live API calls or Buzz were used in development tests. Do not re-submit a paid request with an unknown outcome; use Recover submitted workflow status if a workflow ID is known, or check Civitai history if it is not known. The app does not persist sessions automatically.

## Audit disposition

- A01: Final retained count, filters and export categories now use the same category function. Explicit subset proposal and protected decisions remain authoritative; unassessed images are unresolved until explicitly retained or selected by a proposed subset.
- A02: Replacement import requires confirmation; the old dataset remains if new import fails. Export evidence before accepting replacement. A dedicated export/discard/cancel dialog is not included.
- A03: Required grading fields, permitted classifications and class/recommendation consistency are validated. Poor must cite at least one allowed defect. Malformed responses are unrated; semantic correctness of AI explanations cannot be guaranteed by schema validation.
- A04: Pending and failed uploads and invalid inputs have per-image unrated records; no paid submission occurs in those paths.
- A05: Stable idempotency key and known workflow ID are retained in memory and exports. A known submitted workflow can be polled read-only. Unknown submissions block new grading; the user must check host history if no workflow ID is available. No automatic replay.
- A06: Partial/stopped runs do not claim completion; active grades are scoped to the current rubric, caption/context, selected models and repetitions. Incomplete multi-model consensus cannot qualify an image for automatic categorization.
- A07: Unsupported GIF/BMP/AVIF inputs are rejected explicitly at import. Convert separately if needed; no implicit conversion or silent omission.
- A08: Reservation must be positive and no greater than accepted quote limit; each call requires an explicit quote approval. Server final billing remains external.
- A09: Case-folded caption pairing and ambiguity detection.
- A10: Conservative duplicate-tag detection leaves punctuated/prose-like captions untouched; trigger-only punctuation does not count as a caption. Trigger stripping is heuristic, and configured spelling/placement is used when restoring a trigger in a suggested caption.
- A11: File/caption size checks before upload and per-image error records; local analysis checks a 64-megapixel limit after browser decode. No full-resolution memory qualification yet.
- A12: Duplicate draft choices are stored across rerenders. Groups changed by similarity threshold may receive new suggested choices.
- A13: Preserve safe original basenames where possible, resolve case-insensitive collisions; retain original image bytes and unchanged caption bytes. Edited captions are written UTF-8. Missing captions get an empty sidecar; folder hierarchy is flattened within each category. Original-to-export names included in optional ZIP report.
- A14: Optional explicit review JSON restore matches path and image/caption hashes, revalidates compatible grades, labels imported evidence, and preserves existing Keep protection. No automatic persistence. Does not automatically restore edited caption text or subset/settings; reimport corresponding caption files and select matching grading options. Imported evidence is not provider-authenticated.
- A15: Stage completion no longer equates to a visit; review confirmation and completed grading determine their indicators.
- A16: Avoid rebuilding the hidden gallery on upload/duplicate stages, use indexed quick-review rail lookups. Full-resolution 1,000-image memory stress and virtualization remain outstanding. This is a mitigation, not a complete scale qualification.

Privacy: no persistent application storage. Original image files sent to the host can contain embedded metadata, including prompts; image-only mode omits the separate caption but does not sanitize embedded metadata. Civitai/provider retention policies apply. Browser unload warning is best effort.

This is a test candidate, not an independent release audit or verified live Civitai integration. The exact SDK validator, Windows CI, native host ZIP delivery, real Grok response and actual Buzz pricing remain to be tested.

---

# Dataset Preflight v0.9.5

## Duplicate review update

- Check images to **remove**, not retain. Suggested redundant copies start selected; review or change the suggestions before applying them.
- Remove selected images in an individual group or all groups. Resolved groups retain their surviving image; Undo is available beside removal buttons. At least one eligible copy must remain per group. Keep-protected copies cannot be removed by this bulk action.
- Enlarged comparison checkboxes use the same selection semantics. Original images remain unchanged.
- Added a GitHub Actions workflow for clean Node 22 installation, tests and builds on Linux and Windows. Hosted CI has not yet run; repository creation remains pending.
- This update retains the v0.9.4 SDK compatibility changes. The earlier audit issues outside this scope and live Civitai grading/download validation remain open.

# Dataset Preflight v0.9.4 — Civitai submission compatibility

This packaging/runtime compatibility patch supersedes previous setup instructions. It does not resolve the remaining v0.9.1 audit findings or qualify live paid grading.

- Generated `package-lock.json` with npm 10, with no runtime dependencies; Node.js 22+ declared. `npm ci`, `npm run build`, and `npm test` use cross-platform Node scripts.
- Manifest uses the canonical app scope `ai:write:budgeted` and matching justification; `type: block` is explicit. No extra storage or account scopes are requested. Existing maturity rating and sandbox remain unchanged. The server owns `iframe.src`.
- Source submission archive has the manifest, lockfile, package scripts, and source at ZIP root. `dist/` is generated by the build; no bundled `node_modules`, credentials, or screenshots.
- `npm run dev` serves localhost:5173. `npm run dev:tunnel` serves localhost:5186 with CORS for sandboxed module loading and a Civitai-only framing allowlist. Both serve only public app assets. `PORT` may override the default. No shell-specific commands are needed.

## Clean setup (Windows PowerShell or Linux shell)

From the extracted ZIP directory:

```sh
npm ci
npm test
npm run build
civitai app validate --no-update-check
```

Start `npm run dev:tunnel` in one terminal, then in a second terminal in the same directory run:

```sh
civitai app dev-tunnel dataset-preflight --port 5186
```

For standalone preview, use `npm run dev` and open http://localhost:5173. Do not put API keys in project files. Live grading requires the appropriate Civitai account permissions and platform approval. `civitai whoami` can report whether your credential has AI Services permission; if necessary use `civitai login --scopes generate` (which can authorize real Buzz spending). No paid calls are necessary for local validation.

## Validation boundaries

Verified on Linux x86_64, Node 22.16.0 and npm 10.9.2: clean dependency installation, static build, 69 Node tests, exact-case asset paths, localhost and tunnel HTTP headers and private-file rejection. Checked manifest fields against the CLI's published canonical schema (blob bdee0b4b17373db6a4d363dc6651468d3aa4e52a), without running the official CLI. The CLI was unavailable and external network access from the build container was blocked. Official validator, actual tunnel, live grading, model availability and native download delivery remain unverified. No Buzz was spent. This is a dependency-free browser app implementing the documented host-message contract, not a bundled copy of the SDK package. The prior audit remains open except where explicitly addressed in later releases.

References: https://github.com/civitai/cli/blob/main/schema/app-block.manifest.schema.json ; https://github.com/civitai/cli/blob/main/README.md ; https://github.com/civitai/civitai-app-starters/blob/main/packages/civitai-app-sdk/src/blocks/messages.ts

---

# Dataset Preflight v0.9.3 — duplicate comparison refinement

- Click a duplicate thumbnail to enlarge; click the enlarged image again to close. The previous/next arrows and Escape remain available.
- The enlarged viewer has a Keep this copy checkbox synchronized with the group thumbnail checkbox, including protected/removed states. Arrow navigation updates it for each image. Checkbox and arrow clicks never dismiss the viewer.
- Focused image supports Enter or Space to close. This is a focused UI patch; outstanding audit defects and live Civitai validation remain separate.

# Dataset Preflight v0.4.0
Standalone Civitai page-app prototype. No Fizgig dependency, model weights or inference server. Local inspection stays local. Optional vision grading uses the Civitai host bridge to upload selected images and request paid model assessments.


## v0.4.0 — visual identity and rapid review
- Black and electric lime theme, bold PREFLIGHT branding, subtle welcome gradient, responsive layout, and five numbered stages. The progress bar denotes the current workflow stage, not AI job completion.
- Approved stage headlines: BUILD YOUR DATASET. / FIND THE DUPLICATES. / WHAT MAKES THE CUT. / KNOW YOUR DATASET. / READY TO TRAIN.
- Compact, Standard and Large thumbnail options. Click a thumbnail or focus its card and press Enter to inspect the original-resolution image and caption locally. The preview object URL is revoked on close.
- With an image card focused: Left/Right moves between visible cards, K marks Keep, P marks Poor, U returns to unmarked. Removing Keep still requires confirmation. Decisions invalidate the previous manual review confirmation and proposed subset as before.
- Image counts show exclusions before paid grading; no speculative Buzz savings estimate is displayed because actual pricing is not known until the host quotes a request.
- Existing duplicate, reference-rating, and paid-grading engines are unchanged. No curated dataset ZIP export or bulk decisions added in this visual release.
- Validation: 41 unit tests plus actual offline Chromium UI checks, including keyboard decisions, original image preview, responsive review layout at 390px, thumbnail resizing and protection of Keep. Live Civitai inference and manifest approval remain unverified.

## Run
Extract archive; from its root run `npm run dev` (Node.js 22 recommended). Open http://localhost:5173. No npm install is required. `npm test` runs Node unit tests; `npm run build` copies source into dist. Use `civitai app validate` and your normal dev-tunnel workflow on a machine with the Civitai CLI. Manifest and bridge are based on the existing BEN3 Vision Lab app; live acceptance has not been tested. Static app uses relative asset paths for versioned URLs.

## Workflow
1. Choose a folder or select images and text captions together (up to 1,000 images). Captions match the relative image path without its extension. Exact byte duplicates, missing/blank captions, decoding failures and images with short side under 256px are flagged. Edge energy and contrast are descriptive downsampled pixel measures, not calibrated blur or training quality scores. Animated input is inspected as a still image only.
2. Review individual files and protect or exclude them. No original files are modified. Data stays in the current session; reload requires reimport.
3. Export the reference manifest (IDs, paths, SHA-256 hashes, captions and dimensions). The manifest contains captions and filenames, so share only intentionally. Generate reference scores externally if authorized weights become available. The app cannot run Alchemist yet.
4. Import a JSON ratings bundle or a two-column `id,rating` CSV plus the original manifest that was used to generate scores. CSV IDs must be exactly the manifest IDs (map your scorer's IDs explicitly before importing). The importer checks exact current image/caption hash matches, unique IDs, finite scores and complete coverage. This binds ratings to the supplied manifest; it cannot authenticate their origin or prove that a scorer used those images. An example bundle schema:

```json
{"schema":"preflight-ratings-v1","source":"describe scorer/checkpoint","items":[{"id":"1","imageHash":"copy from manifest","captionHash":"copy from manifest","rating":0.42}]}
```

5. Propose a seeded random control subset or a Gaussian-weighted sample of ascending imported rating percentiles, without replacement. This is a generic Alchemist-inspired experiment, not a reproduction of its published selection algorithm. No assumed direction of rating-to-difficulty. Manual Keep/Exclude overrides selection; locked decisions can make the realized count differ from requested retention. Review rare concepts manually.
6. Export review JSON with decisions, hashes, ratings, diagnostics and subset membership. Civitai native SAVE_IMAGE JSON bridge is used in an embedded host; standalone browser download otherwise. No ZIP or destructive dataset export yet.

## Vision grading research mode (v0.2.0)
- Connect through the live Civitai page-app host. The manifest now requests ai:write:budgeted and declares maturity `x` for platform review; this does not confer permission to submit any content or bypass provider/host restrictions. Only permitted, authorized images may be submitted. No direct API key, external proxy, or direct browser call to model vendors.
- Enter exact supported model IDs (1–3). The default `x-ai/grok-4.1-fast` is documented by OpenRouter as vision-capable. It is not verified on the Civitai host. JoyCaption requires its real supported ID or AIR; this version does not invent one. A captioner may not follow the JSON rubric. Use a small permitted test set first.
- Choose first eligible 1–20 images (sorted import order, excluding manually excluded or failed decodes), 1–3 repeats and at most 30 total planned requests. The app asks for explicit upload consent and quotes the first request. Each request requires a separate click on Run quoted assessment. A new quote is obtained for the next request only after the prior request finishes. Per-call quote ceiling rejects higher quotes. The pass-through maxBuzz value is a host reservation setting, NOT an enforceable final cost cap; actual billed cost may differ. Stop queue prevents new submits, does not cancel an already submitted job. No automatic retries or alternate-provider fallback on an unrated result. If a timeout occurs, check Civitai history; do not presume zero spend.
- Uses `OPEN_IMAGE_UPLOAD` generationSource private upload of original bytes (20 MiB app limit), then a `kind: step`, `$type: chatCompletion` body with documented vision messages. The upload may be retained by Civitai or routed to provider systems. The host may reject the image or model, require a scan, deny permission or withhold text. The app will only read released `textOutputs`, never raw stepOutputs. This is deliberately fail-closed. If the host does not release text from this workflow type, the result will remain unrated and the adapter needs host-supported integration. No live calls have been made in this build environment.
- The rubric returns technical quality, subject clarity, caption accuracy (null if absent), estimated suitability (0–100), KEEP/REVIEW/EXCLUDE and a controlled set of defect codes. These are subjective estimates, not measured training utility, loss, or stuck-risk scores. No automatic exclusion or imported-rating substitution.
- Export `preflight-vision-experiment.json` before starting another experiment or replacing the dataset. It records exact image/caption hashes, filename, requested model ID, repetition, rubric version and text, result or failure reason, workflow ID, latency, price quote and reported cost when available. Model summaries include rating completion rate, mean estimated suitability, mean within-image repeat score range and unknown costs. No source upload URLs, image bytes or raw provider responses are exported by this mode. Captions are available in the separate reference manifest. Files are not altered. A new experiment replaces results; export each before starting the next.
- For an initial study, use one clearly valid image, then 3–5 representative images, then compare two models on the same permitted set with 2 repeats. Export results. Use image/caption hashes to join to independently collected Fizgig observations; grade correlation and dataset training benefit are future experiments, not established.
- Source contracts: https://github.com/civitai/civitai-app-starters/blob/main/packages/civitai-app-sdk/src/blocks/messages.ts ; https://github.com/civitai/civitai-app-starters/blob/main/packages/civitai-app-sdk/src/blocks/types.ts ; https://github.com/civitai/civitai-developer-docs/blob/main/orchestration/recipes/chat-completion.md ; https://openrouter.ai/x-ai/grok-4.1-fast .

## Rater integration roadmap (not implemented)
- Keep a model provider interface separate from local checks; provider must identify model/version, expected inputs, score semantics, and source of weights. Use the manifest/rating contract above as its output boundary.
- Original Alchemist code: https://github.com/KlingAIResearch/Alchemist ; paper https://arxiv.org/html/2512.16905 . Trained rater and redistribution permission have not been located. Do not redistribute or claim original Alchemist inference.
- Future optional Fizgig-derived rater: separate research branch `research/dataset-preflight-rater` from WIP commit `6aed137c6a069c683719295870683108fe4e65b7`. No research/trainer implementation in this prototype. No GPU usage needed for this app.
- Later qualify licensed model artifacts, pinned checksum, ONNX runtime compatibility, per-origin persistent cache, browser performance and generalization on unseen datasets before displaying learned risk predictions. Do not confuse loss difficulty, utility, and uniqueness.

## Validation limitations
Unit tests cover core functions and host/export contracts. Browser smoke harness is included, but Chromium navigation was blocked by the execution environment (ERR_BLOCKED_BY_ADMINISTRATOR); live UI/iframe/CLI validation remains pending. Synthetic rating fixtures are tests only. The app does not ship a trained model, so no actual Alchemist ratings or predictive validation are claimed.

## v0.2.0 validation
32 Node tests pass, including simulated host response handling, quoted multi-model queue, refusal stop, consent withdrawal, score schema and unknown costs. Build passes. Chromium smoke attempt blocked by ERR_BLOCKED_BY_ADMINISTRATOR at localhost. Live API, manifest approval, model access, mature content compatibility and actual rating accuracy remain unverified. No Buzz spent.

## v0.3.0 — local-first review and progress workflow
- Five stages: Upload → Duplicates → Review → AI Preflight → Results. The navigation shows imported count, groups with multiple eligible members, manual Poor count, caption warnings, actual rated count and proposed retained count. The progress bar represents the current stage, not a guarantee that grading has finished. Users can return to prior stages. AI Preflight requires explicit local review confirmation and separate upload consent. Results can be reviewed without AI.
- On import, SHA-256 exact matches and TagBench-inspired visual difference hashing (64-bit dHash + 4×4 RGB grid, maximum of Hamming and color distance) are calculated automatically. The adjustable 0–16 threshold uses connected-component grouping; matches may be transitive and approximate, not necessarily duplicates. Default threshold 4. Suggestions prioritize caption word count and resolution, not measured quality. Check the copies to retain and explicitly mark unchecked images Poor. No automatic exclusions; Keep is always retained.
- Manual buttons: unmarked (eligible), Keep (protected; removing protection requires explicit confirmation), Poor (excluded from future paid uploads/quotes/submissions and subsets). A failed decode cannot be marked Keep in the UI and is ineligible. Existing grades are retained when local decisions change, but pending quotes and queues are invalidated. Previously spent Buzz cannot be recovered by marking an image Poor.
- Missing or punctuation-only captions and captions under the configurable minimum (default 3 words/tokens, not tokenizer tokens) receive local flags and a dedicated filter. Caption review is advisory, not automatic exclusion. Current release does not edit captions or files.
- Results shows model recommendations without changing decisions; AI Review / Exclude suggestions can be filtered for manual inspection. The default proposed dataset is all eligible non-Poor images. Optional reference and random subset experiments still respect protected Keep. Review JSON includes proposed membership and vision grades; original images/captions are unchanged. Curated ZIP export is not implemented.
- Source for duplicate algorithm: user-supplied TagBench 1.2 source, `tagbench/src/dupe-match.ts`; retained algorithm with stronger SHA-256 exact comparison.
- Validation: 41 Node tests plus offline Chromium UI smoke test (real app modules, synthetic images; SHA-256 bridged to Python in insecure about:blank test context only). Localhost navigation remains blocked by environment policy; no live Civitai iframe, API calls, or spending verified. Live Grok/JoyCaption access remains pending.

## v0.5.0 — Quick Review, Gallery and Waterfall

Three synchronized views in Review and Results (and the collapsible dataset inspection panel in AI Preflight). The Gallery is the initial view. Quick Review opens a stable queue of the current filtered/sorted images, with an image rail for jumping to any sample. Every successful decision advances to the next unreviewed image; the queue wraps only to previously unreviewed samples and finishes after all its images have been visited. Undo restores the previous decision and queue position. The 40% left (Poor) and 40% right (Keep) full-height glass zones fade in on cursor proximity, while the bottom 25% full-width white unmarked zone takes precedence at both corners. Touch controls remain visible. Arrow keys operate in Quick Review; K/P/U work in Gallery; Escape returns to Gallery, Up or Inspect opens the original, Ctrl+Z undoes a decision. Keep cannot be changed to Poor or unmarked without explicit confirmation. No mouse dragging is required.

The Gallery and aspect-ratio-preserving Waterfall support click, Ctrl/Cmd-click, Shift-click ranges, and bulk decisions. Selection is shared between views and restricted to visible images after filtering or changing stages. The image rail, duplicate cards, gallery/waterfall cards and full-size inspection all use a shared context menu adapted from the supplied TagBench `src/App.tsx` (`openImageMenu`) and `src/Explore.tsx` (`FlowTile`). The menu supports select all, invert, copying captions/file names, pasting a replacement caption into unprotected images, Keep, Poor, unmarked, inspecting, requesting a new tab, Quick Review and undo. TagBench's destructive Delete action is intentionally mapped to reversible Poor (Ctrl+Delete); Mark Complete is represented by Keep protection. Browser clipboard and popups depend on host permissions. Caption edits are local and invalidate imported ratings and hash-mismatched AI grades; original source files remain unchanged. Existing research evidence remains exportable separately. No paid calls occur in local review. Curated dataset ZIP export remains pending.

Validation: `npm test`, `npm run build`, and `python tests/browser-offline.py` (Python Playwright, Pillow and Chromium required for browser test). This checks local UI behavior; real Civitai iframe/API, clipboard permissions, popups and paid model calls require live testing. No live calls or Buzz spend occurred during development.

## v0.6.0 — AI decisions and dataset export (test build)

This section supersedes earlier prototype limits and workflow descriptions.

- Import at most 1,000 images. Plan at most 1,000 paid requests per experiment, including model comparisons and repeats. Keep, Poor and failed decodes are skipped. Each call needs a quote and an explicit click; the queue stops on failure/refusal and can be re-prepared, skipping already attempted matching calls in this session. No automatic provider fallback.
- Select training purpose (character/style/object/concept). The v3 rubric requests EASY, GOOD, POOR or UNCERTAIN plus a technical explanation, repairability and suggested action. These are unvalidated estimates, not measured training outcomes. Model disagreement or missing ratings remains unresolved. Legacy-format responses lacking a classification are not eligible for bulk Poor exclusion.
- UNRATED is separate from POOR. Host-released refusal explanations are shown in the grading status, image review and exported evidence. When Civitai withholds text, the reason is explicitly undisclosed; never read raw unscanned step outputs. A malformed response, workflow failure or unknown outcome gets an honest diagnostic instead of a score.
- After assessment, choose Remove all Poor images (confirmation, one undoable action, protected Keep unaffected), Review Poor images, or Review entire dataset. The familiar left Poor/right Keep/bottom unmarked overlays are shared with Gallery and Waterfall via Review overlays. No separate accept/override action. Easy and Good are default retained unless explicitly deferred; other unresolved images stay separate.
- Export Keep, Poor, unmarked or Complete ZIP. Complete groups images into category folders. PNG/JPEG/WebP originals are not re-encoded; captions are current local text (empty when missing). Names are sanitized and prefixed with the internal ID to avoid collisions. Optional JSON report maps original paths, decisions, hashes, categories, model results and refusal reasons. AI text never becomes a training caption. Unsupported input extensions fail explicitly. The stored ZIP writer uses 256 MiB / 10,000-entry bounds, and splits whole image/caption groups into independent archives. The native Civitai SAVE_IMAGE bridge is used when embedded; standalone uses browser downloads.
- Tests: 51 Node tests and actual offline Chromium UI including Quick Review, Waterfall overlays, undo, and a downloaded ZIP independently opened with Python zipfile and verified against original bytes. The 1,000-request planner is tested; a full 1,000-image browser workload, multi-part real-host exports, live Grok calls, actual host pricing and Civitai moderation behavior still need live validation. Session recovery after reload and persistent grading cache are not implemented; evidence should be exported before closing. No Buzz spent during tests.

## v0.7.0 — Review navigation and privacy

- Click any numbered stage circle after importing a dataset to jump forward or backward. The selected stage is highlighted; previously visited stages are marked, not asserted to be fully reviewed. Stage changes preserve the in-memory dataset, manual decisions and matching grades. Before import, only Upload is available; navigation is temporarily disabled during an active operation. AI grading still requires local-review confirmation, upload consent and individual paid-call approval, even when users jump directly to AI Preflight.
- User-facing decisions are Keep, Remove and unmarked. Poor remains an AI classification; removing an image never deletes the original file. Existing internal decision IDs and P keyboard shortcut remain compatible.
- Clicking a duplicate thumbnail opens a viewport-filling comparison dialog, with arrows and keyboard navigation within that duplicate group. Inspection does not change retention choices. This uses the app viewport rather than requesting browser fullscreen permission.
- Dataset Context (Optional) is collapsed by default. Training type, dataset description and grading instructions are individually optional. Context is included in grading provenance; changed context invalidates matching ratings/quotes.
- Privacy notices explain in-memory-only handling by Preflight and the separate Civitai/provider policies for submitted data. A best-effort browser leave warning protects against accidental loss. No persistent session recovery or automatic data collection is added.
- Validation: 53 Node tests and offline Chromium integration tests, including nonsequential stage navigation, preserved Keep decisions, duplicate comparison without changing checkbox selections, and real ZIP extraction. Live Civitai, real Buzz pricing, provider handling and a full 1,000-image workload remain unverified.

## v0.8.0 — review workspace
Three descriptive icon-led view cards with a clear active state. Decision overlays are an explicit On/Off switch in Gallery and Waterfall; Quick Review always has decision zones and preserves the gallery preference. Selection count, Clear and Undo remain in a separate action row. No changes to paid grading, privacy or export.

Quick Review's completion button returns to the full dataset in Waterfall, with Gallery one click away. It does not start paid grading or change decisions. Stage 05 opens in Waterfall with the full dataset and places the review workspace above export controls. Returning to earlier stages restores their chosen view. AI Poor-only review still opens its filtered Quick Review queue. AI grades and protection/removal status are visible in Waterfall.

Validation: 53 Node tests, static build, and the offline Chromium regression suite pass, including the new Continue-to-Waterfall flow, Results layout, and visible overlay-toggle click behavior. Live Civitai inference, Buzz pricing, host ZIP delivery and full 1,000-image performance are still unverified.

## v0.9.0 — caption health, clearer AI settings and caption permissions

- Upload-stage local repeated-tag check, optional trigger word check, and confirmed cleanup of repeated comma-separated tags.
- Descriptive grading labels and help text; advanced repeat/reservation controls; live request count.
- Three caption access modes: read-only comparison (default), see and edit (reviewable replacement suggestions), and image-only (caption not sent, caption accuracy null). The optional trigger is removed from the outgoing caption only. In edit mode a trigger originally present is restored locally to the proposed replacement, using the configured spelling. Missing triggers are not added automatically.
- Suggested captions are shown alongside the current caption in Quick Review, Gallery and Waterfall. Applying one requires confirmation; protected and removed images cannot be edited. The old assessment is preserved in the edit history, but not used as a current grade after the caption changes. No automatic paid reassessment. Providers may decline suggestions. Exports include the approved session caption, not an unapproved suggestion. Original files are unchanged.
- No session persistence. Live Civitai/model calls remain unverified.

## v0.9.1 — caption/tag wording

The Caption/Tag Handling selector uses the requested wording: Let Grok see captions/tags (default), Let Grok edit caption/tags, and Don't let Grok see captions/tags. The options include explanatory tooltips and retain the existing visible help text. Grading behavior is unchanged.

## v0.9.2 — duplicate review convenience and proximity feedback

- Added matching lime-outline **Remove all unchecked duplicates** actions above the duplicate groups and beside Continue. Checkboxes indicate copies to retain. The live count reflects eligible unchecked images. The bulk action validates all unresolved groups first, asks for confirmation, preserves checked and protected copies and records a single undo entry. Duplicate checkbox choices survive re-rendering and navigation; original files are untouched.
- Ordinary buttons gain a pointer-proximity lime border: the nearest border segment fades in within about 30 CSS pixels, and the complete border is visible on hover. The effect uses a masked radial gradient, bounded pointer sampling, no pointer capture, and respects reduced-motion preferences. Image review overlays, stage navigation and filled primary buttons retain their existing styling.
- This is a focused UX patch to v0.9.1, not a complete remediation of the earlier audit. Live Civitai inference and native delivery remain unverified.

## v0.9.6 — Marketplace metadata

Civitai category: Tools (`utility`). [Source repository](https://github.com/Murf-Code/Dataset-Preflight) and [issue tracker](https://github.com/Murf-Code/Dataset-Preflight/issues) declared in the manifest. No grading or selection logic changed. Known audit issues and live Civitai validation remain outstanding.

### Diagnostic preparation and old reports

Import a prior AI report or review JSON from the diagnostic panel to restore unresolved attempts independently of the current dataset. The import is conservative, is not a provider-authenticated settlement, and never grants a vision pass. Diagnostic requests declare a 30 Buzz minimum reservation rather than 5 because on the documented unquoted pass-through route the reservation also becomes the step timeout in seconds. A reservation is not a ceiling; explicit approval remains mandatory. Ordinary grading remains at the existing 5 Buzz reservation pending live verification. If a lost attempt has no workflow ID, reconcile it with Civitai support/history; the app does not generate another paid request or silently discard the record.
