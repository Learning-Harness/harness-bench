/**
 * Adapter for a DSH session log (`session.v<N>.jsonl[.zstd]`).
 *
 * The durable session log is DSH's source of truth: one JSON header record
 * (`type: "session"`) followed by typed `SessionEvent` records. This adapter
 * reads only documented event shapes and never appends to a session.
 */
import { emptyRun, emptyUsage, finalizeRun, usageFrom } from '../run.js';
import { bytesOf, isObject } from '../util.js';

export const id = 'dsh';

export function detect(records) {
  for (const record of records) {
    if (record.type === 'session' && typeof record.version === 'number') return true;
    if (typeof record.seq === 'number' && record.type === 'turn/start') return true;
  }
  return false;
}

export function normalize(context) {
  const { records, file, badLines } = context;
  const header = records.find((record) => record.type === 'session') ?? null;
  const events = records.filter((record) => record.type !== 'session');
  const run = emptyRun('dsh');
  run.meta.source = { kind: 'file', adapter: id, file: file.file, sha256: file.sha256, bytes: file.bytes, frames: file.frames };
  run.meta.header = header
    ? {
        id: header.id ?? null,
        createdAt: header.createdAt ?? null,
        cwd: header.cwd ?? null,
        agentPreset: header.agentPreset ?? null,
        delegationDepth: header.delegationDepth ?? null,
      }
    : null;
  run.harness.cwd = header?.cwd ?? null;
  run.harness.preset = header?.agentPreset ?? null;
  run.harness.version = header?.version ? `session-format-v${header.version}` : null;
  // The DSH build version, if a future log carries one; the format version is not it.
  run.harness.release = firstString(header?.harnessVersion, header?.dshVersion, header?.appVersion);
  run.log.formatVersion = header?.version ?? null;
  run.log.badLines = badLines ?? 0;

  const steps = new Map();
  const calls = new Map();
  const turns = new Map();
  const stepStart = new Map();
  let contextWindow = null;
  let provider = null;
  let model = null;
  const modelCounts = new Map();

  const seqs = [];
  let timestamps = true;
  const offered = new Set();
  const capture = {
    usageReports: 0,
    totalReported: 0,
    totalConsistent: 0,
    reasoningReported: 0,
    reasoningBlocks: 0,
    costReported: 0,
    streamTimed: 0,
    requestConfig: 0,
    toolsManifest: 0,
    systemPrompt: 0,
    callTokens: 0,
    // tool/call records that name the plugin / MCP server owning the tool.
    callOwners: 0,
    turnErrors: 0,
    turnErrorsAnnotated: 0,
  };

  for (const event of events) {
    if (typeof event.seq === 'number') seqs.push(event.seq);
    if (!Number.isFinite(event.time)) timestamps = false;
    const type = typeof event.type === 'string' ? event.type : 'unknown';
    run.log.types[type] = (run.log.types[type] ?? 0) + 1;
    const data = isObject(event.data) ? event.data : {};
    const at = Number.isFinite(event.time) ? event.time : null;

    switch (type) {
      case 'turn/start': {
        const turn = Number(data.turn) || 0;
        if (!turns.has(turn)) turns.set(turn, { turn, at, endAt: null, reason: null, steps: 0 });
        break;
      }
      case 'turn/end': {
        const turn = Number(data.turn) || 0;
        const entry = turns.get(turn) ?? { turn, at: null, endAt: null, reason: null, steps: 0 };
        entry.endAt = at;
        entry.reason = data.reason?.kind ?? null;
        if (data.reason?.kind === 'error') {
          run.log.errors += 1;
          run.log.turnErrors = (run.log.turnErrors ?? 0) + 1;
          capture.turnErrors += 1;
          if (data.reason.error?.code || data.reason.error?.message) capture.turnErrorsAnnotated += 1;
          entry.errorCode = typeof data.reason.error?.code === 'string' ? data.reason.error.code : null;
          entry.errorMessage = typeof data.reason.error?.message === 'string' ? data.reason.error.message.slice(0, 200) : null;
        }
        turns.set(turn, entry);
        break;
      }
      case 'step/start': {
        const turn = Number(data.turn) || 0;
        const step = Number(data.step) || 0;
        stepStart.set(`${turn}:${step}`, at);
        const entry = turns.get(turn);
        if (entry) entry.steps += 1;
        break;
      }
      case 'step/end': {
        const turn = Number(data.turn) || 0;
        const step = Number(data.step) || 0;
        const key = `${turn}:${step}`;
        const entry = steps.get(key) ?? { turn, step, at: null, provider: null, model: null, usage: emptyUsage(), durationMs: null, callIds: [] };
        const start = stepStart.get(key);
        if (Number.isFinite(start) && Number.isFinite(at)) entry.durationMs = Math.max(0, at - start);
        steps.set(key, entry);
        break;
      }
      case 'assistant/message': {
        const turn = Number(data.turn) || 0;
        const step = Number(data.step) || 0;
        const key = `${turn}:${step}`;
        const entry = steps.get(key) ?? { turn, step, at: null, provider: null, model: null, usage: emptyUsage(), durationMs: null, callIds: [] };
        entry.at = entry.at ?? at;
        const usage = usageFrom(data.usage);
        noteUsage(capture, data.usage, data);
        noteStream(capture, data.stream);
        if (Number.isFinite(data.usage?.totalTokens) || Number.isFinite(data.usage?.inputTokens)) {
          entry.usage = {
            input: (entry.usage.input ?? 0) + usage.input,
            output: (entry.usage.output ?? 0) + usage.output,
            cacheRead: (entry.usage.cacheRead ?? 0) + usage.cacheRead,
            cacheWrite: (entry.usage.cacheWrite ?? 0) + usage.cacheWrite,
            reasoning: (entry.usage.reasoning ?? 0) + usage.reasoning,
            total: (entry.usage.total ?? 0) + usage.total,
          };
        }
        const source = data.message?.source;
        if (isObject(source) && source.kind === 'model') {
          entry.provider = source.provider ?? entry.provider;
          entry.model = source.model ?? entry.model;
          if (entry.provider) provider = entry.provider;
          if (entry.model) {
            model = entry.model;
            modelCounts.set(entry.model, (modelCounts.get(entry.model) ?? 0) + 1);
          }
        }
        steps.set(key, entry);
        break;
      }
      case 'assistant/attempt':
        run.log.attempts += 1;
        break;
      case 'llm/retry':
      case 'model/retry':
        run.log.retries += 1;
        break;
      case 'request/context': {
        if (Number.isFinite(data.contextWindow)) contextWindow = data.contextWindow;
        if (typeof data.provider === 'string') provider = data.provider;
        if (typeof data.model === 'string') model = data.model;
        break;
      }
      case 'tool/call': {
        const callId = typeof data.callId === 'string' ? data.callId : `call-${calls.size}`;
        let args = null;
        if (typeof data.arguments === 'string') {
          try {
            args = JSON.parse(data.arguments);
          } catch {
            args = data.arguments;
          }
        }
        // The owner as the log states it (none in DSH v4); the taxonomy only guesses from the name.
        const loggedOwner = ownerOf(data);
        if (loggedOwner) capture.callOwners += 1;
        calls.set(callId, {
          id: callId,
          loggedOwner,
          name: typeof data.name === 'string' ? data.name : 'unknown',
          at,
          endedAt: null,
          durationMs: null,
          args,
          argsBytes: typeof data.arguments === 'string' ? Buffer.byteLength(data.arguments, 'utf8') : bytesOf(args),
          turn: Number(data.turn) || 0,
          step: Number(data.step) || 0,
          category: 'other',
          owner: 'unattributed',
          result: { ok: null, bytes: 0, textBytes: 0, isError: null },
          error: null,
        });
        const key = `${Number(data.turn) || 0}:${Number(data.step) || 0}`;
        const entry = steps.get(key);
        if (entry) entry.callIds.push(callId);
        break;
      }
      case 'tool/result': {
        const message = isObject(data.message) ? data.message : {};
        // Current DSH logs carry the id at message.source.callId; older fixtures used message.toolCallId.
        const callId = typeof message.source?.callId === 'string' ? message.source.callId : typeof message.toolCallId === 'string' ? message.toolCallId : null;
        const call = callId ? calls.get(callId) : null;
        if (!call) break;
        // DSH can re-append a settled result later (e.g. around compaction).
        // The first one is the real completion: later copies would stretch the
        // call's duration to the replay time and count its error twice.
        if (call.result.ok !== null) {
          run.log.duplicateResults = (run.log.duplicateResults ?? 0) + 1;
          break;
        }
        const text = Array.isArray(message.content) ? message.content.map((block) => (block?.type === 'text' ? block.text : '')).join('') : '';
        const isError = message.isError === true || Boolean(data.error);
        call.endedAt = at;
        if (Number.isFinite(call.at) && Number.isFinite(at)) call.durationMs = Math.max(0, at - call.at);
        call.result = {
          ok: !isError,
          bytes: bytesOf(message),
          textBytes: Buffer.byteLength(text, 'utf8'),
          isError,
        };
        if (isError) {
          call.error = data.error?.name ?? data.error?.code ?? 'tool-error';
          run.log.errors += 1;
        }
        if (isObject(data.meta) && hasDiffPayload(data.meta)) run.log.diffs += 1;
        break;
      }
      case 'request/header': {
        const head = isObject(data.header) ? data.header : {};
        if (isObject(head.config)) capture.requestConfig += 1;
        if (Array.isArray(head.tools) && head.tools.length > 0) capture.toolsManifest += 1;
        // Tools offered to the model: tells an installed-but-unused plugin from an absent one.
        for (const tool of Array.isArray(head.tools) ? head.tools : []) {
          const name = typeof tool?.name === 'string' ? tool.name : typeof tool?.function?.name === 'string' ? tool.function.name : null;
          if (name) offered.add(name);
        }
        break;
      }
      case 'system/message':
        capture.systemPrompt += 1;
        break;
      case 'user/message': {
        if (data.source?.kind === 'user') run.log.prompts += 1;
        break;
      }
      case 'workspace/changes':
        run.log.diffs += 1;
        break;
      default:
        break;
    }
    if (type.startsWith('compaction/')) run.log.compactions += 1;
    // approval/policy is configuration, not an approval asked or decided.
    if (type.startsWith('approval/') && type !== 'approval/policy') run.log.approvals += 1;
    if (type === 'tool/result' && (isObject(data.usage) || Number.isFinite(data.meta?.tokens) || Number.isFinite(data.tokens))) capture.callTokens += 1;
  }

  run.capture = capture;
  run.toolsOffered = [...offered];
  run.steps = [...steps.values()];
  run.calls = [...calls.values()];
  run.turns = [...turns.values()];
  run.log.events = events.length;
  run.log.timestamps = timestamps && events.length > 0;
  run.log.hasSeq = seqs.length === events.length && events.length > 0;
  const sorted = [...seqs].sort((a, b) => a - b);
  run.log.seqContiguous = run.log.hasSeq && sorted.every((value, index) => value === index);
  run.totals.contextWindow = contextWindow;
  run.harness.provider = provider;
  run.harness.model = model ?? mostCommon(modelCounts);

  const inferred = {
    usagePanel: run.steps.some((step) => step.usage.total > 0),
    toolCards: run.calls.length > 0,
    diffView: run.log.diffs > 0,
    timeline: run.log.seqContiguous && run.log.timestamps,
    contextMeter: Number.isFinite(contextWindow),
    compactionView: run.log.compactions > 0,
  };
  run.ui.inferred = inferred;
  run.meta.notes.push(
    `DSH log: ${events.length} events, ${run.calls.length} tool calls, ${run.steps.length} steps, ${run.log.badLines} unparsable lines`,
  );
  return finalizeRun(run);
}

const REASONING_KEYS = ['reasoning', 'reasoningTokens', 'reasoning_tokens', 'thinkingTokens'];
const COST_KEYS = ['cost', 'costUsd', 'cost_usd', 'billedCost'];

/** Which usage fields the harness actually reported (a missing key is not a zero). */
function noteUsage(capture, usage, data) {
  if (isObject(data) && COST_KEYS.some((key) => Number.isFinite(data[key]))) capture.costReported += 1;
  if (!isObject(usage)) return;
  capture.usageReports += 1;
  if (REASONING_KEYS.some((key) => Number.isFinite(usage[key]))) capture.reasoningReported += 1;
  if (COST_KEYS.some((key) => Number.isFinite(usage[key]))) capture.costReported += 1;
  if (Number.isFinite(usage.totalTokens)) {
    capture.totalReported += 1;
    const parts = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens'].reduce((sum, key) => sum + (Number.isFinite(usage[key]) ? usage[key] : 0), 0);
    if (parts === usage.totalTokens) capture.totalConsistent += 1;
  }
}

/** A stream with timestamped chunks lets time-to-first-token and decode speed be measured. */
function noteStream(capture, stream) {
  if (!Array.isArray(stream) || stream.length === 0) return;
  if (stream.some((item) => isObject(item) && (Number.isFinite(item.time) || Number.isFinite(item.time0)))) capture.streamTimed += 1;
  if (stream.some((item) => isObject(item) && item.chunk?.blockType === 'reasoning')) capture.reasoningBlocks += 1;
}

function mostCommon(counts) {
  let best = null;
  let bestCount = -1;
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

/**
 * A tool-private `meta` payload carries a diff only when it names one of the
 * diff keys; DSH also stores unrelated payloads here (e.g. web-search sources).
 */
function hasDiffPayload(meta) {
  for (const key of ['diff', 'diffs', 'patch', 'hunks', 'changes']) {
    if (Object.prototype.hasOwnProperty.call(meta, key)) return true;
  }
  return typeof meta.type === 'string' && meta.type.toLowerCase().includes('diff');
}

/** Owner of a tool as recorded on the call record itself, if any. */
function ownerOf(data) {
  return firstString(data?.plugin, data?.pluginId, data?.owner, data?.source?.plugin, data?.source?.owner, data?.toolSource);
}

function firstString(...values) {
  for (const value of values) if (typeof value === 'string' && value.trim()) return value.trim();
  return null;
}
