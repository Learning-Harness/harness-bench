/**
 * Capture provider-reported DSH usage for one headless benchmark session.
 * This is accounting glue only: it adds no tools and does not change the task
 * prompt, agent behavior, benchmark verifier, or benchmark scoring.
 */
import fs from 'node:fs';
import path from 'node:path';

export const name = '@local/harness-bench-dsh-usage-capture';
export const inject = [];

export function apply(ctx, config = {}) {
  const sessions = new Map();
  const file = typeof config.outputFile === 'string' ? config.outputFile : '/logs/agent/harness-bench-usage.json';

  ctx.on('session/created', (session) => {
    const id = sessionId(session);
    if (id) sessions.set(id, { id, models: new Map(), provider: null, model: null, startedAt: Date.now() });
  });
  ctx.on('session/event', (session, event) => {
    const id = sessionId(session);
    if (!id) return;
    const entry = sessions.get(id) ?? { id, models: new Map(), provider: null, model: null, startedAt: Date.now() };
    sessions.set(id, entry);
    fold(entry, event);
  });
  ctx.on('session/disposed', (session) => {
    const id = sessionId(session);
    const entry = id ? sessions.get(id) : null;
    if (!entry) return;
    try {
      const models = [...entry.models.values()];
      const report = {
        schemaVersion: 1,
        source: 'dsh-provider-usage',
        sessionId: entry.id,
        startedAt: new Date(entry.startedAt).toISOString(),
        finishedAt: new Date().toISOString(),
        models,
        totals: models.reduce((sum, item) => addUsage(sum, item), emptyUsage()),
      };
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temporaryFile = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(temporaryFile, `${JSON.stringify(report)}\n`, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(temporaryFile, file);
    } catch {
      // Telemetry must not turn an otherwise completed benchmark trial into a
      // failure. A missing file is surfaced as unavailable usage by Harbor.
    } finally {
      sessions.delete(id);
    }
  });
  ctx.effect(() => () => sessions.clear());
}

function sessionId(session) {
  return typeof session?.id === 'string' ? session.id : null;
}

function number(value, keys) {
  return optionalNumber(value, keys) ?? 0;
}

function optionalNumber(value, keys) {
  for (const key of keys) {
    const candidate = value?.[key];
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0) return candidate;
  }
  return null;
}

function fold(entry, event) {
  if (!event || typeof event !== 'object') return;
  const data = event.data && typeof event.data === 'object' ? event.data : {};
  if (event.type === 'request/context') {
    if (typeof data.provider === 'string') entry.provider = data.provider;
    if (typeof data.model === 'string') entry.model = data.model;
    return;
  }
  if (event.type !== 'assistant/message' || !data.usage || typeof data.usage !== 'object') return;

  const source = data.message?.source;
  const provider = source?.kind === 'model' && typeof source.provider === 'string' ? source.provider : entry.provider;
  const model = source?.kind === 'model' && typeof source.model === 'string' ? source.model : entry.model;
  const key = `${provider ?? 'unknown'}/${model ?? 'unknown'}`;
  const row = entry.models.get(key) ?? {
    provider: provider ?? null,
    model: model ?? null,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    requests: 0,
    reportedCostUsd: null,
    reportedCostRequests: 0,
  };
  row.inputTokens += number(data.usage, ['inputTokens', 'input_tokens', 'prompt_tokens', 'promptTokens', 'input']);
  row.cacheReadTokens += number(data.usage, ['cacheReadTokens', 'cache_read_input_tokens', 'cache_read_tokens', 'cached_tokens', 'cacheRead']);
  row.cacheWriteTokens += number(data.usage, ['cacheWriteTokens', 'cache_creation_input_tokens', 'cache_write_tokens', 'cacheWrite']);
  row.outputTokens += number(data.usage, ['outputTokens', 'output_tokens', 'completion_tokens', 'completionTokens', 'output']);
  row.requests += 1;
  const reportedCost = optionalNumber(data.usage, ['costUsd', 'cost_usd']);
  if (reportedCost !== null) {
    row.reportedCostUsd = (row.reportedCostUsd ?? 0) + reportedCost;
    row.reportedCostRequests += 1;
  }
  entry.models.set(key, row);
}

function emptyUsage() {
  return { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, requests: 0, reportedCostUsd: null };
}

function addUsage(total, row) {
  total.inputTokens += row.inputTokens ?? 0;
  total.cacheReadTokens += row.cacheReadTokens ?? 0;
  total.cacheWriteTokens += row.cacheWriteTokens ?? 0;
  total.outputTokens += row.outputTokens ?? 0;
  total.requests += row.requests ?? 0;
  if (row.reportedCostUsd !== null && row.reportedCostUsd !== undefined) {
    total.reportedCostUsd = (total.reportedCostUsd ?? 0) + row.reportedCostUsd;
  }
  return total;
}
