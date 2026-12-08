# Frozen diffusion influence — Experiments 12 and 13

Research-only. The public browser analysis and existing miniature-training control are unchanged. No automatic removal or training-harm claims. The normal build copies index.html and src only, not tools/research or docs.

## Motivation and findings
The earlier 18-image extreme corruption run classified zero of six defects red; blur and 90% noise could be easy to denoise. The subsequent native Experiment 12 output-gradient intervention separated all eight blur/noise variants from matched originals over two banks, but only four independent sources were corrupted. Same-domain caption contrast preferred supplied captions on 6/12 images; broad natural-language subject contrast preferred the compatible subject 5/6 in each bank, 4/6 in both, versus 0/6 with tags. Those are exploratory, not validated semantic scores. Sol's independent review found cancellation in 22/64 FP32 equal-norm gains (no sign flips) and recommended stable expanded gain and automatic references.

Experiment 13A corrected the computation to -mean(2 E dY + dY^2), using FP64 accumulation. On cached real features compressed sufficient-statistic gain agreed within 1.36e-20; actual output weight perturbation agreed within 0.362% relative RMS. Native reduced-storage inference is not verified equivalent to the browser graph.

Experiment 13B used 20 source families, 10 development and 10 confirmation, one dataset, original-resolution blur or 90% noise, benign brightness controls, four disjoint noise banks, three timesteps. 532 forward sample evaluations, zero optimizer updates. Threshold: development valid-score tenth percentile at 20% contamination. At 20% on confirmation sources, robust automatic selection (top ceil(.75*N) leave-one-out reference rows by median pooled block-12 similarity to other rows) matched the known-original oracle: AUROC 1.0, recall 1.0, FPR 0.0; both cosine and exact gain at update norm .001. Exhaustive secondary check: 45 two-defect mixtures, 90/90 defect appearances, 0/360 valid appearances falsely flagged; these are repeated appearances of 10 sources, not independent images. Median cross-bank rank agreement for exact gain .855. At 40% and 50% contamination robust exact-gain AUROC .430 and .465. Do not infer robustness to coherent concept contamination from blur/noise results.

## Native research tools

Install Python dependencies torch (CPU), numpy, scipy, Pillow, safetensors. Model ZIPs must contain trusted Aurora 100M source and weights; collector executes source from those archives. Never run untrusted model code. Use pinned model revision 8a79ccc3e1c3de521f820c1a5f0544b46debdae8.

- tools/research/frozen_influence.py: stable analytical gradient, compact covariance, exact gain, blind reference selection.
- tools/research/collect_frozen_aurora.py: unified native collector for corruption and cohort pilots, with four noise banks. Input JSON rows contain archive, image, ids (actual tokenizer IDs with BOS 2 and EOS 3, max 192), split and optional cohort (0/1). For corruption mode use 20 source rows, first 10 dev, last 10 test; one ZIP may be passed with --dataset. For cohort mode use 10 independent sources per cohort per split. Remove cohort-specific trigger tokens from caption text before tokenization for the cohort proxy. No raw data or tokens are tracked.
- tools/research/evaluate_frozen_influence.py: evaluation from local .stats.pt; development thresholds frozen before confirmation. Compare oracle, leave-one-out, robust, local and (for corruption) balanced/random methods. Exact gains at .0001/.001/.01/.1 and cosine, natural gain, neighbor and raw-loss controls. This is a consolidated research harness; the original exported experiment bundle contains the exact standalone scripts and complete observations including bootstrap and exhaustive secondary checks. The consolidated corruption random-reference RNG ordering differs from that original script, so results need not match bitwise.
- tools/research/test_frozen_influence.py: synthetic finite difference, compressed gain, nonnegative curvature bound, reference exclusion and pair statistics.

Commands:
    python -m unittest discover -s tools/research -p "test_*.py"
    python tools/research/collect_frozen_aurora.py --model Aurora100M.zip --transformer transformer.zip --dataset DATASET.zip --spec inputs.json --mode corruption --output pilot.json
    python tools/research/evaluate_frozen_influence.py pilot.json.stats.pt scored.json --mode corruption

For cohort mode omit --dataset, include individual archive paths in each input row, pass --mode cohort. The collector emits only local caches; do not publish them. Cross-dataset membership is a proxy for intended compatibility, not a verified style/identity or LoRA outcome. Still required: independent replication on genuinely curated character/style/object datasets with rare valid diversity; caption controls; no-reference spatial features; browser WASM/WebGPU parity and real Fizgig causal tests. Do not enable the frozen pipeline for users until those gates are met.


## Experiment 13E: cross-cohort compatibility proxy (native CPU)

Two prior art datasets, 20 source images each, random sample within each dataset (selection seeds 13055 and 13056), 10 development and 10 confirmation per cohort. All 40 byte hashes unique; minimum 63-bit center-crop pHash Hamming distance across splits 18. Original dataset triggers removed before common-frequency tag prioritization and exact tokenization. This is not a curated character/style-conflict benchmark: captions, visual subject distributions and quality may differ by cohort. Four disjoint banks, t=.5/.7, 320 sample evaluations in 299.74 s, zero optimizer updates. For each target and contamination fraction, 30 repeated 10-image mixtures per split (not independent source images); original-source labels used by evaluator/oracle only. Thresholds at valid development score tenth percentile in 20% mixtures. Both targets at 20%:

| Score | A AUROC | A recall | A FPR | B AUROC | B recall | B FPR |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Robust cosine | .9894 | 1 | .1208 | .9986 | 1 | .0875 |
| Robust gain .001 | .9910 | 1 | .1208 | .9984 | 1 | .1125 |
| Oracle cosine | .986 | 1 | .121 | .996 | .967 | .033 |
| Leave-one-out cosine | .975 | .967 | .121 | .908 | .800 | .025 |
| Local cosine | .986 | .983 | .113 | .854 | .683 | .046 |

One direction misses the <=10% FPR gate with cosine; both miss with exact gain. Robust cosine confirmation AUROC at contamination fractions .1/.2/.4/.5: A .9975/.9894/.9533/.7634; B 1/.9986/.7488/.2301. FPR rises to .5733/.7933 at 50%; no reliable inference of intent at parity. Bank agreement at 20%: A .8074, B .6165; latter misses .80 target. Raw loss achieves AUROC 1 in direction A and 0 in direction B, showing a cohort-level confound and why it is not a general suitability score.

Competing-reference experiment: compare mean candidate influence against development anchors for each cohort, excluding self. With disjoint 20 confirmation images, signed cosine margin at zero assigned 20/20 correctly, AUROC 1; using tenth-percentile dev thresholds instead gave 100% recall and 20% FPR per cohort. Explicit anchor labels make this a guided test, not an unsupervised detector. Cross-bank margin Spearman .883. Retest using committed shared math matched the standalone evaluator exactly. Run:
    python tools/research/evaluate_competing_refs.py pilot.json.stats.pt anchors.json

Simple cosine also matched exact gain on all 45 previous Experiment 13B exhaustive corruption mixtures (90/90 defective appearances, 0/360 valid appearances flagged). Exact quadratic gain does not demonstrate added value here; keep it as research control and consider cosine-only first-pass screening. A genuine high-quality incompatible-image benchmark still needs curated target/foreign examples, matched conditioning (including shared prompt), rare-but-valid diversity, independent datasets and actual training outcomes. No automatic exclusion.

All three synthetic math/reference regression tests passed locally against the committed blob contents. The cohort run used the standalone collector/evaluator; the unified collector has not been independently rerun end-to-end. No source images, individual captions, token IDs or model weights published.


## Experiment 13G — Subject-matched style-cohort test (native CPU)

24 previously untested relative to 13E images: 6 wolves and 6 foxes per cohort, 3 per subject/cohort in development and confirmation. Selection restricted to caption tags solo and anthro with exactly one of wolf/fox; Hungarian pairing across cohorts using 17 normalized tag attributes, mean disagreement 4.75/17. All 24 byte hashes distinct; min cross-split 63-bit crop pHash distance 20. Tags are proxies and artist attribution/actual style/quality not independently verified. Learned null context with full mask for all samples (not empty text), 4 disjoint banks at .5/.7, paired noise within matches; 192 forward sample evaluations, 123.97 s, zero updates.

Blind mixtures consist of three target-cohort majority-subject examples, one target-cohort minority-subject example, and one foreign-cohort same-majority-subject example. All combinations: 18 mixtures per target per split; threshold valid dev 10th percentile, unchanged on confirmation. Blind selector uses only pooled features, never labels; oracle uses known reference membership for comparison. Results (confirmation):

| Metric | A AUROC | A recall | A FPR | B AUROC | B recall | B FPR |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Robust cosine | .9568 | .6111 | 0 | .9861 | .9444 | .0833 |
| Robust exact gain .001 | .9545 | .6111 | 0 | .9861 | .9444 | .0833 |
| Robust representation neighbor | 1 | 1 | .4583 | 1 | 1 | 0 |
| Raw loss (negative) | .8611 | .5 | 0 | .1389 | 0 | 0 |

Cosine protected all 36 minority-subject appearances, detected 28/36 foreign appearances, falsely flagged 6/144 valid appearances. These are repeated appearances, only 12 distinct confirmation sources. Target A fails the 80% recall gate; both meet <=10% FPR. Representation neighbor has perfect ranking but poor threshold transfer for A (33.3% minority false positives), so do not substitute as validated detector. Exact gain again adds no demonstrated value.

Guided competing references: same-subject development anchors assign 12/12 confirmation images to the correct cohort using signed cosine margin; opposite-subject anchors assign 11/12 (11/12 both independent banks; rank agreement .951). Both anchor configurations AUROC 1. Four anchor contrasts (each target and anchor subject) ranked the three same-cohort other-subject confirmation images above the three foreign same-subject confirmation images in all 36 pairwise comparisons. This supports subject-diversity preservation in these two cohorts, not style isolation, automatic detection readiness, or causal LoRA harm. Residual composition, background, color, and quality confounding remains. Need independent curated datasets with explicit target style/subject labels and eventually causal Fizgig validation.

Reproduction: collector --mode matched expects subject (wolf/fox), cohort, pair, split, archive and image, no caption IDs; 3 per split/cohort/subject. Run tools/research/evaluate_matched_subjects.py on the local tensor cache. Actual native run used the standalone previous 13E collector and evaluator adapted for null context and subject matching; consolidated repository collector has not been independently rerun end-to-end. No private data committed; no public interface changes.


## Experimental browser integration (frozen-influence-v1)

Select Frozen Influence (experimental) beside the unchanged miniature training option. Existing captions or visual-only learned null conditioning, Quick (8) or Deep (16) denoiser samples per image across four disjoint noise banks at .5/.7. Zero optimizer updates. Browser uses stable FP64 JS accumulation of full output gradients, compact FP32 stored gradients, pooled block-12 references, top 75% leave-one-exact-image-hash-out robust reference selection, independent reference banks. No covariance in first pass. Two banks kept in memory at a time. Exact duplicates excluded from reference membership; near-duplicate source families are not known automatically. Review flags use provisional lower IQR fences in both banks and a minimum .5 global Spearman agreement; these cutoffs have NOT been validated on unseen datasets. No forced quota or automatic removal. All yellow on weak agreement/spread. Manual Keep protected; no grouping claimed.

Model assets v2 retain the same upstream revision and existing encoder/text/tokenizer when hashes match, export pooled block 12 and include learned null context in the manifest. Browser checks real block-12, full-gradient and null-conditioned signatures. The local server fetches the versioned release; v1 remains supported for miniature training. v2 is published only after the real CPU browser test passes. Static custom model mirrors must provide v2 for this option. GPU parity is checked at runtime; actual physical WebGPU speed and quality, memory scaling, threshold transfer and real LoRA outcomes are still unverified.

The explicit Frozen Influence request uses the v2 graph contract; local/offline v1 still works for miniature training. Larger reports store reference membership as zero-based indices into records (hash lists additionally included for up to 400 records), avoiding duplicated long hashes in large exports.


## One-button scan readiness: retrospective cutoff and timestep audit

Preserve both Aurora sizes for research, 100M as the only public model. Do not run both model sizes or both training methods by default without measured incremental benefit. The earlier matched 12-image raw-loss pilot gave bank Spearman .951 (6M) and .986 (100M), cross-model .476; it did not compare frozen influence. In 6M Experiment 11A (281 images) epoch-8 trained and frozen difficulty ranks correlated .9989; agreement with actual historical Fizgig difficulty .391 vs .389 (bank 1), so the training expense did not add much to that specific diagnostic. It is not a direct comparison of influence methods.

Replay the current deployed browser two-bank rule (Q1 - 1.5 IQR, global rank agreement >=.5) on existing 13B and 13E robust-reference cosine scores. These are native observations, not browser outputs; original sampling protocols differ. At 20% contamination: severe defects 10/24 red, 12 yellow, 2 green; cohort A foreign 1/60 red, 14 yellow, 45 green; cohort B 3/60 red, 41 yellow, 16 green. Zero false reds on 576 valid appearances. This is not the calibrated research classifier: high AUROC alone does not ensure detection.

Alternative research cutoff: both banks below 0.70 of their own positive median, retaining global rho >= .5. Selected using only prior development rows, sweeping ratio .05 to 1 by .05, maximizing worst-group recall then mean recall subject to <=10% max valid FPR in each 0/10/20% development group. At 20% confirmation: extreme defects 24/24, 2/96 false positives; cohort A 59/60, 13/240 false positives; cohort B 46/60, 1/240 false positives. Clean benchmark 12/120 false positives. Removing rank gate improves B recall to 55/60 but is not authorized. Do not deploy this alternative: the same confirmation sets have been inspected previously and no new independent calibration was done. Further stress test of the unchanged .70 ratio cutoff on 13G's 5-image mixtures (below browser minimum): A recall 15/18, valid false positives 12/72, minority FPR 3/18; B recall 7/18, valid false positives 3/72, minority FPR 0/18. Does not pass acceptance gates.

13G cached gradient timestep ablation with *unchanged* pooled two-timestep feature-based reference selection: AUROC A/B both .957/.986; only t=.5 .838/.870; only t=.7 .935/.965. Not actual half-cost inference, since reference features still use both t values. Keep both timesteps for now.

Real CPU browser frozen worker passed 80 evaluations / zero updates on 10 synthetic images (workflow 47990299514, job 147220655957); Linux/Windows 248 regression tests passed; actual v2 release published. Full scan passed again on latest code in workflow 47990483540. Slim ZIP 6,344,849 bytes, base64 8,459,800 bytes on bc89d5f. Physical WebGPU and representative full-dataset browser timings remain unverified.

UI decision: do not hide the experimental controls yet. Target single Start Scan with automatic device, initial 8-draw frozen scan, targeted independent confirmation as a research direction, evidence and uncertainty rather than forced removals. Compare caption-conditioned and learned-null signals on identical representative data, test real 6M vs 100M influence with matched inputs, test incremental benefit of training, validate cutoff and high-contamination abstention on independent datasets, and verify actual Fizgig outcomes before choosing a final automatic workflow. No public scoring or UI changes from this audit.

## Experiment 14 — Adaptive Start Scan preview

### GPU evidence replay

The two supplied complete reports contained 407 matching image/caption hashes, one model revision, eight evaluations per image, zero optimizer updates, and nine recorded backend parity checks per scan. Relative RMS values were at most 0.00001046. Replay the reports locally with:

    node tools/research/audit-browser-influence.mjs CAPTION_REPORT.json VISUAL_REPORT.json

| Measurement | Captions | Learned null |
| --- | ---: | ---: |
| Recorded wall time | 523,292 ms | 501,856 ms |
| Recomputed bank Spearman | 0.912510 | 0.791621 |
| Recomputed mean gradient cosine | 0.180015 | 0.145894 |
| Recomputed reference overlap, intersection / larger bank | 96.010% | 96.691% |
| Per-bank minimum | 0.02055 / 0.01438 | 0.01660 / 0.00605 |
| Per-bank lower IQR fence | −0.06490 / −0.08191 | −0.00585 / −0.02129 |
| Replayed green / uncertain / red | 407 / 0 / 0 | 407 / 0 / 0 |
| Both scores below half the respective median | 25 | 25 |

Cross-conditioning mean-score Spearman is 0.929947. The half-median sets overlap on 19 images and have a union of 31. Every score was positive and every fence negative, so all green follows from the old rule. Agreement in ranking and reference membership shows repeatability under the tested noise draws. It gives no false-positive rate, and it does not validate that the majority defines the intended dataset.

### Preview inference policy

The default workflow uses one Start Scan button and verified WebGPU with WASM fallback at session setup. It keeps the original 100M caption-conditioned quick pass, paired banks and both timesteps. An image enters the visual screen with either score below 55% of that bank's positive median, nonpositive, or below its legacy fence. This cutoff routes measurement and is not a decision threshold. There is no quota. Missing captions use the learned null context. If all captions are absent, the initial visual results can surface weak compatibility without a cross-conditioning verdict.

A targeted visual pass draws 8–24 reference images from the stable caption reference core and 8–24 disjoint controls by hash. No candidate's exact image hash contributes to its own reference direction. Controls set visual-score medians, using independent candidate/reference noise. Visual targets reuse the initial noise under the other conditioning to reduce variation. An ambiguous pair gets one independently seeded candidate redraw against its existing reference. The repeated candidate draw does not constitute an independent reference bank. Local comparisons use mutual block-12 neighbors, no candidate hash, and independent reference gradients. Three shared neighbors and stronger scores in both banks produce a possible diversity explanation, not a validated group label.

Consistent positive-but-low scores lead to review, disagreement or poor reference support leads to uncertainty, and priority requires negative gradient cosine in both comparisons under both conditions with no stronger local explanation. Negative cosine describes first-order opposition to the selected gradient in the measured output projection. The application cannot determine downstream LoRA interference, infer intended subject mix, or decide which image should be removed. Keep decisions are protected and no image is edited or removed. The model assets remain outside the application package and are downloaded into verified browser storage. Research settings retain the old miniature-training and full caption/null scans. Aurora 6M, miniature training, and quadratic influence do not run in the default workflow. Block 12 is used for references and peer context, with no stand-alone representation classifier.

The caption report sends 77/407 images to visual confirmation and covers all 25 images flagged by the full visual report under the retrospective half-median rule. The runtime design would need 484 additional denoiser evaluations on that routing, at most 638 if all candidates require a redraw. That is 81–85% fewer visual calls than a full visual scan, or 40–43% fewer calls overall than two full scans. This is a reproduced routing and call-count calculation. The reports do not include gradient vectors, so they cannot show whether the compact visual panel reproduces full-visual decisions or whether the shortlist benefits training.

### Next validation and exit criteria

1. Run full and targeted visual references on the same cached latent inputs, with the same initial noise, on independent photographic, stylized, anthropomorphic, and NSFW datasets. Freeze cutoffs before these runs. Compare against caption-only, full null-only, and both full scans. Measure shortlist retention, false flags on clean rare concepts, abstention, and actual CPU/WebGPU wall time. Include 0%, 10%, 20%, and 40–50% contamination and competing intended groups. Treat the full two-pass score as a comparison baseline, not ground truth. A provisional target is at least 90% retention of jointly flagged full-scan candidates, less than 10% false flags on labeled clean minority examples, and at least 30% fewer calls overall.
2. Test whether outcomes depend on the small reference panel. Repeat with three independently selected panels and report per-image stability. Compare with matched labeled references for mixed datasets. Automatic references cannot settle which cohort was intended without additional evidence. Stress test near-duplicates separately because exact-byte deduplication does not protect against repeated source families.
3. In Fizgig, freeze the score and compare full dataset, score-selected removal, several matched random-removal draws, Fizgig-loss-selected removal from a separate run, and full-dataset adaptive weighting. Start at the verified shortlist size (19/407, about 5%) with three paired training seeds. Match optimizer updates, schedule, initialization, and held-out prompt and generation seeds. Balance random groups for subject/folder exposure, account for the retained-images exposure increase, and run a fixed-exposure sensitivity check. Track historical per-image residual and convergence as secondary diagnostics. Use blinded held-out generation preferences, fidelity, diversity, rare coverage, and copying as outcomes. Repeat on new datasets and at 10/15/20% only after a positive pilot. No Fizgig code change is needed to run these controls with existing datasets, saved loss logs and training controls.
4. Require improvement against matched random and the strongest cheap baseline with a paired interval excluding zero and no material loss of rare coverage before calling the score predictive. If targeted confirmation fails the full-scan agreement or runtime gate, retain a caption-only screen with explicit abstention and use full null scans in research. If neither policy improves real LoRA outcomes, revisit the reference objective before introducing more model compute.

## Experiment 15 — Audit of the 913-image Start Scan

### Results from the saved browser export

Replay with `python tools/research/audit_adaptive_evidence.py SCAN.json [13B.zip 13E.zip 13G.zip]`. The optional archives contain previously measured native experiments, not new browser runs. No dataset rows or images are versioned here.

- 913 unique hashes, 913 text encodes, 8,032 denoiser calls, zero optimizer updates, 1,312,932 ms, WebGPU with no whole-session fallback. Nine recorded numerical checks passed, with maximum relative RMS 0.00001046. The export does not identify individual GPU operators.
- Caption-bank Spearman .734054 across the dataset. Visual-bank Spearman .294478 within the 112 screened images only. Range restriction means those two correlations cannot be compared as if both covered the entire dataset. Caption versus visual within that same screened set was .374398 when ranked by the larger (more favorable) median-normalized bank score.
- Raw classifications are 801 green, 112 yellow and zero red. Yellow includes 83 mixed, 14 with stronger peer compatibility, and 15 repeatedly weak. At least one score was negative for one caption comparison and seven visual comparisons, counting images in each condition. No image had both banks negative within either condition.
- Of 48 extra visual draws, 18 were below half their control median. Three images newly met the repeated-low rule, raising it from 12 to 15. The cost was 96 calls. The additional draw shares its reference with the original visual bank and is triggered by disagreement. This measures changes in the existing rule, with neither independent replication of the reference nor a measured gain in decision accuracy.
- Per-image caption references contained 684 images in each bank, with 97.66% minimum membership overlap. 669 images appeared in at least half of the reference sets in both banks and 212 never appeared in either. Six of the 15 repeatedly weak images entered at least one caption reference. The 24-image visual reference panel included one of the 112 screened images. The 24 calibration controls included two. Leave-one-hash-out excludes a target from its own reference. It permits related source images and says little about the suitability of a reference for someone else's image.

Threshold sensitivity, using the original 112 screened images wherever visual confirmation is needed. The two-condition columns exclude the peer override and use the stored redraw only where it can resolve a bank. Replaying a larger threshold cannot fill missing visual measurements or simulate redraws triggered under a different policy.

| Median fraction | Weak in both caption banks | Weak in both conditions before redraw | Weak in both conditions with redraw | Caption-weak without visual data |
| --- | ---: | ---: | ---: | ---: |
| .35 | 4 | 2 | 2 | 0 |
| .40 | 6 | 3 | 3 | 0 |
| .50 | 25 | 12 | 15 | 0 |
| .55 | 39 | 18 | 22 | 0 |
| .60 | 54 | 27 | 31 | 2 |
| .70 | 97 | 44 | 47 | 27 |

Two-bank caption cutoffs at median minus 1.5, 2, 2.5 and 3 scaled MAD select 31, 4, 2 and 0, respectively. The two legacy Tukey lower fences select zero jointly. These are descriptive comparisons. A false-positive or detection rate for the 913 photos requires verified labels or controlled interventions. A MAD cutoff also depends on the residual distribution and can fail when the dataset is broadly contaminated. The sampled visual control score distributions were absent from the export, so visual MAD, control bootstrap intervals and alternative reference centers cannot be reconstructed.

### Controlled comparisons

Replayed the archived 13B test split using a fixed half-median cutoff in two banks in one condition. This is separate from the browser's two-condition classifier. At 20% contamination, robust references surfaced 8/8 extreme blur and 16/16 noise appearances with 0/88 original and 0/8 benign brightness flags. Requiring negative cosine in both banks surfaced 0/24 defects. At 40% contamination the same ratio caught 19/23 blur and 1/25 noise. At 50% it caught 25/28 blur and 0/32 noise, with 5/52 originals flagged. These are repeated appearances within mixtures built from 10 held-out source families, not hundreds of independent images.

In 13E (foreign cohort as a proxy for incompatible style) the robust paired half-median rule at 20% caught 53/60 and 37/60 foreign appearances, with 4/240 and 0/240 valid flags, depending on the target cohort. At 50% it caught 2/150 in each cohort direction. Local references at 20% caught 44/60 and 10/60. Their local-cohort agreement can conceal a coherent incompatible cluster. In 13G, the archived robust cutoff rejected 0/36 legitimate minority appearances but caught only 28/36 foreign appearances. The two target directions had recall 61.1% and 94.4%. These cohorts proxy style compatibility and do not establish LoRA harm.

The broad reference favors representational centrality. Gradient magnitude can also change the center because reference gradients are summed before normalization. Consistent reference membership and high similarity among local peers may indicate a coherent cohort, including a cohort of similar defects. They do not establish representativeness, cleanliness or user intent. The four-vector cohort regression explicitly demonstrates zero global and perfect local compatibility on a minority cluster. There is no label in that geometry that identifies the cohort as harmful or useful.

### Changes supported by this evidence

Use four advisory tiers in Results. Existing `repeated-low` evidence displays as **Consistently weak** (orange). Old and new adaptive exports keep the raw status and numeric evidence so their protocol and existing consumers remain stable. Reimporting the 913-image report yields 801 green, 97 yellow, 15 orange and zero red, without rerunning the model. The weakest-first view compares the larger of the two initial scores as a fraction of its own bank median. An image therefore ranks as weak only to the extent the more favorable bank supports that reading. Missing/invalid values sort last. Separate initial, visual and peer ratios, bank values, the optional redraw, reference overlap and the classifier's reason remain visible. Sorting does not impute missing visual scores or combine incomparable cohort medians into a probability. The priority/red rule, Keep protection and sampling budget were preserved.

### Next gate

1. Reimport the existing report first, inspect the 15 orange images and a blind sample of matched green, mixed and peer-explained images, and annotate useful rare styles separately from actual defects. Freeze that shortlist before model tests. Inspect the three redraw promotions separately.
2. On a smaller labeled scan, compare the existing robust reference with a leave-source-cluster-out reference, a group-balanced center, and a gradient-length-normalized center. Use each on the same candidate gradients with near-duplicate families kept together. Include disjoint 24/48/96 reference and control panels where available, log the individual control scores, and measure shortlist agreement and uncertainty across independent panels. A numerically stable majority is insufficient when labeled clean and contaminated groups exchange places. Use abstention where panel choice changes the recommendation. No new default panel or threshold until held-out clean/minority false flags and known-defect recall are measured.
3. For Fizgig, create a run-specific manifest linking exact image and caption SHA-256, training item key, repeat/group, original holdout membership and preprocessing version. Current per-image logs record keys/timestep/loss but do not authenticate image bytes. The 913-image and prior 281-image evidence sets have zero shared image hashes, so the older logs cannot validate this scan. Freeze the 15-item orange list for a first paired Krea 2 pilot. Compare full data, multiple 15-image random removals matched on group/aspect coverage, orange removal, and adaptive weighting. Use identical initialization, optimizer-update budget, held-out groups/prompts and generation seeds, with at least three paired training seeds. Separately measure timestep-adjusted residual, stuck persistence and learning slope. Keep blinded generation fidelity, novelty/copying and rare-coverage as primary outcomes. Widen the removal fraction only after an observed quality benefit.

### Additional native image controls

`python tools/research/audit_adaptive_controls.py MODEL_DIR OUTPUT.json` ran 328 denoiser evaluations on the same hash-verified v2 Aurora graphs, using ONNX Runtime CPU, eight clean procedural anchors and three independent procedural image families. Each family used the same noise and original caption across pixel variants. The mismatch kept pixels fixed and changed only the caption. Each image had two independent caption-conditioned candidate/reference pairs at .5 and .7. These high-contrast geometric scenes are a controlled smoke test, not a representative photographic or art benchmark. Scores were compared with the corresponding unmodified image in each bank. These results do not validate the browser classification or any new thresholds.

| Variant | Median paired cosine change, averaged over banks | Lower in both banks |
| --- | ---: | ---: |
| Moderate blur | −.23914 | 3/3 |
| Severe blur | −.36277 | 3/3 |
| Added noise | −.65050 | 3/3 |
| JPEG compression, quality 4 | −.59581 | 3/3 |
| Shuffled regions | −.16981 | 3/3 |
| Mismatched caption | −.01718 | 3/3 |
| Intrusive overlay | −.64434 | 3/3 |
| Low-detail variant | −.03409 | 2/3 |
| Mild brightness increase | −.01444 | 3/3 |
| Mild contrast increase | −.00632 | 3/3 |

The mismatch effect was similar in size to the benign brightness change, and benign changes also lowered scores in both banks. Reproducible direction alone therefore cannot distinguish a defect from a benign variation. The compact browser visual panel, valid unusual subjects, moderate real-world compression and actual LoRA outcomes still need independent validation.

### Wider review rerun

New caption-conditioned scans retain the original screen and also confirm images below 70% of both caption-bank medians. Review priority keeps repeated weakness below 50% first, then shows the wider group when caption and visual evidence both support it. Keep protection, the local-peer check, the red rule, and the 50% redraw trigger stay in effect. In the saved 913-image scan, 27 additional caption candidates would route to visual confirmation. The final count depends on new measurements. Importing old evidence does not create new confirmation data.

### Relative red calibration

New adaptive scans use a provisional red rule after the existing reference,
local-peer, and Keep checks. All four original scores must be below 70% of
their respective medians. A redraw shares its reference center and may support
orange only. Four negatives retain their specific gradient-opposition evidence.
On the 913-image export this rule replays as 44 red, 3 orange, 92 yellow
(including 27 waiting for visual confirmation), and 774 green. No lower or
upper quota is applied. Import keeps the saved verdicts. The controlled
single-condition archive showed false flags at 70%, so red remains a
manual review priority and the new cross-condition rule still needs validation.

### 72.5% relative cutoff

The next replay widens routing and review from 70% to 72.5%, with four original
banks still required for relative red. The saved 913-image evidence yields 54 red
at 72.5%, compared with 44 at 70%. Respectively 35 and 27 caption-qualified
images have no stored visual scores. This is a sensitivity check on the same
dataset. The new cutoff is an exploratory review setting and has no measured
false-positive rate for the joint four-bank rule.


### 77% relative cutoff preview

Offline replay of the saved 913-image report at a 77% cutoff produced 61 red
manual-review candidates, compared with 54 at 72.5%. Confirmation routing rose
from 147 to 175; respectively 35 and 63 routed images lack cached visual
measurements and require fresh confirmation in a new scan. Before confirmation,
the replay classified the remaining cases as 5 orange, 51 yellow and 738 green,
with 58 abstentions pending visual measurements (5 of those were already
explained by compatible local peers). The 77% setting has not been independently
validated for false-positive rates. Green is not evidence of training suitability,
and red is a compatibility review priority rather than proof of training harm.
