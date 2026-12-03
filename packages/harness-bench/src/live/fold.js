/**
 * The `harnessBench` projection unit: a pure, synchronous fold of committed
 * session events into live runtime figures and threshold alerts.
 *
 * Contract (dsh-session-projection):
 * - `apply` is synchronous and returns the same state reference for events
 *   it ignores, so unrelated events cost nothing downstream.
 * - State is plain JSON (checkpointed by session-projection-cache).
 * - State is split into `v` (the client view, returned by reference from
 *   `wire.view`) and `i` (internal bookkeeping). An internal-only change
 *   reuses the `v` reference, so the registry publishes nothing.
 * - `stateVersion` must be bumped whenever fields or fold semantics change.
 *
 * Event shapes follow the canonical DSH session log, the same ones
 * `adapters/dsh.js` reads; the tool-result call id lives at
 * `message.source.callId` (older logs: `message.toolCallId`).
 */
import { usageFrom } from '../run.js';
import { classify, skillNameFrom } from '../taxonomy.js';

export const LIVE_KEY = 'harnessBench';
export const LIVE_STATE_VERSION = 3;

const MAX_ALERTS = 12;
const MAX_NAMES = 40;
/** Per-step points kept for the charts (oldest dropped first). */
export const MAX_POINTS = 200;
const CATEGORIES = ['core', 'skill', 'mcp', 'plugin', 'subagent', 'bench', 'other'];

function emptyView() {
  return {
    turns: 0,
    steps: 0,
    model: null,
    provider: null,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    cacheHitRate: null,
    contextWindow: null,
    contextTokens: 0,
    peakContextTokens: 0,
    contextPressure: null,
    calls: 0,
    errors: 0,
    pendingCalls: 0,
    toolMs: 0,
    toolDurationSamples: 0,
    toolDurationTotalMs: 0,
    avgToolDurationMs: null,
    tokensPerCall: null,
    byCategory: Object.fromEntries(CATEGORIES.map((category) => [category, 0])),
    errorsByCategory: {},
    // One point per model step: tokens, context footprint, calls/errors issued in that step.
    series: [],
    droppedPoints: 0,
    tools: {},
    skills: {},
    owners: {},
    retries: 0,
    compactions: 0,
    approvals: 0,
    alerts: [],
    status: 'ok',
    lastAt: null,
  };
}

function emptyInternal() {
  return {
    pending: {},
    lastCallKey: null,
    repeat: 0,
    errorStreak: 0,
    latched: {},
    turnWorst: 'ok',
    compactPending: false,
    heavyTurn: false,
  };
}

/** Fresh fold state. */
export function initLiveState() {
  return { v: emptyView(), i: emptyInternal() };
}

const SEVERITY = { ok: 0, warn: 1, error: 2 };

function bump(map, key, limit = MAX_NAMES) {
  if (Object.hasOwn(map, key)) return { ...map, [key]: map[key] + 1 };
  if (Object.keys(map).length >= limit) return { ...map, '(other)': (map['(other)'] ?? 0) + 1 };
  return { ...map, [key]: 1 };
}

function withAlert(v, i, alert) {
  const last = v.series[v.series.length - 1];
  const alerts = [...v.alerts, { ...alert, point: last ? last.n : 0 }].slice(-MAX_ALERTS);
  const worst = SEVERITY[alert.severity] > SEVERITY[i.turnWorst] ? alert.severity : i.turnWorst;
  return { v: { ...v, alerts, status: worst }, i: { ...i, turnWorst: worst } };
}

function latchOnce(state, code, alert) {
  if (state.i.latched[code]) return state;
  const next = withAlert(state.v, { ...state.i, latched: { ...state.i.latched, [code]: true } }, { code, ...alert });
  return next;
}

/** Update the newest series point (no-op before the first step). */
function touchLast(v, patch) {
  if (v.series.length === 0) return v;
  const series = v.series.slice();
  const last = series[series.length - 1];
  series[series.length - 1] = { ...last, ...patch(last) };
  return { ...v, series };
}

function pushPoint(v, point) {
  const series = [...v.series, point];
  if (series.length <= MAX_POINTS) return { ...v, series };
  return { ...v, series: series.slice(-MAX_POINTS), droppedPoints: v.droppedPoints + (series.length - MAX_POINTS) };
}

/**
 * Short, stable cause of a failed turn: "CODE: message" with request ids
 * removed, so the same failure repeated is recognised as one.
 */
export function turnErrorCause(error) {
  const code = typeof error?.code === 'string' && error.code ? error.code : null;
  const raw = typeof error?.message === 'string' ? error.message : '';
  const message = raw
    .replace(/\s*\((?:request[_ ]id|req[_ ]id)[^)]*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const short = message.length > 90 ? `${message.slice(0, 89)}…` : message;
  if (code && short) return `${code}: ${short}`;
  return code ?? (short || 'no error detail in the log');
}

function ratio(numerator, denominator) {
  return denominator > 0 ? Math.round((numerator / denominator) * 1000) / 1000 : null;
}

/**
 * Build the projection definition for one resolved config.
 * @param {object} config - resolved Harness Bench config (thresholds, taxonomy, live).
 */
export function makeLiveProjection(config) {
  const thresholds = config.thresholds ?? {};
  const live = config.live ?? {};
  const repeatLimit = Math.max(2, Number(live.repeatCallAlert) || 3);
  const streakLimit = Math.max(2, Number(live.errorStreakAlert) || 3);

  /** Post-usage checks that depend on the new totals. */
  function afterUsage(state, event, stepTokens, step = null) {
    let next = state;
    const { v } = next;
    if (Number.isFinite(thresholds.tokensPerStep) && stepTokens > thresholds.tokensPerStep) {
      // Once per turn: a long turn would otherwise fill the alert buffer with
      // one entry per step and push every other alert out.
      if (!next.i.heavyTurn) {
        next = withAlert(next.v, { ...next.i, heavyTurn: true }, {
          code: 'step-heavy',
          severity: 'warn',
          // Mostly uncached input on a long prompt = the provider cache missed and the whole context was billed again.
        message: step && step.input > step.cacheRead && step.input > step.output
          ? `cache miss: ${step.input.toLocaleString('en-US')} input tokens not cached in one step (${step.cacheRead.toLocaleString('en-US')} cached; limit ${thresholds.tokensPerStep.toLocaleString('en-US')} fresh; once per turn)`
          : `a step used ${stepTokens.toLocaleString('en-US')} fresh tokens (limit ${thresholds.tokensPerStep.toLocaleString('en-US')}; cache reads excluded; once per turn)`,
          seq: event.seq,
          at: event.time,
        });
      }
    }
    if (v.contextPressure !== null && Number.isFinite(thresholds.contextPressure)) {
      if (v.contextPressure >= 0.95) {
        next = latchOnce(next, 'context-critical', { severity: 'error', message: `context ${Math.round(v.contextPressure * 100)}% full`, seq: event.seq, at: event.time });
      } else if (v.contextPressure >= thresholds.contextPressure) {
        next = latchOnce(next, 'context-pressure', { severity: 'warn', message: `context ${Math.round(v.contextPressure * 100)}% full`, seq: event.seq, at: event.time });
      }
    }
    if (v.steps >= 3 && v.cacheHitRate !== null && Number.isFinite(thresholds.cacheHitRate) && v.cacheHitRate < thresholds.cacheHitRate) {
      next = latchOnce(next, 'cache-low', {
        severity: 'warn',
        message: `cache hit rate ${Math.round(v.cacheHitRate * 100)}% (target ≥ ${Math.round(thresholds.cacheHitRate * 100)}%)`,
        seq: event.seq,
        at: event.time,
      });
    }
    if (v.calls >= 5 && v.tokensPerCall !== null && Number.isFinite(thresholds.tokensPerToolCall) && v.tokensPerCall > thresholds.tokensPerToolCall) {
      next = latchOnce(next, 'tokens-per-call', {
        severity: 'warn',
        message: `${Math.round(v.tokensPerCall).toLocaleString('en-US')} fresh tokens per tool call (limit ${thresholds.tokensPerToolCall.toLocaleString('en-US')}; cache reads excluded)`,
        seq: event.seq,
        at: event.time,
      });
    }
    return next;
  }

  function apply(state, event) {
    const type = typeof event?.type === 'string' ? event.type : '';
    const data = event?.data && typeof event.data === 'object' ? event.data : {};
    switch (type) {
      case 'turn/start':
        if (state.i.turnWorst === 'ok' && state.v.status === 'ok' && !state.i.heavyTurn) return state;
        return { v: state.v.status === 'ok' ? state.v : { ...state.v, status: 'ok' }, i: { ...state.i, turnWorst: 'ok', heavyTurn: false } };
      case 'turn/end': {
        let next = { v: { ...state.v, turns: state.v.turns + 1, lastAt: event.time ?? state.v.lastAt }, i: { ...state.i, pending: {} } };
        next.v.pendingCalls = 0;
        if (data.reason?.kind === 'error') {
          const cause = turnErrorCause(data.reason.error);
          const same = next.v.alerts.findIndex((alert) => alert.code === 'turn-error' && alert.cause === cause);
          if (same >= 0) {
            const alerts = next.v.alerts.slice();
            const count = (alerts[same].count ?? 1) + 1;
            alerts[same] = { ...alerts[same], count, message: `${count} turns failed: ${cause}` };
            next = { v: { ...next.v, alerts, status: 'error' }, i: { ...next.i, turnWorst: 'error' } };
          } else {
            next = withAlert(next.v, next.i, { code: 'turn-error', severity: 'error', cause, count: 1, message: `turn failed: ${cause}`, seq: event.seq, at: event.time });
          }
        }
        return next;
      }
      case 'step/end':
        return { v: { ...state.v, steps: state.v.steps + 1, lastAt: event.time ?? state.v.lastAt }, i: state.i };
      case 'request/context': {
        const window = Number.isFinite(data.contextWindow) ? data.contextWindow : state.v.contextWindow;
        const provider = typeof data.provider === 'string' ? data.provider : state.v.provider;
        const model = typeof data.model === 'string' ? data.model : state.v.model;
        if (window === state.v.contextWindow && provider === state.v.provider && model === state.v.model) return state;
        return { v: { ...state.v, contextWindow: window, provider, model }, i: state.i };
      }
      case 'assistant/message': {
        if (!data.usage || typeof data.usage !== 'object') return state;
        const step = usageFrom(data.usage);
        if (step.total <= 0 && step.input <= 0 && step.output <= 0) return state;
        const usage = {
          input: state.v.usage.input + step.input,
          output: state.v.usage.output + step.output,
          cacheRead: state.v.usage.cacheRead + step.cacheRead,
          cacheWrite: state.v.usage.cacheWrite + step.cacheWrite,
          total: state.v.usage.total + step.total,
        };
        const footprint = step.input + step.cacheRead + step.cacheWrite;
        const source = data.message?.source;
        const model = source?.kind === 'model' && typeof source.model === 'string' ? source.model : state.v.model;
        const provider = source?.kind === 'model' && typeof source.provider === 'string' ? source.provider : state.v.provider;
        const v = {
          ...state.v,
          usage,
          model,
          provider,
          cacheHitRate: ratio(usage.cacheRead, usage.input + usage.cacheRead),
          contextTokens: footprint,
          peakContextTokens: Math.max(state.v.peakContextTokens, footprint),
          contextPressure: state.v.contextWindow ? ratio(footprint, state.v.contextWindow) : null,
          // Fresh tokens (input + cache write + output) per call; cache reads are the reused prompt.
          tokensPerCall: state.v.calls > 0 ? Math.round((usage.input + usage.cacheWrite + usage.output) / state.v.calls) : null,
          lastAt: event.time ?? state.v.lastAt,
        };
        const turn = Number(data.turn) || 0;
        const stepNo = Number(data.step) || 0;
        const last = v.series[v.series.length - 1];
        let charted;
        if (last && last.turn === turn && last.step === stepNo && turn + stepNo > 0) {
          // A step can commit more than one assistant message: merge into its point.
          charted = touchLast(v, (point) => ({
            input: point.input + step.input,
            cacheRead: point.cacheRead + step.cacheRead,
            cacheWrite: point.cacheWrite + step.cacheWrite,
            output: point.output + step.output,
            context: footprint,
          }));
        } else {
          charted = pushPoint(v, {
            n: (last ? last.n : 0) + 1,
            turn,
            step: stepNo,
            at: Number.isFinite(event.time) ? event.time : null,
            input: step.input,
            cacheRead: step.cacheRead,
            cacheWrite: step.cacheWrite,
            output: step.output,
            context: footprint,
            calls: 0,
            errors: 0,
            compaction: state.i.compactPending === true,
          });
        }
        const i = state.i.compactPending ? { ...state.i, compactPending: false } : state.i;
        return afterUsage({ v: charted, i }, event, step.input + step.cacheWrite + step.output, step);
      }
      case 'tool/call': {
        const name = typeof data.name === 'string' ? data.name : 'unknown';
        const callId = typeof data.callId === 'string' ? data.callId : `call-${state.v.calls}`;
        const { category, owner } = classify(name, config.taxonomy);
        const argsText = typeof data.arguments === 'string' ? data.arguments : JSON.stringify(data.arguments ?? null);
        const key = `${name}\u0000${argsText}`;
        const repeat = key === state.i.lastCallKey ? state.i.repeat + 1 : 1;
        let skills = state.v.skills;
        if (category === 'skill') {
          let args = null;
          try {
            args = JSON.parse(argsText);
          } catch {
            args = null;
          }
          const skill = skillNameFrom(args);
          if (skill) skills = bump(skills, skill);
        }
        const calls = state.v.calls + 1;
        let next = {
          v: {
            ...state.v,
            calls,
            pendingCalls: state.v.pendingCalls + 1,
            byCategory: { ...state.v.byCategory, [category]: (state.v.byCategory[category] ?? 0) + 1 },
            tools: bump(state.v.tools, name),
            owners: category === 'core' || category === 'bench' ? state.v.owners : bump(state.v.owners, owner),
            skills,
            tokensPerCall: Math.round(state.v.usage.total / calls),
            lastAt: event.time ?? state.v.lastAt,
          },
          i: { ...state.i, pending: { ...state.i.pending, [callId]: [event.time ?? 0, category] }, lastCallKey: key, repeat },
        };
        next = { v: touchLast(next.v, (point) => ({ calls: point.calls + 1 })), i: next.i };
        if (repeat === repeatLimit) {
          next = withAlert(next.v, next.i, {
            code: 'tool-loop',
            severity: 'warn',
            message: `${name} called ${repeat}× in a row with identical arguments`,
            seq: event.seq,
            at: event.time,
          });
        }
        return next;
      }
      case 'tool/result': {
        const message = data.message && typeof data.message === 'object' ? data.message : {};
        const callId =
          typeof message.source?.callId === 'string' ? message.source.callId : typeof message.toolCallId === 'string' ? message.toolCallId : null;
        const pendingEntry = callId !== null && Object.hasOwn(state.i.pending, callId) ? state.i.pending[callId] : undefined;
        // A result for a call that is no longer pending is a re-appended copy of
        // one already folded: ignore it (no second error, no duration).
        if (callId !== null && pendingEntry === undefined) return state;
        const started = Array.isArray(pendingEntry) ? pendingEntry[0] : pendingEntry;
        const category = Array.isArray(pendingEntry) ? pendingEntry[1] : 'other';
        const pending = pendingEntry === undefined ? state.i.pending : Object.fromEntries(Object.entries(state.i.pending).filter(([id]) => id !== callId));
        const isError = message.isError === true || Boolean(data.error);
        const errorStreak = isError ? state.i.errorStreak + 1 : 0;
        const errors = state.v.errors + (isError ? 1 : 0);
        const duration = started !== undefined && Number.isFinite(event.time) ? Math.max(0, event.time - started) : null;
        const samples = state.v.toolDurationSamples + (duration === null ? 0 : 1);
        const durationTotal = state.v.toolDurationTotalMs + (duration ?? 0);
        let next = {
          v: {
            ...state.v,
            errors,
            pendingCalls: Object.keys(pending).length,
            toolMs: state.v.toolMs + (duration ?? 0),
            toolDurationSamples: samples,
            toolDurationTotalMs: durationTotal,
            avgToolDurationMs: samples > 0 ? durationTotal / samples : null,
            lastAt: event.time ?? state.v.lastAt,
          },
          i: { ...state.i, pending, errorStreak },
        };
        if (isError) {
          next.v = touchLast(next.v, (point) => ({ errors: point.errors + 1 }));
          next.v.errorsByCategory = { ...next.v.errorsByCategory, [category]: (next.v.errorsByCategory[category] ?? 0) + 1 };
        }
        if (errorStreak === streakLimit) {
          next = withAlert(next.v, next.i, { code: 'error-streak', severity: 'error', message: `${errorStreak} tool calls failed in a row`, seq: event.seq, at: event.time });
        }
        if (next.v.calls >= 5 && Number.isFinite(thresholds.toolErrorRate) && errors / next.v.calls > thresholds.toolErrorRate) {
          next = latchOnce(next, 'error-rate', {
            severity: 'warn',
            message: `${Math.round((errors / next.v.calls) * 100)}% of tool calls failed (limit ${Math.round(thresholds.toolErrorRate * 100)}%)`,
            seq: event.seq,
            at: event.time,
          });
        }
        return next;
      }
      case 'llm/retry':
      case 'model/retry':
        return { v: { ...state.v, retries: state.v.retries + 1 }, i: state.i };
      default:
        if (type.startsWith('compaction/')) return { v: { ...state.v, compactions: state.v.compactions + 1 }, i: { ...state.i, compactPending: true } };
        if (type.startsWith('approval/')) return { v: { ...state.v, approvals: state.v.approvals + 1 }, i: state.i };
        return state;
    }
  }

  return {
    key: LIVE_KEY,
    stateVersion: LIVE_STATE_VERSION,
    stateSchema: { parse: parseState },
    init: () => initLiveState(),
    apply,
    wire: {
      viewSchema: { parse: parseView },
      view: (state) => state.v,
      // No session list row renders these figures.
      summary: false,
    },
  };
}

/**
 * Fold a whole event list (tests, and replay outside the projection registry).
 * @param {object} definition - makeLiveProjection() result.
 * @param {object[]} events
 */
export function foldEvents(definition, events) {
  let state = definition.init();
  for (const event of events) state = definition.apply(state, event);
  return state;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assert(condition, message) {
  if (!condition) throw new TypeError(`harnessBench projection: ${message}`);
}

/** Minimal runtime validator for the client view (the wire boundary). */
export function parseView(value) {
  assert(isRecord(value), 'view must be an object');
  for (const key of ['turns', 'steps', 'calls', 'errors', 'pendingCalls', 'toolMs', 'toolDurationSamples', 'toolDurationTotalMs', 'retries', 'compactions', 'approvals', 'contextTokens', 'peakContextTokens']) {
    assert(Number.isFinite(value[key]) && value[key] >= 0, `${key} must be a non-negative number`);
  }
  assert(value.avgToolDurationMs === null || (Number.isFinite(value.avgToolDurationMs) && value.avgToolDurationMs >= 0), 'avgToolDurationMs must be null or a non-negative number');
  assert(isRecord(value.usage) && Number.isFinite(value.usage.total), 'usage.total must be a number');
  assert(isRecord(value.byCategory) && isRecord(value.tools) && isRecord(value.skills) && isRecord(value.owners), 'count maps must be objects');
  assert(Array.isArray(value.alerts) && value.alerts.length <= MAX_ALERTS, 'alerts must be a bounded array');
  assert(Array.isArray(value.series) && value.series.length <= MAX_POINTS, 'series must be a bounded array');
  assert(isRecord(value.errorsByCategory), 'errorsByCategory must be an object');
  assert(value.status === 'ok' || value.status === 'warn' || value.status === 'error', 'status must be ok|warn|error');
  return value;
}

/** Minimal runtime validator for checkpointed state (the persisted-cache boundary). */
export function parseState(value) {
  assert(isRecord(value) && isRecord(value.i), 'state must carry v and i objects');
  parseView(value.v);
  assert(isRecord(value.i.pending) && isRecord(value.i.latched), 'internal maps must be objects');
  assert(Number.isFinite(value.i.repeat) && Number.isFinite(value.i.errorStreak), 'internal counters must be numbers');
  return value;
}
