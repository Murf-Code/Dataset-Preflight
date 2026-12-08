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
