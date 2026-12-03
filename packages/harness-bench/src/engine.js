/**
 * Bench engine: orchestrates read → normalize → classify → score → store,
 * and serves the small read-only JSON surface the Web panel uses.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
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
import { sha256, slug, stamp } from './util.js';
import { evaluateInspiredCriteria } from './benchmarks/inspired-criteria.js';
import { benchmarkCriteriaView, normalizeBenchmarkResult } from './benchmarks/catalog.js';
import { benchmarkAdapters } from './benchmarks/adapters/index.js';
import { BenchmarkRunner } from './benchmarks/orchestrator.js';
import { runPreflight } from './benchmarks/preflight.js';
import { createCostMeterPricing } from './cost-meter-pricing.js';
import { discoverDshRoute, resolveDshCredential } from './benchmarks/dsh-route.js';

export class BenchEngine {
  constructor(config, { dsh = null } = {}) {
    this.config = config;
    this.dsh = dsh;
    this.costPricing = createCostMeterPricing({ overrides: config.prices });
    this.costQuotes = new Map();
    this.store = new Store(config.resultsDir);
    /** LiveMonitor while the plugin runs inside a DSH Host; null in tests and CLI use. */
    this.live = null;
    /** One-click benchmark runner: preflight → provision → official runner → normalize. */
    this.benchmarkRunner = new BenchmarkRunner(config, { adapters: benchmarkAdapters(), store: this.store });
    /** Same-origin write capability for the panel's Run buttons. */
    this.runToken = randomBytes(24).toString('hex');
    this.preflightCache = { at: 0, key: '', value: null };
  }

  quoteRun(run) {
    const totals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 };
    const grouped = new Map();
    for (const step of run.steps ?? []) {
      if (!step.provider || !step.model) continue;
      const key = `${step.provider}\u0000${step.model}\u0000${Number.isFinite(step.at) ? step.at : 'unknown'}`;
      const entry = grouped.get(key) ?? { provider: step.provider, model: step.model, atMs: Number.isFinite(step.at) ? step.at : Date.now(), usage: { ...totals } };
      for (const bucket of Object.keys(totals)) entry.usage[bucket] += Math.max(0, Math.trunc(step.usage?.[bucket] ?? 0));
      grouped.set(key, entry);
    }
    const priced = [...grouped.values()].map((entry) => this.costPricing.priceFor(entry)).filter(Boolean);
    if (priced.length !== grouped.size || priced.length === 0) return null;
    const total = priced.reduce((sum, quote) => sum + quote.total, 0);
    const breakdown = Object.fromEntries(Object.keys(totals).map((bucket) => [bucket, priced.reduce((sum, quote) => sum + (quote.breakdown?.[bucket] ?? 0), 0)]));
    const providers = [...new Set(priced.map((quote) => quote.provider))];
    const models = [...new Set(priced.map((quote) => quote.model))];
    return { total, breakdown, currency: 'USD', source: 'dsh-cost-meter-core', basis: 'bundled-price-catalog-estimate', provider: providers.join(', '), model: models.join(', '), pricedSteps: priced.length };
  }

  /** Live sessions and their turn-end scorecards (empty when not running live). */
  liveSessions() {
    return this.live ? this.live.list() : [];
  }

  suites() {
    return listSuites(this.config.dataDir);
  }

  /** The criterion-first map used by native benchmark integrations. */
  benchmarkCriteria() {
    return benchmarkCriteriaView();
  }

  /** Import a normalized result emitted by an official benchmark runner. */
  importBenchmarkResult(input = {}) {
    if (typeof input.source !== 'string' || !input.source.trim()) throw new Error('source must be an absolute path to a normalized benchmark result JSON');
    const source = path.resolve(input.source.trim());
    const stat = fs.statSync(source);
    if (!stat.isFile()) throw new Error(`benchmark result source is not a file: ${source}`);
    if (stat.size > this.config.maxSourceBytes) throw new Error(`benchmark result is too large (${stat.size} bytes; limit ${this.config.maxSourceBytes})`);
    const text = fs.readFileSync(source, 'utf8');
    let raw;
    try {
      raw = JSON.parse(text);
    } catch (error) {
      throw new Error(`invalid benchmark result JSON: ${error?.message ?? error}`);
    }
    const normalized = normalizeBenchmarkResult(raw);
    const externalRunId = normalized.runId;
    const runId = this.nextRunId({ harness: { name: `benchmark-${normalized.benchmarkId}` } }, '-native');
    const scorecard = {
      ...normalized,
      runId,
      externalRunId,
      sourceFile: source,
      sourceSha256: sha256(text),
      saved: input.save !== false,
    };
    const saved = input.save === false ? null : this.store.saveBenchmarkResult(scorecard);
    return { scorecard, saved };
  }

  /** Current/latest one-click run, adapters and per-benchmark support. */
  benchmarkStatus() {
    return this.benchmarkRunner.status();
  }

  async activeDshRoute() {
    return discoverDshRoute({ live: this.live, settings: this.dsh?.settings, credentials: this.dsh?.credentials });
  }

  /** Start one run in the background. Returns the initial manifest immediately. */
  async startBenchmarkRun(input = {}) {
    if (!this.config.benchmark.enabled) throw Object.assign(new Error('official benchmark runner is disabled in core mode'), { statusCode: 409 });
    const dshRoute = await this.activeDshRoute();
    const dshCredential = await resolveDshCredential(dshRoute, this.dsh?.credentials);
    if (dshRoute?.provider) dshRoute.credentialAvailable = Boolean(dshCredential);
    return this.benchmarkRunner.start({
      benchmarks: input.benchmarks,
      scope: input.scope,
      includePreview: input.includePreview === true,
      dshRoute,
      dshCredential,
    });
  }

  cancelBenchmarkRun() {
    return this.benchmarkRunner.cancel();
  }

  /**
   * Preflight for the panel. Results are cached briefly because the checks run
   * Docker, git and network probes; an explicit refresh bypasses the cache.
   */
  async benchmarkPreflight({ refresh = false, includePreview } = {}) {
    const ids = this.config.benchmark.enabled ? (this.config.benchmark.selected ?? []) : [];
    const route = await this.activeDshRoute();
    const key = `${ids.join(',')}|${includePreview === true}|${route.provider ?? ''}|${route.model ?? ''}|${route.credentialRef ?? ''}|${route.configured}`;
    const now = Date.now();
    if (!refresh && this.preflightCache.value && this.preflightCache.key === key && now - this.preflightCache.at < 30_000) {
      return { ...this.preflightCache.value, cached: true };
    }
    if (!this.config.benchmark.enabled) {
      const value = { enabled: false, ready: false, checkedAt: new Date().toISOString(), shared: [], sharedBlockers: [], benchmarks: {} };
      this.preflightCache = { at: now, key, value };
      return value;
    }
    const value = await runPreflight({
      config: this.config,
      benchmarkIds: ids,
      includePreview: includePreview === true || this.config.benchmark.includePreview,
      env: process.env,
      dshRoute: route,
    });
    this.preflightCache = { at: now, key, value };
    return value;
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
    const price = this.quoteRun(run);
    if (price) {
      this.costQuotes.set(runId, price);
      while (this.costQuotes.size > 200) this.costQuotes.delete(this.costQuotes.keys().next().value);
    }
    const scorecard = buildScorecard(run, { config: this.config, price, task, runId, outcome });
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

  latestRun() {
    return this.store.latestRun();
  }

  latestCostQuote(sessionId) {
    if (typeof sessionId !== 'string' || !sessionId) return null;
    const latest = this.live?.get?.(sessionId);
    return latest?.totals?.costQuote ?? null;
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
        resource: async () => json({ enabled: Boolean(this.live), sessions: this.liveSessions().map((row) => ({ ...row, costQuote: this.latestCostQuote(row.sessionId) })) }),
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
        path: `${base}/benchmark-criteria`,
        resource: async () => json({ criteria: this.benchmarkCriteria() }),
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
        path: `${base}/benchmark-latest`,
        resource: async () => {
          const scorecards = this.store.latestBenchmarkResults();
          return json(scorecards.length ? { empty: false, scorecards } : { empty: true, scorecards: [] });
        },
      }),
    );
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${base}/benchmark-preflight`,
        resource: async (request) => {
          const url = new URL(request.url);
          const refresh = url.searchParams.get('refresh') === '1';
          const includePreview = url.searchParams.get('preview') === '1';
          try {
            const preflight = await this.benchmarkPreflight({ refresh, includePreview });
            return json(preflight);
          } catch (error) {
            return new Response(JSON.stringify({ error: String(error?.message ?? error) }), {
              status: 500,
              headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
            });
          }
        },
      }),
    );

    // One handler owns GET (status) and POST (start) so the route table keeps
    // one owner for the path. Writes require the per-process capability token
    // injected into the page; reads are unauthenticated like the other routes.
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${base}/benchmark-run`,
        handler: async (req, res) => {
          if (req.method === 'GET' || req.method === 'HEAD') {
            const body = JSON.stringify(this.benchmarkStatus());
            res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
            res.end(req.method === 'HEAD' ? undefined : body);
            return;
          }
          if (req.method !== 'POST') {
            res.writeHead(405, { allow: 'GET, HEAD, POST' });
            res.end();
            return;
          }
          const denied = authorizeWrite(req, this.runToken);
          if (denied) {
            res.writeHead(denied === 413 ? 413 : denied === 415 ? 415 : 403, { 'content-type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: denied === 413 ? 'request body is too large' : denied === 415 ? 'content-type must be application/json' : 'write not authorized' }));
            return;
          }
          try {
            const body = await readJsonBody(req, 16 * 1024);
            const started = await this.startBenchmarkRun(body ?? {});
            res.writeHead(202, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
            res.end(JSON.stringify({ accepted: true, run: started.run }));
          } catch (error) {
            const status = Number(error?.statusCode) || 400;
            res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: String(error?.message ?? error) }));
          }
        },
      }),
    );

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: `${base}/benchmark-run/cancel`,
        handler: async (req, res) => {
          if (req.method !== 'POST') {
            res.writeHead(405, { allow: 'POST' });
            res.end();
            return;
          }
          const denied = authorizeWrite(req, this.runToken);
          if (denied) {
            res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: 'write not authorized' }));
            return;
          }
          const result = this.cancelBenchmarkRun();
          res.writeHead(result.cancelled ? 202 : 409, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          res.end(JSON.stringify(result));
        },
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
        webServer.tapIndex((html) => {
          const scripts = [];
          if (!html.includes('__HARNESS_BENCH_API__')) scripts.push(`<script>window.__HARNESS_BENCH_API__=${JSON.stringify(base)}</script>`);
          if (!html.includes('__HARNESS_BENCH_TOKEN__')) scripts.push(`<script>window.__HARNESS_BENCH_TOKEN__=${JSON.stringify(this.runToken)}</script>`);
          if (scripts.length === 0) return html;
          return html.replace('</head>', `${scripts.join('')}</head>`);
        }),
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

/**
 * Guard the panel's write endpoints.
 *
 * The per-process token is injected only into the served index, so another
 * loopback page cannot guess it; the Origin/Sec-Fetch-Site checks reject a
 * cross-site form post even if a token ever leaks into a shared context.
 * @returns {null|403|413|415} null when allowed, else the response status.
 */
function authorizeWrite(req, token) {
  const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
  if (!contentType.startsWith('application/json')) return 415;
  const supplied = req.headers['x-harness-bench-token'];
  if (typeof supplied !== 'string' || supplied.length !== token.length) return 403;
  let equal = false;
  try {
    equal = timingSafeEqual(Buffer.from(supplied, 'utf8'), Buffer.from(token, 'utf8'));
  } catch {
    equal = false;
  }
  if (!equal) return 403;
  const site = String(req.headers['sec-fetch-site'] ?? '').toLowerCase();
  if (site && site !== 'same-origin' && site !== 'none') return 403;
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin) {
    try {
      if (new URL(origin).host !== req.headers.host) return 403;
    } catch {
      return 403;
    }
  }
  return null;
}

function readJsonBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        const error = new Error('request body is too large');
        error.statusCode = 413;
        reject(error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (size === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('body must be a JSON object');
        resolve(parsed);
      } catch (error) {
        const invalid = new Error(`invalid JSON body: ${String(error?.message ?? error)}`);
        invalid.statusCode = 400;
        reject(invalid);
      }
    });
    req.on('error', reject);
  });
}
