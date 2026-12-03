/**
 * The canonical run model every adapter produces and every metric reads.
 *
 * One `ProbeRun` is the answer to "what did this harness actually record and
 * show for one task run". Adapters never compute scores; metrics never read a
 * raw harness log. Add a harness by writing an adapter, not a metric.
 */

export function emptyUsage() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, total: 0 };
}

export function emptyRun(harnessName = 'unknown') {
  return {
    harness: {
      name: harnessName,
      version: null,
      model: null,
      provider: null,
      preset: null,
      cwd: null,
    },
    startedAt: null,
    endedAt: null,
    durationMs: 0,
    steps: [],
    turns: [],
    calls: [],
    skills: [],
    plugins: [],
    log: {
      events: 0,
      types: {},
      seqContiguous: false,
      hasSeq: false,
      timestamps: false,
      formatVersion: null,
      prompts: 0,
      attempts: 0,
      retries: 0,
      approvals: 0,
      compactions: 0,
      diffs: 0,
      errors: 0,
      badLines: 0,
    },
    ui: { declared: {}, inferred: {} },
    /**
     * Field-level evidence of what the log carries, filled by adapters that
     * can tell "not recorded" from "zero". null = the adapter cannot say, and
     * the checks that need it are n/a rather than failed.
     */
    capture: null,
    /** Tool names the harness offered the model (from request headers); [] = unknown. */
    toolsOffered: [],
    meta: { source: null, header: null, task: null, notes: [] },
    totals: {
      usage: emptyUsage(),
      contextWindow: null,
      peakContextTokens: 0,
      costUsd: null,
      costQuote: null,
      priceSource: null,
      priceCurrency: null,
      pricingStatus: 'unavailable',
    },
  };
}

export function addUsage(target, usage) {
  if (!usage || typeof usage !== 'object') return target;
  for (const key of ['input', 'output', 'cacheRead', 'cacheWrite', 'reasoning', 'total']) {
    const value = usage[key];
    if (Number.isFinite(value)) target[key] += value;
  }
  return target;
}

/** Sum step usage into run.totals and record the peak context footprint. */
export function finalizeRun(run) {
  const usage = emptyUsage();
  let peak = 0;
  for (const step of run.steps) {
    addUsage(usage, step.usage);
    const footprint = (step.usage?.input ?? 0) + (step.usage?.cacheRead ?? 0) + (step.usage?.cacheWrite ?? 0);
    if (footprint > peak) peak = footprint;
  }
  run.totals.usage = usage;
  run.totals.peakContextTokens = peak;
  const times = run.calls.map((call) => call.at).filter(Number.isFinite);
  const endTimes = run.calls.map((call) => call.endedAt).filter(Number.isFinite);
  const all = [...times, ...endTimes, ...run.steps.map((step) => step.at).filter(Number.isFinite)];
  if (all.length > 0) {
    run.startedAt = run.startedAt ?? Math.min(...all);
    run.endedAt = Math.max(...all, run.endedAt ?? 0);
    run.durationMs = Math.max(0, run.endedAt - run.startedAt);
  }
  run.calls.sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  run.steps.sort((a, b) => (a.turn - b.turn) || (a.step - b.step));
  run.turns.sort((a, b) => a.turn - b.turn);
  return run;
}

/** One canonical usage object from provider-specific field names. */
export function usageFrom(input) {
  if (!input || typeof input !== 'object') return emptyUsage();
  const pick = (...keys) => {
    for (const key of keys) {
      const value = input[key];
      if (Number.isFinite(value)) return value;
    }
    return 0;
  };
  const usage = {
    input: pick('input', 'inputTokens', 'input_tokens', 'prompt_tokens', 'promptTokens'),
    output: pick('output', 'outputTokens', 'output_tokens', 'completion_tokens', 'completionTokens'),
    cacheRead: pick('cacheRead', 'cacheReadTokens', 'cache_read_input_tokens', 'cache_read_tokens', 'cached_tokens'),
    cacheWrite: pick('cacheWrite', 'cacheWriteTokens', 'cache_creation_input_tokens', 'cache_write_tokens'),
    reasoning: pick('reasoning', 'reasoningTokens', 'reasoning_tokens'),
    total: 0,
  };
  usage.total = pick('total', 'totalTokens', 'total_tokens') || usage.input + usage.output + usage.cacheRead + usage.cacheWrite;
  return usage;
}
