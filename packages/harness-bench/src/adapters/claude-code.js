/**
 * Experimental adapter for a Claude Code transcript (`~/.claude/projects/**\/*.jsonl`).
 *
 * Claude Code transcript lines use `type: user | assistant | system | summary`
 * with a `message` envelope. Only fields documented by the public transcript
 * format are read; the mapping is exercised by `test/run.mjs` against a
 * fixture, not against a live install.
 */
import { emptyRun, emptyUsage, finalizeRun, usageFrom } from '../run.js';
import { bytesOf, isObject, textOfBlocks } from '../util.js';

export const id = 'claude-code';

export function detect(records) {
  let hits = 0;
  for (const record of records) {
    if (record.type === 'assistant' && isObject(record.message) && record.sessionId) hits += 1;
    if (record.type === 'user' && isObject(record.message) && record.sessionId) hits += 1;
    if (hits >= 2) return true;
  }
  return false;
}

function ms(value) {
  if (Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function normalize(context) {
  const { records, file, badLines } = context;
  const run = emptyRun('claude-code');
  run.meta.source = { kind: 'file', adapter: id, file: file.file, sha256: file.sha256, bytes: file.bytes, frames: file.frames };
  run.log.badLines = badLines ?? 0;

  const calls = new Map();
  const steps = [];
  const turns = new Map();
  let turn = 0;
  let startedAt = null;
  let cwd = null;
  let version = null;
  let model = null;
  let provider = 'anthropic';

  for (const record of records) {
    const type = typeof record.type === 'string' ? record.type : 'unknown';
    run.log.types[type] = (run.log.types[type] ?? 0) + 1;
    if (typeof record.version === 'string' && !version) version = record.version;
    if (typeof record.cwd === 'string' && !cwd) cwd = record.cwd;
    const at = ms(record.timestamp) ?? ms(record.message?.timestamp);
    if (at && (!startedAt || at < startedAt)) startedAt = at;

    if (type === 'user' && isObject(record.message)) {
      const content = record.message.content;
      const blocks = Array.isArray(content) ? content : [];
      const hasToolResult = blocks.some((block) => block?.type === 'tool_result');
      if (!hasToolResult) {
        turn += 1;
        if (!turns.has(turn)) turns.set(turn, { turn, at, endAt: null, reason: 'completed', steps: 0 });
      }
      for (const block of blocks) {
        if (block?.type !== 'tool_result') continue;
        const call = calls.get(block.tool_use_id);
        if (!call) continue;
        const isError = block.is_error === true;
        call.endedAt = at;
        if (Number.isFinite(call.at) && Number.isFinite(at)) call.durationMs = Math.max(0, at - call.at);
        call.result = {
          ok: !isError,
          bytes: bytesOf(block.content),
          textBytes: Buffer.byteLength(textOfBlocks([block]), 'utf8'),
          isError,
        };
        if (isError) {
          call.error = 'tool-error';
          run.log.errors += 1;
        }
        if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(call.name)) run.log.diffs += 1;
      }
      continue;
    }

    if (type === 'assistant' && isObject(record.message)) {
      const message = record.message;
      if (typeof message.model === 'string') model = message.model;
      const usage = usageFrom(message.usage ?? record.usage);
      const step = {
        turn: turn || 1,
        step: steps.length + 1,
        at,
        provider,
        model: typeof message.model === 'string' ? message.model : null,
        usage,
        durationMs: null,
        callIds: [],
      };
      const entry = turns.get(step.turn);
      if (entry) entry.steps += 1;
      for (const block of Array.isArray(message.content) ? message.content : []) {
        if (block?.type !== 'tool_use') continue;
        const callId = typeof block.id === 'string' ? block.id : `call-${calls.size}`;
        calls.set(callId, {
          id: callId,
          name: typeof block.name === 'string' ? block.name : 'unknown',
          at,
          endedAt: null,
          durationMs: null,
          args: block.input ?? null,
          argsBytes: bytesOf(block.input),
          turn: step.turn,
          step: step.step,
          category: 'other',
          owner: 'unattributed',
          result: { ok: null, bytes: 0, textBytes: 0, isError: null },
          error: null,
        });
        step.callIds.push(callId);
      }
      steps.push(step);
      continue;
    }

    if (type === 'system' && record.subtype === 'compact_boundary') run.log.compactions += 1;
    if (record.isCompactSummary === true) run.log.compactions += 1;
  }

  for (const entry of turns.values()) {
    const own = steps.filter((step) => step.turn === entry.turn && Number.isFinite(step.at));
    if (own.length > 0) entry.endAt = Math.max(...own.map((step) => step.at));
  }

  run.steps = steps;
  run.calls = [...calls.values()];
  run.turns = [...turns.values()];
  run.log.events = records.length;
  run.log.timestamps = startedAt !== null;
  run.log.hasSeq = false;
  run.log.seqContiguous = false;
  run.log.prompts = turn;
  run.harness.version = version;
  run.harness.cwd = cwd;
  run.harness.model = model;
  run.harness.provider = model ? provider : null;
  run.ui.inferred = {
    usagePanel: false,
    toolCards: run.calls.length > 0,
    diffView: run.log.diffs > 0,
    timeline: false,
    contextMeter: false,
    compactionView: run.log.compactions > 0,
  };
  run.meta.notes.push(
    'Claude Code transcripts carry no sequence numbers, so ordering checks are scored as not applicable',
  );
  return finalizeRun(run);
}
