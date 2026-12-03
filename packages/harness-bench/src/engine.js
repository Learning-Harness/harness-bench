/**
 * Bench engine: orchestrates read → normalize → classify → score → store,
 * and serves the small read-only JSON surface the Web panel uses.
 */
import fs from 'node:fs';
import path from 'node:path';
import { normalize } from './adapters/index.js';
import { loadSuite, loadTask, listSuites } from './dataset.js';
import { auditProject } from './project/audit.js';
import { renderReport } from './report.js';
import { runTask } from './runner.js';
import { buildTimeline } from './live/timeline.js';
import { buildScorecard } from './rubric.js';
import { harnessBoard, harnessScore } from './metrics/harness.js';
import { pluginUsage } from './metrics/plugins.js';
import { sessionFigures } from './metrics/session.js';
import { readSessionFile } from './session-file.js';
import { Store } from './store.js';
import { aggregateRuns } from './stats.js';
import { slug, stamp } from './util.js';
import { evaluateInspiredCriteria } from './benchmarks/inspired-criteria.js';

export class BenchEngine {
  constructor(config) {
    this.config = config;
    this.store = new Store(config.resultsDir);
    /** LiveMonitor while the plugin runs inside a DSH Host; null in tests and CLI use. */
    this.live = null;
  }

  /** Live sessions and their turn-end scorecards (empty when not running live). */
  liveSessions() {
    return this.live ? this.live.list() : [];
  }

  suites() {
    return listSuites(this.config.dataDir);
  }

  suite(id) {
    return loadSuite(this.config.dataDir, id);
  }

  /**
   * Analyze one harness log.
   * @param {{source?:string, adapter?:string, suite?:string, task?:string, harness?:string, save?:boolean}} input
   */
  scan(input = {}) {
    const source = input.source ?? 'latest';
    if (typeof source === 'string' && /^live(:|$)/.test(source)) {
      if (!this.live) throw new Error('live measurement is not running (no session service in this process, or live.enabled is false)');
      const sessionId = source.slice(5) || null;
      const { outcome, promptHash, ...rest } = input;
      return this.live.scoreSession(sessionId, { ...rest, save: input.save !== false });
    }
    const file = readSessionFile(source, {
      maxBytes: this.config.maxSourceBytes,
      sessionsDir: this.config.sessionsDir,
    });
    return this.scoreRecords(file.records, file, input);
  }

  /** Run one task end to end on the configured harness (see runner.js). */
  runTask(input) {
    return runTask(this, input);
  }

  /**
   * Run one task k times (Harness-Bench runs each combination once; k > 1
   * gives a bootstrap CI on mean Q, R0.8 and R1). Runs are sequential so
   * they never share a workspace or compete for the model.
   */
  async runTaskRepeated(input) {
    const repeat = Math.max(1, Math.min(20, Math.floor(Number(input.repeat) || 1)));
    const results = [];
    for (let index = 0; index < repeat; index += 1) results.push(await runTask(this, input));
    const aggregate = aggregateRuns(results.map((result) => ({ score: result.scorecard.composite.score, full: result.scorecard.composite.full === true })));
    return { results, aggregate };
  }

  /**
   * Score already-parsed records. Shared by file scans and live sessions.
   * @param {object[]} records - header + events.
   * @param {{file:string|null, sha256?:string|null, bytes?:number, frames?:number, badLines?:number}} file - source facts.
   * @param {{adapter?:string, suite?:string, task?:string, harness?:string, save?:boolean, runId?:string, notes?:string[]}} input
   */
  scoreRecords(records, file, input = {}) {
    const adapterId = input.adapter ?? 'auto';
    let task = null;
    if (input.task) {
      const suiteId = input.suite ?? 'core';
      task = loadTask(this.config.dataDir, suiteId, input.task);
    }
    const { run, adapter } = normalize(records, file, file.badLines ?? 0, adapterId);
    for (const note of input.notes ?? []) run.meta.notes.push(note);
    if (typeof input.harness === 'string' && input.harness.trim()) run.harness.name = input.harness.trim();

    if (this.config.maxToolCalls > 0 && run.calls.length > this.config.maxToolCalls) {
      run.meta.notes.push(`Only the first ${this.config.maxToolCalls} of ${run.calls.length} tool calls are scored`);
      run.calls = run.calls.slice(0, this.config.maxToolCalls);
    }
    if (task) {
      // Only the runner, which sent the prompt itself, may attest it.
      run.meta.task = { suite: task.suiteId, id: task.id, title: task.title, promptHash: input.promptHash ?? null };
      run.meta.notes.push(`Task checklist attached: ${task.suiteId}/${task.id}`);
    }

    const runId = input.save === false && input.runId ? input.runId : this.nextRunId(run);
    const outcome = input.outcome ?? null;
    if (outcome) run.meta.outcome = outcome;
    const scorecard = buildScorecard(run, { config: this.config, task, runId, outcome });
    if (outcome) scorecard.outcome = outcome;
    scorecard.benchmarkOutcomes = evaluateInspiredCriteria({ outcome, scorecard });
    if (input.comparison) scorecard.comparison = input.comparison;
    // Saved with the run so its charts can be redrawn and compared later.
    scorecard.timeline = buildTimeline(records, run, this.config, adapter?.id ?? adapterId);
    let saved = null;
    if (input.save !== false) {
      scorecard.reportPath = this.store.saveReport(runId, renderReport(scorecard, run));
      saved = this.store.saveRun(run, scorecard);
    }
    return { run, scorecard, adapter, task, saved };
  }

  /**
   * Audit a finished project on Harness Evidence and Harness Effectiveness.
   * @param {{path?:string, name?:string, save?:boolean}} input
   */
  auditProject(input = {}) {
    const target = typeof input.path === 'string' && input.path.trim() ? input.path.trim() : process.cwd();
    const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : path.basename(path.resolve(target));
    const runId = this.nextRunId({ harness: { name } }, '-audit');
    const { scorecard, audit } = auditProject(this.config, { path: target, name }, runId);
    let saved = null;
    if (input.save !== false) {
      scorecard.reportPath = this.store.saveReport(runId, renderReport(scorecard, audit));
      saved = this.store.saveRun(audit, scorecard);
    }
    return { scorecard, audit, saved };
  }

  nextRunId(run, suffix = '') {
    const base = `${stamp()}-${slug(run.harness.name)}${suffix}`;
    let candidate = base;
    let counter = 1;
    while (safeExists(path.join(this.store.runDir(candidate)))) {
      counter += 1;
      candidate = `${base}-${counter}`;
    }
    return candidate;
  }

  report(runId) {
    const loaded = this.store.load(runId);
    const markdown = renderReport(loaded.scorecard, loaded.run);
    const file = this.store.saveReport(runId, markdown);
    return { ...loaded, markdown, file };
  }

  latest() {
    return this.store.latest();
  }

  /** Saved run for the panel: newest session or task run, else the newest of any kind. */
  latestRun() {
    const scorecard = this.store.latestRun();
    if (scorecard && !Array.isArray(scorecard.benchmarkOutcomes)) {
      scorecard.benchmarkOutcomes = evaluateInspiredCriteria({ outcome: scorecard.outcome, scorecard });
    }
    return scorecard;
  }

  runs() {
    return this.store.index();
  }

  leaderboard() {
    return this.store.leaderboard();
  }

  comparisons() {
    return this.store.comparisons();
  }

  /**
   * Harness board: saved session and task runs grouped by harness (plugin
   * set), scored on how the plugins are used and behave, never on the work.
   * Scores are recomputed from run.json so runs saved by older versions count
   * too; a session saved twice counts once (newest copy).
   */
  harnessBoard(options = {}) {
    const minSessions = Number.isFinite(options.minSessions) ? options.minSessions : 3;
    // A team harness is DSH + plugins; other harnesses (Claude Code…) only on request.
    const all = options.all === true;
    const index = this.store.index();
    const stamp = index.map((entry) => entry.runId).join(',');
    if (this.boardCache?.stamp === stamp && this.boardCache.minSessions === minSessions && this.boardCache.all === all) return this.boardCache.board;
    // One copy per session: a session saved mid-run and again later keeps the
    // copy with the most tool calls (newest on a tie). Task runs are distinct.
    const bySession = new Map();
    let skipped = 0;
    for (const entry of index) {
      if (entry.mode === 'project') continue;
      let loaded;
      try {
        loaded = this.store.load(entry.runId);
      } catch {
        continue;
      }
      const { run, scorecard } = loaded;
      if (!run || !Array.isArray(run.calls)) continue;
      const family = String(scorecard.harness?.name ?? '').split(':')[0];
      if (!all && family !== 'dsh') {
        skipped += 1;
        continue;
      }
      const source = scorecard.source?.file ?? null;
      const key = source && !scorecard.task ? source : scorecard.runId;
      const kept = bySession.get(key);
      if (kept && kept.run.calls.length >= run.calls.length) continue;
      bySession.set(key, { run, scorecard });
    }
    const sessions = [];
    for (const { run, scorecard } of bySession.values()) {
      const plugins = pluginUsage(run, this.config.taxonomy);
      const score = harnessScore(run, plugins, sessionFigures(run));
      sessions.push({ runId: scorecard.runId, createdAt: scorecard.createdAt, harness: scorecard.harness?.name, model: scorecard.harness?.model, score });
    }
    const board = { ...harnessBoard(sessions, minSessions), sessions: sessions.length, otherHarnesses: skipped };
    this.boardCache = { stamp, minSessions, all, board };
    return board;
  }

  /** Compact, model-facing summary of a scan. */
  summarize(result) {
    const { scorecard } = result;
    const dimensions = {};
    for (const [id, dimension] of Object.entries(scorecard.dimensions)) {
      dimensions[id] = { score: dimension.score, grade: dimension.grade, weight: dimension.weight };
    }
    return {
      ok: true,
      runId: scorecard.runId,
      harness: scorecard.harness.name,
      model: scorecard.harness.model ?? null,
      adapter: scorecard.source.adapter,
      task: scorecard.task ? `${scorecard.task.suite}/${scorecard.task.id}` : null,
      comparison: scorecard.comparison ?? null,
      // Q only when a task was run and its outcome checked; null otherwise.
      scoreKind: scorecard.composite.kind ?? 'legacy',
      composite: scorecard.composite.score,
      grade: scorecard.composite.grade,
      success: scorecard.composite.success ?? null,
      full: scorecard.composite.full ?? null,
      failedCore: scorecard.composite.failedCore ?? [],
      failedGates: scorecard.composite.failedGates ?? [],
      notGradedReason: scorecard.composite.reason ?? null,
      capability: scorecard.capability ? { score: scorecard.capability.score, grade: scorecard.capability.grade } : null,
      figures: scorecard.figures ?? null,
      pluginUsage: scorecard.plugins ?? null,
      harnessScore: scorecard.harnessScore ?? null,
      dimensions,
      totals: scorecard.totals,
      topTools: scorecard.dimensions.calls?.evidence?.topTools ?? [],
      skills: scorecard.dimensions.calls?.evidence?.skills ?? [],
      plugins: scorecard.dimensions.calls?.evidence?.plugins ?? [],
      flags: scorecard.flags.map((flag) => `${flag.dimension}: ${flag.message}`),
      reportPath: scorecard.reportPath ?? null,
      saved: result.saved?.dir ?? null,
    };
  }

  /** Compact, model-facing summary of a project audit. */
  summarizeProject(result) {
    const { scorecard } = result;
    return {
      ok: true,
      mode: 'project',
      runId: scorecard.runId,
      project: scorecard.subject.name,
      path: scorecard.subject.path,
      files: scorecard.subject.files,
      codeFiles: scorecard.subject.codeFiles,
      composite: scorecard.composite.score,
      grade: scorecard.composite.grade,
      evidence: scorecard.dimensions.evidence.score,
      effectiveness: scorecard.dimensions.effectiveness.score,
      counts: {
        rules: scorecard.totals.rules,
        skills: scorecard.totals.skills,
        agents: scorecard.totals.agents,
        hooks: scorecard.totals.hooks,
        workflows: scorecard.totals.workflows,
        contextDocs: scorecard.totals.contextDocs,
      },
      groups: scorecard.dimensions.effectiveness.evidence.groups,
      flags: scorecard.flags.map((flag) => `${flag.dimension}: ${flag.message}`),
      reportPath: scorecard.reportPath ?? null,
      saved: result.saved?.dir ?? null,
    };
  }

  /** Register the read-only JSON routes and the API-base index injection. */
  serve(webServer) {
    const base = this.config.routePath;
    const disposers = [];
    const json = (body) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${base}/latest`,
        resource: async () => {
          const scorecard = this.latestRun();
          return json(scorecard ? { empty: false, scorecard } : { empty: true });
        },
      }),
    );
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${base}/live`,
        resource: async () => json({ enabled: Boolean(this.live), sessions: this.liveSessions() }),
      }),
    );
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${base}/runs`,
        resource: async () => json({ runs: this.runs().slice(0, 50) }),
      }),
    );
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${base}/leaderboard`,
        resource: async () => json({ leaderboard: this.leaderboard() }),
      }),
    );
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${base}/comparisons`,
        resource: async () => json({ comparisons: this.comparisons() }),
      }),
    );
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${base}/harnesses`,
        resource: async () => json(this.harnessBoard()),
      }),
    );
    if (typeof webServer.tapIndex === 'function') {
      disposers.push(
        webServer.tapIndex((html) =>
          html.includes('__HARNESS_BENCH_API__')
            ? html
            : html.replace('</head>', `<script>window.__HARNESS_BENCH_API__=${JSON.stringify(base)}</script></head>`),
        ),
      );
    }
    return () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch {
          /* already disposed */
        }
      }
    };
  }
}

function safeExists(target) {
  try {
    return fs.existsSync(target);
  } catch {
    return false;
  }
}
