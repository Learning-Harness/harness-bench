/**
 * Timeline saved with every run scorecard: the same per-step series, alerts
 * and category counts the live panel draws, so a saved run can be charted
 * and compared later exactly as it looked live.
 *
 * DSH logs are replayed through the `harnessBench` projection itself (one
 * fold, one definition of every number). Other adapters' records do not use
 * DSH event shapes, so their timeline is rebuilt from the normalized run.
 */
import { MAX_POINTS, foldEvents, makeLiveProjection } from './fold.js';

export function buildTimeline(records, run, config, adapterId) {
  if (adapterId === 'dsh') {
    const events = records.filter((record) => record && record.type !== 'session');
    const { v } = foldEvents(makeLiveProjection(config), events);
    if (v.series.length > 0) return fromView(v, 'projection');
  }
  return fromRun(run);
}

function fromView(v, source) {
  return {
    source,
    contextWindow: v.contextWindow,
    series: v.series,
    droppedPoints: v.droppedPoints,
    alerts: v.alerts,
    byCategory: v.byCategory,
    errorsByCategory: v.errorsByCategory,
    peakContextTokens: v.peakContextTokens,
    cacheHitRate: v.cacheHitRate,
  };
}

function fromRun(run) {
  const callsByStep = new Map();
  const byCategory = {};
  const errorsByCategory = {};
  for (const call of run.calls) {
    const key = `${call.turn}:${call.step}`;
    const entry = callsByStep.get(key) ?? { calls: 0, errors: 0 };
    entry.calls += 1;
    byCategory[call.category] = (byCategory[call.category] ?? 0) + 1;
    if (call.result?.isError) {
      entry.errors += 1;
      errorsByCategory[call.category] = (errorsByCategory[call.category] ?? 0) + 1;
    }
    callsByStep.set(key, entry);
  }
  const all = run.steps.map((step, index) => {
    const usage = step.usage ?? {};
    const counts = callsByStep.get(`${step.turn}:${step.step}`) ?? { calls: 0, errors: 0 };
    return {
      n: index + 1,
      turn: step.turn,
      step: step.step,
      at: Number.isFinite(step.at) ? step.at : null,
      input: usage.input ?? 0,
      cacheRead: usage.cacheRead ?? 0,
      cacheWrite: usage.cacheWrite ?? 0,
      output: usage.output ?? 0,
      context: (usage.input ?? 0) + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0),
      calls: counts.calls,
      errors: counts.errors,
      compaction: false,
    };
  });
  const series = all.slice(-MAX_POINTS);
  const total = run.totals?.usage ?? {};
  return {
    source: 'run',
    contextWindow: run.totals?.contextWindow ?? null,
    series,
    droppedPoints: all.length - series.length,
    alerts: [],
    byCategory,
    errorsByCategory,
    peakContextTokens: series.reduce((max, point) => Math.max(max, point.context), 0),
    cacheHitRate: (total.input ?? 0) + (total.cacheRead ?? 0) > 0 ? Math.round(((total.cacheRead ?? 0) / ((total.input ?? 0) + (total.cacheRead ?? 0))) * 1000) / 1000 : null,
  };
}
