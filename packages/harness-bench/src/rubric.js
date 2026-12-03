/**
 * The scorecard: three separate answers, never folded into one number.
 *
 * 1. `composite` — the task score Q (Harness-Bench, arXiv:2605.27922): only
 *    for a task actually run by the runner and checked on its final artifacts.
 *    A plain session has no task, so it gets no score (`kind: "observed"`).
 * 2. `figures` — raw session numbers (turns, failures, tokens, cost) reported
 *    beside the score, as Harness-Bench reports tokens/requests/cost.
 * 3. `capability` — a checklist of what the harness's log records (tokens,
 *    calls, logging, reproducibility, declared UI). It is constant for a given
 *    harness format, so it compares harnesses, not sessions.
 *
 * Chain rule (JobBench): a failed mandatory check zeroes its dimension.
 */
import { enrichRun } from './analyze.js';
import { evaluateAll } from './metrics/index.js';
import { sessionFigures } from './metrics/session.js';
import { pluginUsage } from './metrics/plugins.js';
import { harnessScore } from './metrics/harness.js';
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
  enrichRun(run, ctx.config, ctx.price);
  const outcome = ctx.outcome ?? null;
  const dimensions = evaluateAll(run, { config: ctx.config, task: ctx.task, outcome });
  const taskDimension = dimensions.task ?? null;
  const configured = ctx.config.weights ?? {};
  let weightSum = 0;
  let scoreSum = 0;
  const usedWeights = {};
  for (const [id, dimension] of Object.entries(dimensions)) {
    if (id === 'task') continue; // the task is the score, not a capability
    const weight = Number.isFinite(configured[id]) ? configured[id] : 0;
    if (dimension.score === null || weight <= 0) continue;
    usedWeights[id] = weight;
    weightSum += weight;
    scoreSum += dimension.score * weight;
    dimension.weight = weight;
  }
  const capabilityScore = weightSum > 0 ? round(scoreSum / weightSum, 1) : null;
  // Q exists only when the runner executed the task and checked its result.
  const cases = outcome?.cases ?? null;
  const taskScore = cases && Number.isFinite(taskDimension?.outcomeScore) ? taskDimension.outcomeScore : null;
  const figures = sessionFigures(run);
  const plugins = pluginUsage(run, ctx.config.taxonomy);
  const harness = harnessScore(run, plugins, figures);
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
    schemaVersion: 2,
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
      costQuote: run.totals.costQuote ?? null,
      pricingStatus: run.totals.pricingStatus ?? 'unavailable',
      priceSource: run.totals.priceSource ?? null,
      priceCurrency: run.totals.priceCurrency ?? null,
      peakContextTokens: run.totals.peakContextTokens,
      contextWindow: run.totals.contextWindow,
      durationMs: run.durationMs,
      errorCount: run.log.errors,
      toolErrors: run.calls.filter((call) => call.result?.isError === true).length,
      turnErrors: run.log.turnErrors ?? 0,
      duplicateResults: run.log.duplicateResults ?? 0,
    },
    dimensions: normalizeDimensions(dimensions),
    composite: taskScore === null
      ? {
          kind: 'observed',
          score: null,
          grade: null,
          reason: outcome ? 'the task defines no outcome check' : 'no task was run: a session is described by its figures, not graded',
        }
      : {
          kind: 'task',
          score: taskScore,
          grade: null,
          success: cases.success,
          full: cases.full,
          atLeast80: taskScore >= 80,
          failedCore: cases.failedCore,
          failedGates: cases.failedGates,
        },
    figures,
    plugins,
    harnessScore: harness,
    capability: {
      score: capabilityScore,
      grade: gradeOf(capabilityScore),
      weights: normalized,
      note: 'What the harness log records; constant for one harness format, so it compares harnesses, not sessions.',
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
