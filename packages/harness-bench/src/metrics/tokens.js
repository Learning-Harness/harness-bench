/**
 * Capability dimension: does the harness record token usage completely?
 * Efficiency (cache hit, tokens per step, context peak) is not graded here:
 * it is reported as raw session figures (see metrics/session.js).
 */
import { check, scoreChecks } from './checks.js';
import { num, ratio, round } from '../util.js';

export const id = 'tokens';
export const label = 'Token accounting';

export function evaluate(run, ctx) {
  const usage = run.totals.usage;
  const steps = run.steps;
  const calls = run.calls;
  const stepsWithUsage = steps.filter(
    (step) => num(step.usage?.input) + num(step.usage?.output) + num(step.usage?.cacheRead) + num(step.usage?.cacheWrite) > 0,
  ).length;
  const stepsWithCache = steps.filter(
    (step) => num(step.usage?.cacheRead) + num(step.usage?.cacheWrite) > 0,
  ).length;
  const cacheDenominator = usage.input + usage.cacheRead + usage.cacheWrite;
  const cacheHitRate = cacheDenominator > 0 ? usage.cacheRead / cacheDenominator : 0;
  const tokensPerStep = steps.length > 0 ? usage.total / steps.length : 0;
  const tokensPerToolCall = calls.length > 0 ? usage.total / calls.length : 0;
  const contextWindow = run.totals.contextWindow;
  const pressure = contextWindow ? run.totals.peakContextTokens / contextWindow : null;

  const checks = [];
  checks.push(
    check('usage.recorded', 'Every model step records token usage', steps.length === 0 ? 'na' : ratio(stepsWithUsage, steps.length) >= 0.95 ? 'pass' : 'fail', {
      mandatory: true,
      weight: 2,
      detail: steps.length === 0 ? 'no model steps recorded' : `${stepsWithUsage}/${steps.length} steps carry usage`,
    }),
  );
  checks.push(
    check(
      'usage.breakdown',
      'Cache read and cache write tokens are separated from input',
      steps.length === 0 ? 'na' : stepsWithCache > 0 ? 'pass' : 'fail',
      { detail: stepsWithCache > 0 ? `${stepsWithCache} steps report cache tokens` : 'cached prompt tokens are not reported' },
    ),
  );
  checks.push(
    check(
      'context.measured',
      'The model context window is recorded',
      Number.isFinite(contextWindow) ? 'pass' : 'fail',
      { detail: Number.isFinite(contextWindow) ? `${contextWindow} tokens advertised` : 'no context-window record' },
    ),
  );
  checks.push(
    check('cost.estimated', 'An estimated cost is derivable', run.totals.costUsd > 0 ? 'pass' : 'fail', {
      detail: run.totals.costUsd > 0 ? `$${round(run.totals.costUsd, 4)} estimated` : 'price table produced no cost',
    }),
  );

  const scored = scoreChecks(checks);
  return {
    id,
    label,
    score: scored.score,
    checks,
    summary: scored,
    evidence: {
      usage,
      steps: steps.length,
      stepsWithUsage,
      stepsWithCache,
      cacheHitRate: round(cacheHitRate, 4),
      tokensPerStep: Math.round(tokensPerStep),
      tokensPerToolCall: Math.round(tokensPerToolCall),
      peakContextTokens: run.totals.peakContextTokens,
      contextWindow: Number.isFinite(contextWindow) ? contextWindow : null,
      contextPressure: pressure === null ? null : round(pressure, 4),
      costUsd: round(run.totals.costUsd, 6),
      prices: ctx.config.prices?.[run.harness.model] ? 'model' : 'wildcard',
    },
    flags: steps.length > 0 && stepsWithUsage === 0 ? ['No token usage is recorded for any step'] : [],
  };
}
