/**
 * Generic JSONL adapter: the documented import format for any harness that can
 * export structured events. This is the recommended path for Codex, CodeBuddy,
 * Gemini CLI, or a custom runner.
 *
 * One JSON object per line; `kind` (or `type`) selects the record:
 *   {"kind":"session","harness":"codex","version":"0.x","model":"gpt-5","cwd":"..."}
 *   {"kind":"llm","time":1720000000000,"provider":"openai","model":"gpt-5",
 *    "usage":{"input":1200,"output":300,"cacheRead":800,"cacheWrite":0},"turn":1,"step":1}
 *   {"kind":"tool_call","id":"c1","name":"shell","args":{"cmd":"ls"},"time":...}
 *   {"kind":"tool_result","id":"c1","ok":true,"bytes":1200,"time":...}
 *   {"kind":"skill","name":"pdf","time":...}
 *   {"kind":"plugin","name":"my-plugin","time":...}
 *   {"kind":"approval","time":...} / {"kind":"compaction"} / {"kind":"error","message":"..."}
 * Times are epoch milliseconds; strings are accepted when parseable.
 */
import { emptyRun, emptyUsage, finalizeRun, usageFrom } from '../run.js';
import { bytesOf, isObject, textOfBlocks } from '../util.js';

export const id = 'generic';

const KINDS = new Set([
  'session',
  'llm',
  'step',
  'assistant',
  'tool_call',
  'tool_result',
  'skill',
  'plugin',
  'approval',
  'compaction',
  'error',
  'log',
  'user',
  'prompt',
]);

export function detect(records) {
  return records.some((record) => KINDS.has(record.kind ?? record.type));
}

function timeOf(record) {
  if (Number.isFinite(record.time)) return record.time;
  if (Number.isFinite(record.timestamp)) return record.timestamp;
  if (typeof record.time === 'string' || typeof record.timestamp === 'string') {
    const parsed = Date.parse(record.time ?? record.timestamp);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function normalize(context) {
  const { records, file, badLines } = context;
  const run = emptyRun('custom');
  run.meta.source = { kind: 'file', adapter: id, file: file.file, sha256: file.sha256, bytes: file.bytes, frames: file.frames };
  run.log.badLines = badLines ?? 0;

  const calls = new Map();
  const turns = new Map();
  const steps = [];
  let turnCounter = 0;
  let startedAt = null;

  for (const record of records) {
    const kind = String(record.kind ?? record.type ?? 'unknown');
    run.log.types[kind] = (run.log.types[kind] ?? 0) + 1;
    const at = timeOf(record);
    if (at && (!startedAt || at < startedAt)) startedAt = at;

    if (kind === 'session') {
      if (typeof record.harness === 'string') run.harness.name = record.harness;
      if (typeof record.version === 'string') run.harness.version = record.version;
      if (typeof record.model === 'string') run.harness.model = record.model;
      if (typeof record.provider === 'string') run.harness.provider = record.provider;
      if (typeof record.cwd === 'string') run.harness.cwd = record.cwd;
      if (typeof record.preset === 'string') run.harness.preset = record.preset;
      continue;
    }

    if (kind === 'llm' || kind === 'assistant' || kind === 'step') {
      turnCounter = Number(record.turn) || turnCounter || 1;
      const step = {
        turn: turnCounter,
        step: steps.length + 1,
        at,
        provider: typeof record.provider === 'string' ? record.provider : null,
        model: typeof record.model === 'string' ? record.model : null,
        usage: usageFrom(record.usage ?? record),
        durationMs: Number.isFinite(record.durationMs) ? record.durationMs : null,
        callIds: [],
      };
      steps.push(step);
      if (!turns.has(step.turn)) turns.set(step.turn, { turn: step.turn, at, endAt: null, reason: null, steps: 0 });
      turns.get(step.turn).steps += 1;
      continue;
    }

    if (kind === 'tool_call') {
      const callId = typeof record.id === 'string' ? record.id : `call-${calls.size}`;
      calls.set(callId, {
        id: callId,
        name: typeof record.name === 'string' ? record.name : 'unknown',
        at,
        endedAt: null,
        durationMs: null,
        args: record.args ?? record.arguments ?? null,
        argsBytes: bytesOf(record.args ?? record.arguments),
        turn: Number(record.turn) || turnCounter || 1,
        step: steps.length,
        category: 'other',
        owner: 'unattributed',
        result: { ok: null, bytes: 0, textBytes: 0, isError: null },
        error: null,
      });
      continue;
    }

    if (kind === 'tool_result') {
      const callId = typeof record.id === 'string' ? record.id : null;
      const call = callId ? calls.get(callId) : null;
      if (!call) continue;
      const isError = record.ok === false || record.isError === true || Boolean(record.error);
      call.endedAt = at;
      if (Number.isFinite(call.at) && Number.isFinite(at)) call.durationMs = Math.max(0, at - call.at);
      call.result = {
        ok: !isError,
        bytes: Number.isFinite(record.bytes) ? record.bytes : bytesOf(record.content),
        textBytes: Buffer.byteLength(textOfBlocks(record.content), 'utf8'),
        isError,
      };
      if (isError) {
        call.error = typeof record.error === 'string' ? record.error : 'tool-error';
        run.log.errors += 1;
      }
      if (record.diff !== undefined) run.log.diffs += 1;
      continue;
    }

    if (kind === 'skill' && typeof record.name === 'string') {
      run.skills.push({ name: record.name, at, callId: record.callId ?? null });
      continue;
    }
    if (kind === 'plugin' && typeof record.name === 'string') {
      run.plugins.push({ name: record.name, kind: typeof record.type === 'string' ? record.type : 'plugin', at });
      continue;
    }
    if (kind === 'approval') {
      run.log.approvals += 1;
      continue;
    }
    if (kind === 'compaction') {
      run.log.compactions += 1;
      continue;
    }
    if (kind === 'error') {
      run.log.errors += 1;
      continue;
    }
    if (kind === 'user' || kind === 'prompt') {
      run.log.prompts += 1;
      continue;
    }
  }

  run.steps = steps;
  run.calls = [...calls.values()];
  run.turns = [...turns.values()];
  run.log.events = records.length;
  run.log.timestamps = startedAt !== null;
  run.log.hasSeq = records.length > 0 && records.every((record) => Number.isFinite(record.seq));
  run.log.seqContiguous = run.log.hasSeq && records.every((record, index) => record.seq === index);
  run.ui.inferred = {
    usagePanel: steps.some((step) => step.usage.total > 0),
    toolCards: run.calls.length > 0,
    diffView: run.log.diffs > 0,
    timeline: run.log.seqContiguous,
    contextMeter: false,
    compactionView: run.log.compactions > 0,
  };
  run.meta.notes.push('Imported through the generic JSONL adapter; verify the field mapping against the exporter');
  return finalizeRun(run);
}
