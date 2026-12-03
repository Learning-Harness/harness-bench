/**
 * Raw session figures, reported next to (never folded into) a score.
 *
 * Harness-Bench (arXiv:2605.27922) reports trajectory length, tokens,
 * requests and cost per task as raw columns beside the outcome score instead
 * of grading them against thresholds; this module does the same for one run.
 * Unlike Harness-Bench it splits fresh tokens from cache reads, because a
 * long DSH session is mostly cache reads and counting them as spend inflates
 * its cost tenfold.
 */
import { num, round } from '../util.js';

export function sessionFigures(run) {
  const usage = run.totals.usage;
  const ended = run.turns.filter((turn) => turn.reason === 'completed' || turn.reason === 'error');
  const completedTurns = ended.filter((turn) => turn.reason === 'completed').length;

  const calls = [...run.calls].sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  const settled = calls.filter((call) => call.result.ok !== null);
  const toolErrors = settled.filter((call) => call.result.isError === true).length;
  let streak = 0;
  let maxErrorStreak = 0;
  for (const call of settled) {
    streak = call.result.isError === true ? streak + 1 : 0;
    maxErrorStreak = Math.max(maxErrorStreak, streak);
  }

  const stepsWithUsage = run.steps.filter(
    (step) => num(step.usage?.input) + num(step.usage?.output) + num(step.usage?.cacheRead) + num(step.usage?.cacheWrite) > 0,
  ).length;
  const freshTokens = usage.input + usage.cacheWrite + usage.output;
  const promptTokens = usage.input + usage.cacheRead + usage.cacheWrite;
  const window = run.totals.contextWindow;

  return {
    // Outcome of the turns themselves (a failed turn = reason.kind "error").
    turnsEnded: ended.length,
    turnsCompleted: completedTurns,
    turnsFailed: ended.length - completedTurns,
    turnCompletionRate: ended.length > 0 ? round(completedTurns / ended.length, 4) : null,
    // Reliability.
    toolCalls: calls.length,
    toolErrors,
    toolErrorRate: settled.length > 0 ? round(toolErrors / settled.length, 4) : null,
    maxErrorStreak,
    retries: run.log.retries,
    duplicateResults: run.log.duplicateResults ?? 0,
    // Effort and cost (Harness-Bench columns: trajectory, tokens, requests, cost).
    steps: run.steps.length,
    requests: stepsWithUsage,
    freshTokens,
    cacheReadTokens: usage.cacheRead,
    totalTokens: usage.total,
    freshTokensPerStep: stepsWithUsage > 0 ? Math.round(freshTokens / stepsWithUsage) : null,
    cacheHitRate: promptTokens > 0 ? round(usage.cacheRead / promptTokens, 4) : null,
    peakContextTokens: run.totals.peakContextTokens,
    contextPressure: Number.isFinite(window) && window > 0 ? round(run.totals.peakContextTokens / window, 4) : null,
    costUsd: run.totals.costUsd === null ? null : round(run.totals.costUsd, 6),
    pricingStatus: run.totals.pricingStatus ?? 'unavailable',
    priceSource: run.totals.priceSource ?? null,
    priceCurrency: run.totals.priceCurrency ?? null,
    priceModel: run.harness?.model ?? null,
    durationMs: run.durationMs,
  };
}
