/**
 * Aggregates over repeated task scores, as Harness-Bench reports them:
 * mean Q, R0.8 (share of runs scoring >= 80), R1 (share passing every case),
 * each with a 95% percentile-bootstrap confidence interval.
 *
 * The resampler is seeded, so the same scores always give the same interval.
 */

const DEFAULT_RESAMPLES = 2000;

/**
 * @param {{score:number, full:boolean}[]} runs - one entry per scored run (score 0..100).
 * @param {{resamples?:number, seed?:number}} [options]
 */
export function aggregateRuns(runs, options = {}) {
  const scored = runs.filter((run) => Number.isFinite(run.score));
  const n = scored.length;
  if (n === 0) return { runs: 0, mean: null, r08: null, r1: null, ci: null };
  const scores = scored.map((run) => run.score);
  const at80 = scored.map((run) => (run.score >= 80 ? 1 : 0));
  const full = scored.map((run) => (run.full ? 1 : 0));
  const out = {
    runs: n,
    mean: round1(mean(scores)),
    r08: round1(mean(at80) * 100),
    r1: round1(mean(full) * 100),
    ci: null,
  };
  if (n >= 2) {
    const random = mulberry32(options.seed ?? 0x5eed);
    const resamples = options.resamples ?? DEFAULT_RESAMPLES;
    const means = [];
    const r08s = [];
    const r1s = [];
    for (let b = 0; b < resamples; b += 1) {
      let s = 0;
      let a = 0;
      let f = 0;
      for (let i = 0; i < n; i += 1) {
        const j = Math.floor(random() * n);
        s += scores[j];
        a += at80[j];
        f += full[j];
      }
      means.push(s / n);
      r08s.push((a / n) * 100);
      r1s.push((f / n) * 100);
    }
    out.ci = { level: 0.95, resamples, mean: interval(means), r08: interval(r08s), r1: interval(r1s) };
  }
  return out;
}

function interval(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const pick = (q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))];
  return [round1(pick(0.025)), round1(pick(0.975))];
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
