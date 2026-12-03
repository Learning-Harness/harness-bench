/**
 * One-click benchmark orchestration.
 *
 * A run is sequential across benchmarks (each benchmark already parallelises
 * its own trials), records every state transition, and stops at the first
 * truthful blocker instead of converting it into a score. A single active run
 * is enforced per Host process.
 */
import path from 'node:path';
import { BenchmarkRunStore } from './run-store.js';
import { benchmarkManifest, BENCHMARK_MANIFESTS, manifestIdentity, resolveTemplate } from './manifests.js';
import { cachePaths, provisionBenchmark } from './provision.js';
import { runPreflight } from './preflight.js';
import { collectSecretValues, redactDeep } from './redact.js';
import { harborRouteEnv } from './dsh-route.js';
import { slug, stamp } from '../util.js';

const BENCH_ORDER = BENCHMARK_MANIFESTS.map((item) => item.id);

export class BenchmarkRunner {
  constructor(config, { adapters, store, preflight = runPreflight, provision = provisionBenchmark, clock = () => new Date() } = {}) {
    this.config = config;
    this.adapters = new Map(adapters.map((adapter) => [adapter.id, adapter]));
    this.store = store;
    this.runStore = new BenchmarkRunStore(config.resultsDir);
    this.preflight = preflight;
    this.provision = provision;
    this.clock = clock;
    this.current = null;
    this.controller = null;
    this.secrets = collectSecretValues(process.env);
  }

  /** Latest persisted run, repaired if the process died mid-run. */
  latest() {
    const persisted = this.runStore.latest();
    if (persisted && persisted.state === 'running') {
      const repaired = {
        ...persisted,
        state: 'interrupted',
        finishedAt: persisted.finishedAt ?? this.clock().toISOString(),
        error: 'The Host process stopped while this run was active.',
        benchmarks: (persisted.benchmarks ?? []).map((item) =>
          ['pending', 'preflight', 'provisioning', 'running', 'collecting'].includes(item.status)
            ? { ...item, status: 'failed', reason: 'interrupted by Host shutdown', finishedAt: this.clock().toISOString() }
            : item,
        ),
      };
      this.runStore.save(repaired);
      return repaired;
    }
    return persisted;
  }

  status() {
    const current = this.current ?? this.latest();
    return {
      running: Boolean(this.current && ['preflight', 'provisioning', 'running', 'collecting'].includes(this.current.state)),
      run: current,
      adapters: BENCH_ORDER.map((id) => {
        const manifest = benchmarkManifest(id);
        return {
          id,
          name: manifest.name,
          version: manifest.version,
          support: manifest.support.state,
          reason: manifest.support.reason,
        };
      }),
    };
  }

  async start(input = {}) {
    if (this.current && ['preflight', 'provisioning', 'running', 'collecting'].includes(this.current.state)) {
      throw Object.assign(new Error('a benchmark run is already active'), { statusCode: 409 });
    }
    const scope = input.scope === 'smoke' ? 'smoke' : 'full';
    const includePreview = input.includePreview === true;
    const requested = Array.isArray(input.benchmarks) && input.benchmarks.length > 0 ? input.benchmarks : this.config.benchmark.selected;
    const ids = [];
    for (const id of requested) {
      if (!benchmarkManifest(id)) throw Object.assign(new Error(`unknown benchmark: ${id}`), { statusCode: 400 });
      if (!ids.includes(id)) ids.push(id);
    }
    if (ids.length === 0) throw Object.assign(new Error('no benchmark selected'), { statusCode: 400 });
    ids.sort((a, b) => BENCH_ORDER.indexOf(a) - BENCH_ORDER.indexOf(b));

    const runId = `bench-${stamp()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = this.clock().toISOString();
    const dshRoute = input.dshRoute ?? null;
    const routeEnv = harborRouteEnv(dshRoute, input.dshCredential);
    if (input.dshCredential) this.secrets = collectSecretValues(process.env, [...this.secrets, input.dshCredential]);
    const run = {
      runId,
      state: 'preflight',
      startedAt: now,
      finishedAt: null,
      scope,
      includePreview,
      model: dshRoute?.model ?? this.config.benchmark.model ?? null,
      provider: dshRoute?.provider ?? null,
      dshVersion: this.config.benchmark.agent?.dshVersion ?? null,
      note: 'Native benchmark values are preserved independently; no cross-benchmark composite is calculated.',
      benchmarks: ids.map((id) => {
        const manifest = benchmarkManifest(id);
        return {
          id,
          name: manifest.name,
          version: manifest.version,
          support: manifest.support.state,
          status: 'pending',
          startedAt: null,
          finishedAt: null,
          reason: null,
          command: null,
          jobDir: null,
          logPath: null,
          resultRunIds: [],
        };
      }),
    };
    this.current = run;
    this.controller = new AbortController();
    this.runStore.save(run);
    // Return immediately; the panel polls status. The promise is retained so
    // tests can await completion without changing the HTTP contract.
    this.done = this.execute(run, { dshRoute, routeEnv }).catch((error) => this.failRun(run, error));
    return { run: this.current, done: this.done };
  }

  async execute(run, { dshRoute = null, routeEnv = null } = {}) {
    const preflight = await this.preflight({
      config: this.config,
      benchmarkIds: run.benchmarks.map((item) => item.id),
      includePreview: run.includePreview,
      env: process.env,
      dshRoute,
    });
    this.runStore.savePreflight(run.runId, redactDeep(preflight, this.secrets));
    this.setRun(run, { state: 'provisioning' });

    for (const entry of run.benchmarks) {
      if (this.controller.signal.aborted) {
        this.update(run, entry, { status: 'cancelled', reason: 'cancelled before start', finishedAt: this.clock().toISOString() });
        continue;
      }
      const adapter = this.adapters.get(entry.id);
      const manifest = benchmarkManifest(entry.id);
      const checks = preflight.benchmarks[entry.id];
      if (!adapter) {
        this.update(run, entry, { status: 'blocked', reason: 'no adapter registered' });
        continue;
      }
      if (manifest.support.state === 'preview' && !run.includePreview) {
        this.update(run, entry, { status: 'blocked', reason: 'preview adapter is not enabled for this run' });
        continue;
      }
      if (checks?.status === 'blocked') {
        const reasons = checks.checks.filter((item) => item.status === 'blocked').map((item) => `${item.label}: ${item.detail}`);
        this.update(run, entry, { status: 'blocked', reason: reasons.join('; ') || manifest.support.reason });
        continue;
      }

      this.update(run, entry, { status: 'provisioning', startedAt: this.clock().toISOString() });
      const log = (line) => {
        const file = this.runStore.appendLog(run.runId, entry.id, line);
        entry.logPath = path.relative(path.dirname(this.runStore.dir(run.runId)), file);
        this.runStore.save(run);
      };
      let provisioned;
      try {
        provisioned = await this.provision({
          manifest,
          config: this.config,
          secrets: this.secrets,
          signal: this.controller.signal,
          onLine: log,
        });
      } catch (error) {
        this.update(run, entry, { status: 'failed', reason: `provisioning error: ${String(error?.message ?? error)}`, finishedAt: this.clock().toISOString() });
        continue;
      }
      if (provisioned.skipped) {
        this.update(run, entry, { status: 'blocked', reason: provisioned.blockers.join('; ') || 'provisioning disabled' });
        continue;
      }
      if (!provisioned.ok) {
        this.update(run, entry, { status: 'blocked', reason: `provisioning failed: ${provisioned.blockers.join('; ')}` });
        continue;
      }

      this.update(run, entry, { status: 'running' });
      let execution;
      try {
        const runSecrets = [...this.secrets, routeEnv?.credential].filter(Boolean);
        execution = await adapter.execute({
          config: this.config,
          runId: run.runId,
          scope: run.scope,
          signal: this.controller.signal,
          log,
          manifest,
          secrets: runSecrets,
          dshRoute,
          routeEnv,
        });
      } catch (error) {
        this.update(run, entry, { status: 'failed', reason: `runner error: ${String(error?.message ?? error)}`, finishedAt: this.clock().toISOString() });
        continue;
      }
      if (execution?.blocked) {
        this.update(run, entry, { status: 'blocked', reason: execution.blocked, command: execution.command ?? null, jobDir: execution.jobDir ?? null });
        continue;
      }
      if (execution?.timedOut) {
        this.update(run, entry, { status: 'failed', reason: `timed out after ${Math.round(this.config.benchmark.timeoutMs / 1000)}s`, command: execution.command ?? null, jobDir: execution.jobDir ?? null, finishedAt: this.clock().toISOString() });
        continue;
      }
      if (!execution?.ok) {
        this.update(run, entry, { status: 'failed', reason: `runner exited ${execution?.code ?? '?'}`, command: execution.command ?? null, jobDir: execution.jobDir ?? null, finishedAt: this.clock().toISOString() });
        continue;
      }

      this.update(run, entry, { status: 'collecting', command: execution.command ?? null, jobDir: execution.jobDir ?? null });
      try {
        const results = await adapter.collect({ jobDir: execution.jobDir, runId: run.runId, config: this.config, execution, routeEnv });
        if (!Array.isArray(results) || results.length === 0) throw new Error('adapter produced no result');
        const savedIds = [];
        for (const result of results) {
          const localId = `${run.runId}-${entry.id}${result.track ? `-${result.track}` : ''}`;
          const scorecard = {
            ...result,
            runId: localId,
            externalRunId: result.runId,
            sourceRunId: run.runId,
            sourceJobDir: execution.jobDir,
            importedAt: this.clock().toISOString(),
          };
          const saved = this.store.saveBenchmarkResult(scorecard);
          savedIds.push(scorecard.runId);
          log(`normalized ${scorecard.benchmark}${scorecard.track ? `/${scorecard.track}` : ''}: ${saved.scorecardPath}`);
        }
        this.update(run, entry, {
          status: 'scored',
          resultRunIds: savedIds,
          reason: results.some((item) => !item.coverage.complete) ? 'partial coverage; see the criteria table' : null,
          finishedAt: this.clock().toISOString(),
        });
      } catch (error) {
        this.update(run, entry, { status: 'failed', reason: `result collection failed: ${String(error?.message ?? error)}`, finishedAt: this.clock().toISOString() });
      }
    }

    const aborted = this.controller.signal.aborted;
    const counts = countRun(run);
    // A run whose adapters truthfully blocked still completed its job; only an
    // infrastructure failure with no scored result makes the run itself failed.
    const finalState = aborted ? 'cancelled' : counts.failed > 0 && counts.scored === 0 ? 'failed' : 'completed';
    this.setRun(run, { state: finalState, finishedAt: this.clock().toISOString() });
    this.controller = null;
    return this.current;
  }

  cancel() {
    if (!this.current || !this.controller) return { cancelled: false, state: this.current?.state ?? 'idle' };
    this.controller.abort();
    this.setRun(this.current, { cancelRequested: true, state: 'cancelling' });
    return { cancelled: true, runId: this.current.runId };
  }

  setRun(run, patch) {
    Object.assign(run, patch);
    this.runStore.save(run);
    return run;
  }

  update(run, entry, patch) {
    Object.assign(entry, patch);
    this.runStore.save(run);
    return entry;
  }

  failRun(run, error) {
    this.setRun(run, {
      state: 'failed',
      finishedAt: this.clock().toISOString(),
      error: String(error?.message ?? error),
    });
    this.controller = null;
    return run;
  }
}

export function countRun(run) {
  const counts = { scored: 0, blocked: 0, failed: 0, cancelled: 0, skipped: 0, pending: 0 };
  for (const item of run.benchmarks ?? []) {
    if (counts[item.status] !== undefined) counts[item.status] += 1;
    else counts.pending += 1;
  }
  return counts;
}

/** Resolve the command template for display without executing it. */
export function previewCommand(manifest, config) {
  try {
    const paths = cachePaths(config, manifest.id);
    return resolveTemplate(manifest.command, {
      cache: paths.root,
      jobs: paths.jobs,
      agent: 'dsh_agent:DshAgent',
      model: config.benchmark.model,
      concurrency: String(config.benchmark.trialConcurrency ?? 2),
      trials: String(config.benchmark.trials?.[manifest.id] ?? manifest.trials ?? 1),
      job: `${slug(manifest.id)}-preview`,
      sandboxAgentDir: path.join(config.dataDir, 'sandbox', 'harbor'),
      repo: paths.repo,
      modelHost: 'api.deepseek.com',
      labTask: '<task>',
    });
  } catch {
    return null;
  }
}
