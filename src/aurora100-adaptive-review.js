import {cosine, quantile, unit} from './aurora100-influence-math.js';

export const AUTO_INFLUENCE_METHOD = 'frozen-influence-adaptive-v1';
const SCREEN_RATIO = .55;
const CONFIRM_RATIO = .5;
const WIDER_REVIEW_RATIO = .725;
const MAX_REFERENCES = 24;
const MAX_CONTROLS = 24;

export function weakBanks(scores, medians, ratio = CONFIRM_RATIO) {
  return scores.map((score, i) => Number.isFinite(score) &&
    (score <= 0 || (medians[i] > 0 && score < ratio * medians[i])));
}

export function screenForConfirmation(scores, medians, fences, {wider = true} = {}) {
  if (wider && medians.every(m => m > 0) && weakBanks(scores, medians, WIDER_REVIEW_RATIO).every(Boolean)) return true;
  return weakBanks(scores, medians, SCREEN_RATIO).some((weak, i) =>
    weak || (Number.isFinite(scores[i]) && fences[i] !== null && scores[i] < fences[i]));
}

// The review pool and calibration controls have different jobs. Pick the controls
// by hash, independently of gradient scores, and keep them out of the center.
export function confirmationPanel(rows, pairs, representatives) {
  const distinct = new Map(representatives.map(i => [rows[i].imageHash, i]));
  const votes = pairs.map(pair => {
    const counts = new Map();
    for (const i of representatives) {
      for (const j of pair[i].reference_indices) {
        counts.set(rows[j].imageHash, (counts.get(rows[j].imageHash) ?? 0) + 1);
      }
    }
    return counts;
  });
  const byHash = [...distinct.keys()].sort();
  const count = Math.min(MAX_REFERENCES, Math.floor(byHash.length / 2));
  const typical = byHash.filter(hash => votes.every(bank => (bank.get(hash) ?? 0) >= representatives.length / 2));
  if (count < 8 || typical.length < count) return null;
  // Spread a deterministic sample across the stable core instead of using only its highest-frequency members.
  const refs = new Set(Array.from({length:count}, (_, i) => typical[Math.floor((i + .5) * typical.length / count)]));
  const controls = byHash.filter(hash => !refs.has(hash)).slice(0, MAX_CONTROLS);
  if (controls.length < 8) return null;
  return {references:[...refs].map(hash => distinct.get(hash)), controls:controls.map(hash => distinct.get(hash))};
}

function calibratedMedian(values) {
  const valid = values.filter(Number.isFinite);
  return valid.length >= 8 ? quantile(valid, .5) : null;
}

export async function confirmVisually({targets, panel, measure}) {
  const scores = new Map(targets.map(i => [i, []]));
  const medians = [], additional = new Map();
  for (let pair = 0; pair < 2; pair++) {
    const centerSum = new Float64Array(65536), referenceGradients = new Map();
    for (const i of panel.references) {
      const gradient = await measure(i, pair*2+1, 0);
      for (let j = 0; j < gradient.length; j++) centerSum[j] += gradient[j];
      if (scores.has(i)) referenceGradients.set(i, gradient);
    }
    const center = unit(centerSum);
    const centerFor = i => {
      const own = referenceGradients.get(i);
      return own ? unit(Float64Array.from(centerSum, (v, j) => v-own[j])) : center;
    };
    const controls = [];
    for (const i of new Set([...panel.controls, ...targets])) {
      const score = cosine(await measure(i, pair*2, 0), centerFor(i));
      if (scores.has(i)) scores.get(i).push(score);
      if (panel.controls.includes(i)) controls.push(score);
    }
    medians.push(calibratedMedian(controls));
    // Retain only the centers needed for a possible extra draw.
    for (const i of targets) {
      let centers = additional.get(i);
      if (!centers) additional.set(i, centers = []);
      centers.push(centerFor(i));
    }
  }
  const extra = new Map();
  if (medians.every(m => m > 0)) {
    for (const [i, first] of scores) {
      const low = weakBanks(first, medians);
      if (!first.every(Number.isFinite) || low[0] === low[1]) continue;
      // A third, independently seeded comparison resolves candidate-side noise.
      // The existing reference center is reused and is not counted as a new reference bank.
      const pair = low[0] ? 1 : 0;
      const score = cosine(await measure(i, pair*2, 1), additional.get(i)[pair]);
      extra.set(i, {pair, score});
    }
  }
  return {scores, medians, extra};
}

export function reviewEvidence({caption, medians, stable, triggered, visual, visualMedians, extra, peers, sharedPeers, locked, protectedKeep, hasCaption, visualOnly=false}) {
  if (protectedKeep) return {status:'yellow', evidence:'protected', reason:'Manual Keep is protected. Compatibility measurements are available for inspection.'};
  if (!stable || !caption.every(Number.isFinite) || !medians.every(m => m > 0) || !locked) {
    return {status:'yellow', evidence:'abstained', reason:'Independent measurements or reference membership were too uncertain for a recommendation.'};
  }
  if (visualOnly) return triggered?
    {status:'yellow', evidence:'visual-only-low', reason:'Weak visual compatibility. Review whether the image adds useful coverage.'}:
    {status:'green', evidence:'no-signal', reason:'The visual comparisons found no weak compatibility signal.'};
  if (!hasCaption) return {status:'yellow', evidence:'missing-caption', reason:'No usable caption was available. Visual measurements cannot confirm agreement across both conditions.'};
  if (!triggered) return {status:'green', evidence:'no-signal', reason:'The initial comparisons found no weak compatibility signal.'};
  if (sharedPeers >= 3 && peers.every((v,i) => Number.isFinite(v) && v > caption[i]+.05 && v >= medians[i]*.75)) {
    return {status:'yellow', evidence:'compatible-peers', reason:'Compatibility was stronger with nearby images in both comparisons. This may be useful dataset diversity.'};
  }
  if (!visual?.every(Number.isFinite) || !visualMedians?.every(m => m > 0)) {
    return {status:'yellow', evidence:'abstained', reason:'Weak initial compatibility. Independent visual confirmation was unavailable or inconclusive.'};
  }
  if (caption.every(v => v < 0) && visual.every(v => v < 0)) {
    return {status:'red', evidence:'gradient-opposition', reason:'Gradients pointed against the selected references in both caption and visual comparisons. Inspect the images and references together.'};
  }
  // Red needs both original banks in both modes. A redraw reuses its
  // reference center and can support an orange review only.
  if (weakBanks(caption, medians, WIDER_REVIEW_RATIO).every(Boolean) &&
      weakBanks(visual, visualMedians, WIDER_REVIEW_RATIO).every(Boolean)) {
    return {status:'red', evidence:'paired-relative-low', reason:'Both original caption and both original visual scores were below 72.5% of their respective medians. Priority for manual review.'};
  }
  function confirmedBelow(ratio) {
    if (!weakBanks(caption, medians, ratio).every(Boolean)) return false;
    const visualWeak = weakBanks(visual, visualMedians, ratio);
    return visualWeak.every(Boolean) ||
      Boolean(extra && visualWeak[1-extra.pair] && weakBanks([extra.score], [visualMedians[extra.pair]], ratio)[0]);
  }
  if (confirmedBelow(CONFIRM_RATIO)) {
    return {status:'yellow', evidence:'repeated-low', reason:'Compatibility was below half the respective medians across caption and repeated visual comparisons. Review this image first.'};
  }
  if (confirmedBelow(WIDER_REVIEW_RATIO)) {
    return {status:'yellow', evidence:'wider-review', reason:'Compatibility was below 72.5% of the respective medians across caption and repeated visual comparisons. Check whether the image adds needed coverage.'};
  }
  return {status:'yellow', evidence:'mixed', reason:'Caption and visual comparisons did not consistently show weak compatibility. Review in dataset context.'};
}
