/**
 * Aggregate per-trial DSH usage forwarded through Harbor's AgentContext.
 * Benchmark outcome metrics remain owned by the benchmark's evaluator.
 */
export function aggregateHarborUsage(trials, config) {
  const totals = {
    source: 'dsh-provider-usage',
    trials: (trials ?? []).length,
    trialsWithUsage: 0,
    sessions: 0,
    requests: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    costUsd: null,
    costBasis: null,
    models: [],
  };
  const byModel = new Map();
  let providerCostComplete = true;
  let sawProviderCost = false;
  let everyTrialHasDetailedUsage = true;
  let sawHarborFallback = false;

  for (const trial of trials ?? []) {
    const contexts = trialAgentContexts(trial);
    let trialHasUsage = false;
    let trialHasDetailedUsage = contexts.length > 0;
    for (const agentResult of contexts) {
      const report = agentResult?.metadata?.harness_bench_usage;
      const hasReport =
        report?.schemaVersion === 1 && report?.source === 'dsh-provider-usage' && Array.isArray(report.models);
      if (hasReport) {
        trialHasUsage = true;
        totals.sessions += 1;
        for (const row of report.models) {
          if (!row || typeof row !== 'object') {
            trialHasDetailedUsage = false;
            continue;
          }
          const provider = stringOrNull(row.provider) ?? 'unknown';
          const model = stringOrNull(row.model) ?? 'unknown';
          const key = `${provider}/${model}`;
          const usage = {
            inputTokens: nonNegative(row.inputTokens),
            cacheReadTokens: nonNegative(row.cacheReadTokens),
            cacheWriteTokens: nonNegative(row.cacheWriteTokens),
            outputTokens: nonNegative(row.outputTokens),
            requests: nonNegative(row.requests),
          };
          addUsage(totals, usage);
          const target = byModel.get(key) ?? { provider, model, ...emptyUsage(), reportedCostUsd: 0, reportedCostRequests: 0 };
          addUsage(target, usage);
          const reportedCost = finite(row.reportedCostUsd);
          const reportedRequests = nonNegative(row.reportedCostRequests);
          if (reportedCost !== null && reportedRequests > 0) {
            target.reportedCostUsd += reportedCost;
            target.reportedCostRequests += reportedRequests;
            sawProviderCost = true;
          }
          if (reportedRequests < usage.requests) providerCostComplete = false;
          byModel.set(key, target);
        }
        continue;
      }

      trialHasDetailedUsage = false;
      // Harbor's standard fields still provide useful token totals when the
      // sidecar is absent. They lack cache-write and a reliable model split,
      // so they are never used for a cost estimate.
      const input = finite(agentResult?.n_input_tokens);
      const cache = finite(agentResult?.n_cache_tokens);
      const output = finite(agentResult?.n_output_tokens);
      if (input === null && cache === null && output === null) continue;
      trialHasUsage = true;
      sawHarborFallback = true;
      const inputTotal = input ?? 0;
      const cacheRead = Math.min(cache ?? 0, inputTotal);
      const uncached = Math.max(0, inputTotal - cacheRead);
      addUsage(totals, { inputTokens: uncached, cacheReadTokens: cacheRead, cacheWriteTokens: 0, outputTokens: output ?? 0, requests: 0 });
      totals.sessions += 1;
      providerCostComplete = false;
    }
    if (trialHasUsage) totals.trialsWithUsage += 1;
    if (!trialHasDetailedUsage) everyTrialHasDetailedUsage = false;
  }

  totals.totalTokens = totals.inputTokens + totals.cacheReadTokens + totals.cacheWriteTokens + totals.outputTokens;
  if (totals.sessions === 0 && totals.totalTokens === 0) return null;
  if (sawHarborFallback) totals.source = byModel.size > 0 ? 'mixed-dsh-provider-and-harbor-context' : 'harbor-agent-context';

  const models = [...byModel.values()];
  const usageCoversEveryTrial = totals.trialsWithUsage === totals.trials;
  if (models.length > 0 && everyTrialHasDetailedUsage && usageCoversEveryTrial && sawProviderCost && providerCostComplete) {
    totals.costUsd = models.reduce((sum, row) => sum + row.reportedCostUsd, 0);
    totals.costBasis = 'provider-reported';
  } else {
    const estimates = models.map((row) => estimateModelCost(row, config));
    if (models.length > 0 && everyTrialHasDetailedUsage && usageCoversEveryTrial && estimates.every((value) => value !== null)) {
      totals.costUsd = estimates.reduce((sum, value) => sum + value, 0);
      totals.costBasis = 'configured-price-estimate';
    }
  }
  totals.models = models.map(({ reportedCostUsd, reportedCostRequests, ...row }) => ({
    ...row,
    totalTokens: row.inputTokens + row.cacheReadTokens + row.cacheWriteTokens + row.outputTokens,
    ...(reportedCostRequests > 0 ? { reportedCostUsd, reportedCostRequests } : {}),
  }));
  return totals;
}

function trialAgentContexts(trial) {
  const direct = trial?.agent_result ?? trial?.agentResult;
  if (direct) return [direct];
  const steps = Array.isArray(trial?.step_results) ? trial.step_results : [];
  return steps.map((step) => step?.agent_result ?? step?.agentResult).filter(Boolean);
}

function estimateModelCost(row, config) {
  const prices = config?.prices ?? {};
  const configuredModel = stringOrNull(config?.benchmark?.model);
  const configuredLeaf = configuredModel?.split('/').at(-1);
  const candidates = [`${row.provider}/${row.model}`, row.model];
  if (configuredModel && configuredLeaf === row.model) candidates.push(configuredModel);
  const price = candidates.map((key) => prices[key]).find((value) => value && typeof value === 'object');
  if (!price) return null;
  const values = ['input', 'cacheRead', 'cacheWrite', 'output'].map((key) => price[key]);
  if (values.some((value) => typeof value !== 'number' || !Number.isFinite(value) || value < 0)) return null;
  return (
    (row.inputTokens * price.input +
      row.cacheReadTokens * price.cacheRead +
      row.cacheWriteTokens * price.cacheWrite +
      row.outputTokens * price.output) /
    1_000_000
  );
}

function emptyUsage() {
  return { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, requests: 0 };
}

function addUsage(target, usage) {
  target.inputTokens += usage.inputTokens;
  target.cacheReadTokens += usage.cacheReadTokens;
  target.cacheWriteTokens += usage.cacheWriteTokens;
  target.outputTokens += usage.outputTokens;
  target.requests += usage.requests;
}

function nonNegative(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function stringOrNull(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
