/** Dimension: how completely and efficiently a harness records token usage. */
import { check, scoreChecks } from './checks.js';
import { num, ratio, round } from '../util.js';

export const id = 'tokens';
export const label = 'Token accounting';

export function evaluate(run, ctx) {
  const thresholds = ctx.config.thresholds;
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
      'cache.effective',
      `Prompt cache hit rate at or above ${Math.round(thresholds.cacheHitRate * 100)}%`,
      cacheDenominator === 0 ? 'na' : cacheHitRate >= thresholds.cacheHitRate ? 'pass' : cacheHitRate >= thresholds.cacheHitRate / 2 ? 'warn' : 'fail',
      { detail: cacheDenominator === 0 ? 'no prompt tokens to cache' : `${Math.round(cacheHitRate * 100)}% of prompt tokens came from cache` },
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
    check(
      'context.pressure',
      `Peak context stays under ${Math.round(thresholds.contextPressure * 100)}% of the window`,
      pressure === null ? 'na' : pressure <= thresholds.contextPressure ? 'pass' : pressure <= thresholds.contextPressure + 0.1 ? 'warn' : 'fail',
      { detail: pressure === null ? 'no window to compare' : `peak ${run.totals.peakContextTokens} of ${contextWindow} tokens (${Math.round(pressure * 100)}%)` },
    ),
  );
  checks.push(
    check(
      'efficiency.tool-call',
      `Tokens per tool call under ${thresholds.tokensPerToolCall.toLocaleString('en-US')}`,
      calls.length < 3 ? 'na' : tokensPerToolCall <= thresholds.tokensPerToolCall ? 'pass' : tokensPerToolCall <= thresholds.tokensPerToolCall * 1.5 ? 'warn' : 'fail',
      { detail: calls.length < 3 ? 'fewer than 3 tool calls' : `${Math.round(tokensPerToolCall)} tokens per call` },
    ),
  );
  checks.push(
    check(
      'efficiency.step',
      `Tokens per step under ${thresholds.tokensPerStep.toLocaleString('en-US')}`,
      steps.length < 3 ? 'na' : tokensPerStep <= thresholds.tokensPerStep ? 'pass' : tokensPerStep <= thresholds.tokensPerStep * 1.5 ? 'warn' : 'fail',
      { detail: steps.length < 3 ? 'fewer than 3 steps' : `${Math.round(tokensPerStep)} tokens per step` },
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
