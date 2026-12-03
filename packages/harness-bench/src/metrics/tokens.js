/**
 * Capability dimension: does the harness record token usage completely?
 * Efficiency (cache hit, tokens per step, context peak) is not graded here:
 * it is reported as raw session figures (see metrics/session.js).
 */
import { band, check, graded, scoreChecks } from './checks.js';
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

  const capture = run.capture;
  const checks = [];
  // Graded: full credit only when every step (failed requests included) carries usage.
  const coverage = steps.length === 0 ? null : ratio(stepsWithUsage, steps.length);
  const usageCheck = graded('usage.recorded', 'Every model step records token usage', coverage === null ? null : band(coverage, 1, 0.5), {
    mandatory: true,
    weight: 2,
    detail: steps.length === 0 ? 'no model steps recorded' : `${stepsWithUsage}/${steps.length} steps carry usage`,
  });
  // A step with no usage at all is a mandatory failure, not partial credit.
  if (steps.length > 0 && stepsWithUsage === 0) usageCheck.status = 'fail';
  checks.push(usageCheck);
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
  // The checks below need field-level evidence (run.capture); without it they are n/a.
  checks.push(
    check(
      'usage.consistent',
      'Reported totals equal the sum of their parts',
      !capture || capture.totalReported === 0 ? 'na' : capture.totalConsistent === capture.totalReported ? 'pass' : 'fail',
      { detail: !capture ? 'adapter cannot inspect usage fields' : capture.totalReported === 0 ? 'no total reported' : `${capture.totalConsistent}/${capture.totalReported} totals add up` },
    ),
  );
  checks.push(
    check(
      'usage.reasoning',
      'Reasoning tokens are reported separately from output',
      !capture ? 'na' : capture.reasoningReported > 0 ? 'pass' : capture.reasoningBlocks === 0 ? 'na' : 'fail',
      {
        detail: !capture
          ? 'adapter cannot inspect usage fields'
          : capture.reasoningReported > 0
            ? `${capture.reasoningReported} steps split reasoning tokens`
            : capture.reasoningBlocks === 0
              ? 'the model produced no reasoning'
              : `${capture.reasoningBlocks} steps reasoned, but reasoning tokens are folded into output`,
      },
    ),
  );
  checks.push(
    check('cost.reported', 'The harness logs the cost it was billed', !capture ? 'na' : capture.costReported > 0 ? 'pass' : 'fail', {
      detail: !capture
        ? 'adapter cannot inspect usage fields'
        : capture.costReported > 0
          ? `${capture.costReported} records carry a cost`
          : run.totals.costUsd === null
            ? 'cost is unpriced for this exact provider/model; not treated as zero'
            : `no billed cost in the log; $${round(run.totals.costUsd, 4)} is an estimate from the dsh-cost-meter pricing core`,
    }),
  );
  checks.push(
    check(
      'usage.per-call',
      'Tokens are attributable to individual tool calls',
      !capture || calls.length === 0 ? 'na' : capture.callTokens > 0 ? 'pass' : 'fail',
      {
        detail: !capture
          ? 'adapter cannot inspect tool results'
          : calls.length === 0
            ? 'no tool calls'
            : capture.callTokens > 0
              ? `${capture.callTokens} tool results carry a token count`
              : 'tool results carry no token count; a call\'s cost can only be guessed',
      },
    ),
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
      costUsd: run.totals.costUsd === null ? null : round(run.totals.costUsd, 6),
      pricing: run.totals.pricingStatus ?? 'unavailable',
      priceSource: run.totals.priceSource ?? null,
      priceCurrency: run.totals.priceCurrency ?? null,
    },
    flags: steps.length > 0 && stepsWithUsage === 0 ? ['No token usage is recorded for any step'] : [],
  };
}
