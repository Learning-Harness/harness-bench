import { createHash } from 'node:crypto';
/**
 * Live monitor: follows running DSH sessions and rescores each one at every
 * turn end with the same pipeline `harness_bench_scan` uses on a log file.
 *
 * Wiring mirrors dsh-session-telemetry's live capture:
 * - `session/created` adopts a session; `ctx.sessions.list()` sweeps sessions
 *   that were already live at mount time (a hot reload does not replay
 *   `session/created`).
 * - `session/event` appends the committed event to that session's bounded
 *   buffer. It is a post-commit, fire-and-forget feed, so the handler only
 *   pushes; rescoring is deferred off the event path.
 * - `session/disposed` optionally persists the final scorecard, then retires
 *   the entry.
 * All listeners are registered through `ctx.on` on the plugin fiber, so
 * unloading the plugin removes them. Failures are contained and logged; they
 * never reach the agent loop.
 *
 * State is owned by this instance (one per plugin fiber), never module-level.
 */

const SUMMARY_FLAGS = 6;

export class LiveMonitor {
  /**
   * @param {object} ctx - the plugin's Cordis context.
   * @param {import('../engine.js').BenchEngine} engine
   * @param {object} config - resolved config.
   */
  constructor(ctx, engine, config) {
    this.ctx = ctx;
    this.engine = engine;
    this.config = config;
    this.maxEvents = Math.max(100, Number(config.live?.maxEvents) || 20000);
    /** @type {Map<string, {session:object, header:object, events:object[], dropped:number, scorecard:object|null, scoredAtSeq:number, updatedAt:number|null, timer:any}>} */
    this.entries = new Map();
  }

  /** Register listeners on the plugin fiber and sweep already-live sessions. */
  start() {
    const { ctx } = this;
    ctx.on('session/created', (session) => this.contain(() => this.adopt(session, false)));
    ctx.on('session/event', (session, event) => this.contain(() => this.onEvent(session, event)));
    ctx.on('session/disposed', (session) => this.contain(() => this.onDisposed(session)));
    const sessions = optionalService(ctx, 'sessions');
    if (sessions && typeof sessions.list === 'function') {
      for (const session of sessions.list()) this.contain(() => this.adopt(session, true));
    }
    ctx.effect(() => () => {
      for (const entry of this.entries.values()) clearTimeout(entry.timer);
      this.entries.clear();
    });
    return this;
  }

  adopt(session, existing) {
    const id = sessionIdOf(session);
    if (!id || this.entries.has(id)) return this.entries.get(id);
    const entry = { session, header: headerOf(session), events: [], dropped: 0, scorecard: null, scoredAtSeq: -1, updatedAt: null, timer: null, seeded: false };
    // A session that was live before this plugin mounted already has history.
    // Seed it once so the first live score covers the whole session.
    if (existing && typeof session.snapshotEvents === 'function') {
      try {
        for (const event of session.snapshotEvents()) this.push(entry, event);
        entry.seeded = true;
      } catch {
        /* history unreadable: score from the first live event on */
      }
    }
    this.entries.set(id, entry);
    if (entry.events.length > 0) this.schedule(entry);
    return entry;
  }

  onEvent(session, event) {
    const entry = this.entries.get(sessionIdOf(session)) ?? this.adopt(session, false);
    if (!entry) return;
    this.push(entry, event);
    if (event?.type === 'turn/end') this.schedule(entry);
  }

  onDisposed(session) {
    const id = sessionIdOf(session);
    const entry = this.entries.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    if (this.config.live?.saveOnDispose && entry.events.some((event) => event?.type === 'turn/end')) {
      try { this.score(entry, { save: true }); } catch (error) { this.ctx.logger?.warn?.('final live score failed', error); }
    }
    this.entries.delete(id);
  }

  push(entry, event) {
    if (!event || typeof event !== 'object') return;
    entry.events.push(event);
    // Drop the oldest tenth at once so trimming stays amortised O(1).
    if (entry.events.length > this.maxEvents) {
      const drop = Math.ceil(this.maxEvents / 10);
      entry.events.splice(0, drop);
      entry.dropped += drop;
    }
  }

  /** Rescore after the current event dispatch, coalescing bursts. */
  schedule(entry) {
    if (entry.timer) return;
    entry.timer = setTimeout(() => {
      entry.timer = null;
      try { this.score(entry, { save: false }); } catch (error) { this.ctx.logger?.warn?.('live score failed', error); }
    }, 0);
    entry.timer?.unref?.();
  }

  /**
   * Score one entry with the shared pipeline.
   * @returns {object} engine.scoreRecords() result
   */
  score(entry, { save = false, task, suite, harness } = {}) {
    const id = sessionIdOf(entry.session);
    const notes = [`Live session ${id}: ${entry.events.length} event(s) captured in-process`];
    if (entry.dropped > 0) notes.push(`Partial: the oldest ${entry.dropped} event(s) were dropped (live.maxEvents = ${this.maxEvents})`);
    if (!entry.seeded && entry.events.length > 0 && entry.events[0]?.seq > 0) {
      notes.push(`Partial: capture started at seq ${entry.events[0].seq}; earlier events were not observed`);
    }
    // Content-address the captured events (JSONL, as committed) so a live run is
    // as checkable as a scanned file: the same events always give the same digest.
    const records = [entry.header, ...entry.events];
    const jsonl = records.map((record) => JSON.stringify(record)).join('\n');
    const digest = createHash('sha256').update(jsonl).digest('hex');
    const result = this.engine.scoreRecords(records, { file: `live:${id}`, sha256: digest, bytes: Buffer.byteLength(jsonl), frames: 0, badLines: 0 }, {
      adapter: 'dsh',
      save,
      runId: `live-${id}`,
      task,
      suite,
      harness,
      notes,
    });
    entry.scorecard = result.scorecard;
    entry.scoredAtSeq = entry.events.length > 0 ? entry.events[entry.events.length - 1].seq ?? -1 : -1;
    entry.updatedAt = Date.now();
    return result;
  }

  /**
   * Score a live session now. Without an id, the most recently active one.
   * Used by `harness_bench_scan source="live[:<id>]"`.
   */
  scoreSession(sessionId, input = {}) {
    const entry = sessionId ? this.entries.get(sessionId) : this.mostRecent();
    if (!entry) {
      const known = [...this.entries.keys()].slice(0, 10).join(', ') || 'none';
      throw new Error(sessionId ? `no live session "${sessionId}" (live: ${known})` : 'no live session has produced events yet');
    }
    return this.score(entry, input);
  }

  mostRecent() {
    let best = null;
    for (const entry of this.entries.values()) {
      const last = entry.events.length > 0 ? entry.events[entry.events.length - 1].time ?? 0 : -1;
      if (!best || last > best.last) best = { entry, last };
    }
    return best?.entry ?? null;
  }

  /** Compact, JSON-safe view of every live session, newest activity first. */
  list() {
    const rows = [];
    for (const [sessionId, entry] of this.entries) {
      const scorecard = entry.scorecard;
      rows.push({
        sessionId,
        events: entry.events.length,
        dropped: entry.dropped,
        partial: entry.dropped > 0 || (!entry.seeded && (entry.events[0]?.seq ?? 0) > 0),
        lastEventAt: entry.events.length > 0 ? entry.events[entry.events.length - 1].time ?? null : null,
        scoredAtSeq: entry.scoredAtSeq,
        updatedAt: entry.updatedAt,
        scorecard: scorecard ? compactScorecard(scorecard) : null,
      });
    }
    return rows.sort((a, b) => (b.lastEventAt ?? 0) - (a.lastEventAt ?? 0));
  }

  get(sessionId) {
    const entry = this.entries.get(sessionId);
    return entry?.scorecard ?? null;
  }

  contain(fn) {
    try {
      return fn();
    } catch (error) {
      try {
        this.ctx.logger?.warn?.(`harness-bench live: ${String(error?.message ?? error)}`);
      } catch {
        /* logger unavailable */
      }
      return undefined;
    }
  }
}

/** The scorecard fields the panel needs, small enough to poll. */
export function compactScorecard(scorecard) {
  const dimensions = {};
  for (const [id, dimension] of Object.entries(scorecard.dimensions ?? {})) {
    dimensions[id] = {
      label: dimension.label,
      score: dimension.score,
      grade: dimension.grade,
      weight: dimension.weight,
      // What the log lacks, so the panel can say why a dimension lost points.
      gaps: (dimension.checks ?? []).filter((item) => item.status === 'fail' || item.status === 'warn').map((item) => ({ id: item.id, label: item.label, detail: item.detail ?? '' })),
      // Raw observations used by the live panel; scores remain backend-only here.
      checks: ['tokens', 'logging', 'calls', 'reproducibility'].includes(id)
        ? (dimension.checks ?? []).map((item) => ({ id: item.id, status: item.status, label: item.label, detail: item.detail ?? '' }))
        : undefined,
    };
  }
  return {
    runId: scorecard.runId,
    mode: scorecard.mode,
    harness: scorecard.harness,
    composite: scorecard.composite,
    figures: scorecard.figures,
    plugins: scorecard.plugins ?? null,
    harnessScore: scorecard.harnessScore ?? null,
    capability: scorecard.capability,
    benchmarkOutcomes: scorecard.benchmarkOutcomes ?? null,
    dimensions,
    totals: scorecard.totals,
    flags: (scorecard.flags ?? []).slice(0, SUMMARY_FLAGS),
    createdAt: scorecard.createdAt,
  };
  // timeline is omitted here: the live panel already has it from the projection.
}

function sessionIdOf(session) {
  const id = session?.id ?? session?.header?.id;
  return id === undefined || id === null ? null : String(id);
}

/** The durable header record the dsh adapter expects first. */
function headerOf(session) {
  const header = session?.header && typeof session.header === 'object' ? session.header : {};
  return { ...header, type: 'session', id: header.id ?? sessionIdOf(session), version: Number.isFinite(header.version) ? header.version : 4 };
}

/** `ctx.get(name)` for optional services (packages/AGENTS.md), tolerant of older Cordis builds. */
function optionalService(ctx, name) {
  try {
    if (typeof ctx.get === 'function') return ctx.get(name) ?? null;
  } catch {
    /* not provided */
  }
  return null;
}
