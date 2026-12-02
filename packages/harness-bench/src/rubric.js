/**
 * The scoring rubric: dimension scores → weighted composite.
 *
 * Chain rule (from JobBench's fact-anchored chains): a dimension with a failed
 * mandatory check scores 0, so a harness cannot compensate for missing token
 * accounting with pretty charts. See docs/DETAIL.md for the rationale and for
 * how to override weights.
 */
import { enrichRun } from './analyze.js';
import { evaluateAll } from './metrics/index.js';
import { round } from './util.js';

export function gradeOf(score) {
  if (!Number.isFinite(score)) return '—';
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  if (score >= 50) return 'E';
  return 'F';
}

/**
 * @param {object} run - canonical ProbeRun.
 * @param {{config:object, task:object|null, runId:string}} ctx
 * @returns {object} scorecard
 */
export function buildScorecard(run, ctx) {
  enrichRun(run, ctx.config);
  const dimensions = evaluateAll(run, { config: ctx.config, task: ctx.task, outcome: ctx.outcome ?? null });
  const configured = ctx.config.weights ?? {};
  let weightSum = 0;
  let scoreSum = 0;
  const usedWeights = {};
  for (const [id, dimension] of Object.entries(dimensions)) {
    const weight = Number.isFinite(configured[id]) ? configured[id] : 0;
    if (dimension.score === null || weight <= 0) continue;
    usedWeights[id] = weight;
    weightSum += weight;
    scoreSum += dimension.score * weight;
    dimension.weight = weight;
  }
  const composite = weightSum > 0 ? round(scoreSum / weightSum, 1) : 0;
  const normalized = {};
  for (const [id, weight] of Object.entries(usedWeights)) {
    normalized[id] = round(weight / weightSum, 4);
  }
  const flags = [];
  for (const [id, dimension] of Object.entries(dimensions)) {
    for (const flag of dimension.flags ?? []) flags.push({ dimension: id, message: flag });
    for (const item of dimension.checks) {
      if (item.mandatory && item.status === 'fail') {
        flags.push({ dimension: id, message: `Mandatory check failed: ${item.label}` });
      }
    }
  }
  if (run.log.badLines > 0) flags.push({ dimension: 'logging', message: `${run.log.badLines} log lines were unparsable` });

  return {
    schemaVersion: 1,
    mode: 'run',
    runId: ctx.runId,
    createdAt: new Date().toISOString(),
    harness: { ...run.harness },
    task: ctx.task
      ? {
          suite: ctx.task.suiteId,
          id: ctx.task.id,
          title: ctx.task.title,
          promptHash: ctx.task.promptHash ?? null,
        }
      : null,
    totals: {
      turns: run.turns.length,
      steps: run.steps.length,
      toolCalls: run.calls.length,
      skillLoads: run.skills.length,
      pluginCalls: run.plugins.length,
      events: run.log.events,
      usage: run.totals.usage,
      costUsd: run.totals.costUsd,
      peakContextTokens: run.totals.peakContextTokens,
      contextWindow: run.totals.contextWindow,
      durationMs: run.durationMs,
      errorCount: run.log.errors,
    },
    dimensions: normalizeDimensions(dimensions),
    composite: {
      score: composite,
      grade: gradeOf(composite),
      weights: normalized,
      renormalized: weightSum !== 1,
    },
    flags,
    notes: run.meta.notes,
    source: {
      file: run.meta.source?.file ?? null,
      adapter: run.meta.source?.adapter ?? null,
      bytes: run.meta.source?.bytes ?? 0,
      sha256: run.meta.source?.sha256 ?? null,
    },
  };
}

function normalizeDimensions(dimensions) {
  const out = {};
  for (const [id, dimension] of Object.entries(dimensions)) {
    out[id] = {
      id: dimension.id,
      label: dimension.label,
      score: dimension.score,
      grade: gradeOf(dimension.score),
      weight: dimension.weight ?? null,
      summary: dimension.summary,
      evidence: dimension.evidence,
      checks: dimension.checks,
      flags: dimension.flags ?? [],
    };
  }
  return out;
}
