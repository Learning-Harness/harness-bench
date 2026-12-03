/**
 * Benchmark orchestration tests. Run with:
 *   node test/benchmarks.mjs
 *
 * These tests exercise the contract, not the external benchmarks: Harbor jobs
 * are fixtures, the preflight probes are injected, and the adapter is a fake.
 * A passing test proves normalization and honest failure handling; it does not
 * prove that a real Docker/Modal run scores a task.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveConfig } from '../src/config.js';
import { BENCHMARKS, normalizeBenchmarkResult } from '../src/benchmarks/catalog.js';
import { BENCHMARK_MANIFESTS, benchmarkManifest } from '../src/benchmarks/manifests.js';
import { groupTrials, readHarborJob } from '../src/benchmarks/adapters/harbor-result.js';
import { createTerminalBenchAdapter } from '../src/benchmarks/adapters/terminal-bench.js';
import { createJobBenchAdapter, createSweBenchAdapter } from '../src/benchmarks/adapters/gated.js';
import { runPreflight } from '../src/benchmarks/preflight.js';
import { provisionBenchmark, cachePaths } from '../src/benchmarks/provision.js';
import { BenchmarkRunner } from '../src/benchmarks/orchestrator.js';
import { collectSecretValues, redact } from '../src/benchmarks/redact.js';

const packageRoot = path.resolve(import.meta.dirname, '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-bench-test-'));
let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}\n${error?.stack ?? error}`);
  }
}
async function testAsync(name, fn) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}\n${error?.stack ?? error}`);
  }
}

function trial(task, reward, index, extra = {}) {
  return {
    id: `${task}-${index}`,
    task_name: task,
    trial_name: `${task}__${index}`,
    verifier_result: { rewards: { reward } },
    exception_info: null,
    ...extra,
  };
}

function harborJob(dir, { tasks = ['alpha', 'beta', 'gamma'], rewards = [1, 1, 0], passAt5 = 0.6667 } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const trials = [];
  for (const [index, task] of tasks.entries()) {
    for (let attempt = 0; attempt < 5; attempt += 1) trials.push(trial(task, attempt === 0 ? rewards[index] : 0, attempt));
  }
  const job = {
    schema_version: 1,
    id: '00000000-0000-0000-0000-000000000001',
    started_at: '2026-12-01T00:00:00Z',
    finished_at: '2026-12-01T01:00:00Z',
    n_total_trials: trials.length,
    stats: { evals: { 'dsh__deepseek-chat__tb': { pass_at_k: { 5: passAt5 } } } },
    trial_results: trials,
  };
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(job));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ datasets: [{ name: 'terminal-bench-2-1' }] }));
  return job;
}

test('every manifest has a catalog entry and the core metrics are declared', () => {
  for (const manifest of BENCHMARK_MANIFESTS) {
    const catalog = BENCHMARKS.find((item) => item.id === manifest.id);
    assert.ok(catalog, `catalog entry for ${manifest.id}`);
    const ids = new Set(catalog.measures.map((item) => item.id));
    const required = catalog.coreMetricIdsByTrack ? Object.values(catalog.coreMetricIdsByTrack).flat() : catalog.coreMetricIds;
    for (const id of required) assert.ok(ids.has(id), `required metric ${id} declared for ${manifest.id}`);
    if (manifest.id === 'workbuddy-bench-v1') {
      assert.deepEqual(Object.keys(catalog.coreMetricIdsByTrack), ['code', 'web', 'office', 'security']);
    }
    assert.ok(!ids.has('task_coverage'), 'coverage stays in coverage, not a metric');
  }
});

test('normalizer preserves native metrics and rejects a missing core metric', () => {
  const base = {
    schemaVersion: 1,
    benchmarkId: 'terminal-bench-2.1',
    version: '2.1',
    datasetRevision: 'pin',
    split: 'full',
    runId: 'external',
    runner: { name: 'Harbor', version: '0.27.0' },
    evaluator: { name: 'verifier', version: '2.1' },
    harness: { name: 'DSH', version: '0.2.2-rc.5' },
    model: { name: 'deepseek-chat', version: null },
    scope: { name: 'one task', fullBenchmark: false, officialTotalTasks: 89 },
    coverage: { expectedTasks: 1, scoredTasks: 1, unscoredTasks: 0 },
    metrics: [{ id: 'accuracy', value: 100, status: 'scored', numerator: 1, denominator: 1 }],
    tasks: [{ id: 'alpha', status: 'scored' }],
  };
  const normalized = normalizeBenchmarkResult(base);
  assert.equal(normalized.metrics[0].value, 100);
  assert.equal(normalized.coverage.complete, false);
  assert.throws(() => normalizeBenchmarkResult({ ...base, metrics: [] }), /at least one metric/);
  const partialCore = normalizeBenchmarkResult({ ...base, metrics: [{ id: 'accuracy', status: 'unscored', value: null }] });
  assert.equal(partialCore.coverage.complete, false);
  assert.equal(partialCore.metrics[0].value, null);
  assert.throws(() => normalizeBenchmarkResult({ ...base, coverage: { expectedTasks: 2, scoredTasks: 1, unscoredTasks: 1 }, tasks: [{ id: 'alpha', status: 'scored' }] }), /one task record/);
});

test('Harbor job reader groups trials and computes pass@k without inventing score', () => {
  const dir = path.join(work, 'job-parser');
  harborJob(dir);
  const job = readHarborJob(dir);
  const groups = groupTrials(job.trials);
  assert.equal(groups.length, 3);
  assert.deepEqual(groups.map((item) => item.successes), [1, 1, 0]);
  assert.ok(groups.every((item) => item.status === 'scored'));
  const unscoredDir = path.join(work, 'job-unscored');
  fs.mkdirSync(unscoredDir, { recursive: true });
  fs.writeFileSync(
    path.join(unscoredDir, 'results.json'),
    JSON.stringify({ trial_results: [{ task_name: 'alpha', verifier_result: null, exception_info: { exception_type: 'TimeoutError', exception_message: 'x' } }] }),
  );
  const unscored = readHarborJob(unscoredDir);
  assert.equal(groupTrials(unscored.trials)[0].status, 'failed');
});

await testAsync('Terminal-Bench adapter normalizes a Harbor job and marks observed scope partial', async () => {
  const dir = path.join(work, 'job-tb');
  harborJob(dir);
  const config = resolveConfig({ resultsDir: path.join(work, 'runs-tb'), dataDir: packageRoot, benchmark: { model: 'deepseek/deepseek-chat' } }, packageRoot);
  const adapter = createTerminalBenchAdapter();
  const [result] = await adapter.collect({ jobDir: dir, runId: 'bench-x', config });
  assert.equal(result.benchmarkId, 'terminal-bench-2.1');
  assert.equal(result.metrics.find((item) => item.id === 'accuracy').value, 66.67);
  assert.equal(result.metrics.find((item) => item.id === 'pass_at_5').value, 0.6667);
  assert.equal(result.coverage.scoredTasks, 3);
  assert.equal(result.coverage.complete, false);
  assert.equal(result.scope.fullBenchmark, false);
  assert.equal(result.tasks.length, 3);
});

await testAsync('JobBench adapter constructs the official Harbor custom-agent route', async () => {
  const config = resolveConfig({
    resultsDir: path.join(work, 'runs-jobbench-command'),
    dataDir: packageRoot,
    benchmark: { model: 'deepseek/deepseek-chat', cacheDir: path.join(work, 'cache-jobbench-command') },
  }, packageRoot);
  let invocation;
  const adapter = createJobBenchAdapter();
  const result = await adapter.execute({
    config,
    runId: 'test-run',
    scope: 'smoke',
    run: async (command, args, options) => {
      invocation = { command, args, options };
      return { ok: true, code: 0, timedOut: false, aborted: false, durationMs: 1, stdout: '', stderr: '' };
    },
  });
  const script = invocation.args.join(' ');
  assert.equal(invocation.command, 'bash');
  assert.match(script, /\.\/harbor\/eval\.sh --split main/);
  assert.match(script, /-a 'dsh_agent:DshAgent'/);
  assert.match(script, /-m 'deepseek\/deepseek-chat'/);
  assert.match(script, /--ae "DEEPSEEK_API_KEY=\$DEEPSEEK_API_KEY"/);
  assert.match(script, /--ve "JUDGE_API_KEY=\$JUDGE_API_KEY"/);
  assert.match(script, /-l 2/);
  assert.ok(!result.command.includes('DEEPSEEK_API_KEY='), 'command metadata never embeds the model key');
});

await testAsync('SWE-bench Pro adapter runs locked DSH and official patch replay phases', async () => {
  const config = resolveConfig({
    resultsDir: path.join(work, 'runs-swe-command'),
    dataDir: packageRoot,
    benchmark: { model: 'deepseek/deepseek-chat', cacheDir: path.join(work, 'cache-swe-command') },
  }, packageRoot);
  const oldKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = 'sk-test-swe-never-used';
  const calls = [];
  try {
    const adapter = createSweBenchAdapter();
    const result = await adapter.execute({
      config,
      runId: 'test-swe-run',
      scope: 'smoke',
      secrets: [process.env.DEEPSEEK_API_KEY],
      run: async (command, args, options) => {
        calls.push({ command, args, options });
        return { ok: true, code: 0, timedOut: false, aborted: false, durationMs: 1, stdout: '', stderr: '' };
      },
    });
    assert.equal(calls.length, 2);
    assert.ok(calls.every((call) => call.command === 'uvx'));
    assert.ok(calls[0].args.includes('DEEPSEEK_API_KEY=sk-test-swe-never-used'));
    assert.ok(calls[0].args.includes('HB_CAPTURE_PATCH=1'));
    assert.ok(calls[0].args.includes('api.deepseek.com'));
    assert.ok(calls[0].args.includes('1'), 'smoke mode limits the agent phase to one task');
    assert.ok(calls[1].args.some((arg) => arg.startsWith('source_job=')));
    assert.match(calls[1].args.join(' '), /patch_replay:PatchReplayAgent/);
    assert.ok(!result.command.includes('sk-test-swe-never-used'));
  } finally {
    if (oldKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = oldKey;
  }
});

await testAsync('WorkBuddy adapter runs four official track jobs and keeps their results separate', async () => {
  const config = resolveConfig({
    resultsDir: path.join(work, 'runs-workbuddy-adapter'),
    dataDir: packageRoot,
    benchmark: { model: 'deepseek/deepseek-chat', cacheDir: path.join(work, 'cache-workbuddy-adapter') },
  }, packageRoot);
  const manifest = benchmarkManifest('workbuddy-bench-v1');
  const paths = cachePaths(config, manifest.id);
  for (const track of ['code', 'web', 'office', 'sec']) {
    fs.mkdirSync(path.join(paths.repo, 'datasets', `wb-bench-${track}-v1.0`, 'tasks', 'task-001'), { recursive: true });
  }
  const adapter = (await import('../src/benchmarks/adapters/gated.js')).createWorkBuddyAdapter();
  const calls = [];
  const execution = await adapter.execute({
    config,
    runId: 'wb-smoke-fixture',
    scope: 'smoke',
    run: async (_command, args) => {
      calls.push(args.join(' '));
      const jobSlug = /hb-wb-smoke-fixture-(?:code|web|office|sec)/.exec(args.join(' '))[0];
      const configFile = path.join(paths.repo, 'configs/jobs', `${jobSlug}.yaml`);
      const yaml = fs.readFileSync(configFile, 'utf8');
      const resultsDir = JSON.parse(/^jobs_dir:\s*(.+)$/m.exec(yaml)[1]);
      const jobDir = path.join(resultsDir, 'job-1');
      harborJob(jobDir, { tasks: ['task-001'], rewards: [0.5], passAt5: 0.5 });
      return { ok: true, code: 0, timedOut: false, aborted: false, durationMs: 1, stdout: '', stderr: '' };
    },
  });
  assert.equal(execution.ok, true);
  assert.equal(execution.workbuddyTracks.length, 4);
  assert.equal(calls.length, 4);
  const results = await adapter.collect({ jobDir: execution.jobDir, runId: 'wb-smoke-fixture', config, execution });
  assert.deepEqual(results.map((result) => result.track), ['code', 'web', 'office', 'security']);
  assert.ok(results.every((result) => result.coverage.scoredTasks === 1));
});

async function fakeExec(overrides = {}) {
  const ok = { ok: true, code: 0, stdout: '', stderr: '', timedOut: false };
  return async (command, args) => {
    const key = `${command} ${args.join(' ')}`;
    for (const [prefix, value] of Object.entries(overrides)) if (key.startsWith(prefix)) return { ...ok, ...value };
    if (command === 'docker') return { ...ok, stdout: '29.4.3' };
    if (command === 'git' && args[0] === '--version') return { ...ok, stdout: 'git version 2.54.0' };
    if (command === 'git') return ok;
    if (command === 'uv') return { ...ok, stdout: 'uv 0.1.0' };
    if (command === 'bash') return { ...ok, stdout: 'ok' };
    if (command === 'harbor') return { ...ok, stdout: '0.27.0' };
    return ok;
  };
}

await testAsync('preflight blocks preview adapters and accepts a ready one', async () => {
  const config = resolveConfig(
    {
      resultsDir: path.join(work, 'runs-pre'),
      dataDir: packageRoot,
      benchmark: { model: 'deepseek/deepseek-chat', cacheDir: path.join(work, 'cache-pre') },
    },
    packageRoot,
  );
  const env = { DEEPSEEK_API_KEY: 'sk-test-value-should-never-appear', PATH: process.env.PATH };
  const ready = await runPreflight({
    config,
    benchmarkIds: ['terminal-bench-2.1', 'harvey-lab'],
    includePreview: false,
    env,
    exec: await fakeExec(),
    probeNetwork: async () => ({ ok: true, status: 200 }),
  });
  assert.equal(ready.benchmarks['terminal-bench-2.1'].status, 'ok');
  assert.equal(ready.benchmarks['harvey-lab'].status, 'blocked');
  assert.ok(!JSON.stringify(ready).includes('sk-test-value-should-never-appear'));
  const blocked = await runPreflight({
    config,
    benchmarkIds: ['terminal-bench-2.1'],
    includePreview: false,
    env,
    exec: await fakeExec({ 'docker info': { ok: false, code: 1, stderr: 'daemon not running' } }),
    probeNetwork: async () => ({ ok: true, status: 200 }),
  });
  assert.equal(blocked.benchmarks['terminal-bench-2.1'].status, 'blocked');
  assert.ok(blocked.benchmarks['terminal-bench-2.1'].blockers.includes('docker'));
});

await testAsync('provision installs the Harbor runner for Hub datasets', async () => {
  const config = resolveConfig({
    resultsDir: path.join(work, 'runs-provision-hub'),
    dataDir: packageRoot,
    benchmark: { allowInstall: true, model: 'deepseek/deepseek-chat', cacheDir: path.join(work, 'cache-provision-hub') },
  }, packageRoot);
  const calls = [];
  const provisioned = await provisionBenchmark({
    manifest: benchmarkManifest('terminal-bench-2.1'),
    config,
    run: async (command, args) => {
      calls.push([command, ...args]);
      return { ok: true, code: 0, stdout: 'ok', stderr: '' };
    },
  });
  assert.equal(provisioned.ok, true);
  assert.ok(calls.some((call) => call.join(' ') === 'uv tool install harbor==0.27.0'));
});

await testAsync('provision registers WorkBuddy DSH track configs without writing secrets', async () => {
  const config = resolveConfig({
    resultsDir: path.join(work, 'runs-workbuddy-config'),
    dataDir: packageRoot,
    benchmark: { allowInstall: true, model: 'deepseek/deepseek-chat', cacheDir: path.join(work, 'cache-workbuddy-config') },
  }, packageRoot);
  const manifest = benchmarkManifest('workbuddy-bench-v1');
  const paths = cachePaths(config, manifest.id);
  fs.mkdirSync(path.join(paths.repo, '.git'), { recursive: true });
  fs.mkdirSync(paths.dataset, { recursive: true });
  fs.writeFileSync(path.join(paths.dataset, '.ready.json'), JSON.stringify({ revision: manifest.dataset.revision, path: paths.dataset }));
  const provisioned = await provisionBenchmark({
    manifest,
    config,
    gitHead: async () => 'a4ef69ca0615a40b442c8f162361ab504b51bc4f',
    run: async () => ({ ok: true, code: 0, stdout: '', stderr: '' }),
  });
  assert.equal(provisioned.ok, true, JSON.stringify(provisioned.blockers));
  const harness = fs.readFileSync(path.join(paths.repo, 'configs/harnesses/harness-bench-dsh/_defaults.yaml'), 'utf8');
  const model = fs.readFileSync(path.join(paths.repo, 'configs/models/deepseek/harness-bench.yaml'), 'utf8');
  const job = fs.readFileSync(path.join(paths.repo, 'configs/jobs/harness-bench-code.yaml'), 'utf8');
  assert.match(harness, /dsh_agent:DshAgent/);
  assert.match(model, /backend_key_env: DEEPSEEK_API_KEY/);
  assert.match(job, /datasets\/wb-bench-code-v1\.0\/tasks/);
  assert.ok(!harness.includes('sk-') && !model.includes('sk-') && !job.includes('sk-'));
});

await testAsync('provision preserves an unexpected cache directory', async () => {
  const config = resolveConfig({
    resultsDir: path.join(work, 'runs-provision-safety'),
    dataDir: packageRoot,
    benchmark: { model: 'deepseek/deepseek-chat', cacheDir: path.join(work, 'cache-provision-safety') },
  }, packageRoot);
  const paths = cachePaths(config, 'swe-bench-pro-v2');
  fs.mkdirSync(paths.repo, { recursive: true });
  const sentinel = path.join(paths.repo, 'keep.txt');
  fs.writeFileSync(sentinel, 'user data');
  const provisioned = await provisionBenchmark({
    manifest: benchmarkManifest('swe-bench-pro-v2'),
    config,
    run: async () => ({ ok: true, code: 0, stdout: '', stderr: '' }),
  });
  assert.equal(provisioned.ok, false);
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'user data');
});

await testAsync('provision reuses the pinned runner checkout on later runs', async () => {
  const config = resolveConfig({
    resultsDir: path.join(work, 'runs-provision-repeat'),
    dataDir: packageRoot,
    benchmark: { allowInstall: true, model: 'deepseek/deepseek-chat', cacheDir: path.join(work, 'cache-provision-repeat') },
  }, packageRoot);
  const manifest = benchmarkManifest('workbuddy-bench-v1');
  const paths = cachePaths(config, manifest.id);
  let clones = 0;
  const run = async (command, args) => {
    if (command === 'git' && args[0] === '-c' && args.includes('clone')) {
      clones += 1;
      fs.mkdirSync(path.join(paths.repo, '.git'), { recursive: true });
    }
    if (command === 'git' && args.includes('rev-parse')) {
      return { ok: true, code: 0, stdout: 'a4ef69ca0615a40b442c8f162361ab504b51bc4f', stderr: '' };
    }
    return { ok: true, code: 0, stdout: '', stderr: '' };
  };
  const gitHead = async () => 'a4ef69ca0615a40b442c8f162361ab504b51bc4f';
  const first = await provisionBenchmark({ manifest, config, run, gitHead });
  const second = await provisionBenchmark({ manifest, config, run, gitHead });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.equal(clones, 1, 'a cached runner is not cloned again');
});

function normalizedFixture(overrides = {}) {
  return normalizeBenchmarkResult({
    schemaVersion: 1,
    benchmarkId: 'terminal-bench-2.1',
    version: '2.1',
    datasetRevision: 'test-pin',
    split: 'full',
    runId: 'external-fixture',
    runner: { name: 'Harbor', version: '0.27.0' },
    evaluator: { name: 'verifier', version: '2.1' },
    harness: { name: 'DSH', version: '0.2.2-rc.5' },
    model: { name: 'deepseek-chat', version: null },
    scope: { name: 'fixture', fullBenchmark: false, officialTotalTasks: 89 },
    coverage: { expectedTasks: 1, scoredTasks: 1, unscoredTasks: 0 },
    metrics: [{ id: 'accuracy', value: 100, status: 'scored', numerator: 1, denominator: 1 }],
    tasks: [{ id: 'alpha', status: 'scored' }],
    ...overrides,
  });
}

await testAsync('orchestrator saves a scored run and never saves a blocked one', async () => {
  const resultsDir = path.join(work, 'runs-orch');
  const config = resolveConfig({ resultsDir, dataDir: packageRoot, benchmark: { model: 'deepseek/deepseek-chat', selected: ['terminal-bench-2.1'] } }, packageRoot);
  const preflightOk = async () => ({
    checkedAt: new Date().toISOString(),
    shared: [],
    benchmarks: { 'terminal-bench-2.1': { status: 'ok', checks: [], blockers: [], warnings: [] } },
    ready: true,
  });
  const adapter = {
    id: 'terminal-bench-2.1',
    manifest: benchmarkManifest('terminal-bench-2.1'),
    async execute() {
      return { ok: true, jobDir: '/tmp/fake-job', command: 'harbor run', durationMs: 1 };
    },
    async collect() {
      return [normalizedFixture()];
    },
  };
  const runner = new BenchmarkRunner(config, {
    adapters: [adapter],
    store: new (await import('../src/store.js')).Store(resultsDir),
    preflight: preflightOk,
    provision: async () => ({ ok: true, steps: [], blockers: [], paths: {} }),
  });
  const started = await runner.start({ benchmarks: ['terminal-bench-2.1'], scope: 'full' });
  await started.done;
  const run = runner.status().run;
  assert.equal(run.state, 'completed');
  assert.equal(run.benchmarks[0].status, 'scored');
  assert.equal(run.benchmarks[0].resultRunIds.length, 1);
  const saved = runner.store.latestBenchmarkResults();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].metrics[0].id, 'accuracy');

  const blockedPreflight = async () => ({
    checkedAt: new Date().toISOString(),
    shared: [],
    benchmarks: { 'terminal-bench-2.1': { status: 'blocked', checks: [{ id: 'docker', status: 'blocked', label: 'Docker', detail: 'not running' }], blockers: ['docker'], warnings: [] } },
    ready: false,
  });
  const blockedRunner = new BenchmarkRunner(config, {
    adapters: [adapter],
    store: new (await import('../src/store.js')).Store(resultsDir),
    preflight: blockedPreflight,
    provision: async () => ({ ok: true, steps: [], blockers: [], paths: {} }),
  });
  const blocked = await blockedRunner.start({ benchmarks: ['terminal-bench-2.1'], scope: 'full' });
  await blocked.done;
  assert.equal(blockedRunner.status().run.benchmarks[0].status, 'blocked');
  assert.match(blockedRunner.status().run.benchmarks[0].reason, /Docker/);
  assert.equal(blockedRunner.store.latestBenchmarkResults().length, 1, 'the earlier scored result is untouched');
});

test('secret redaction removes values and token shapes', () => {
  const secrets = collectSecretValues({ DEEPSEEK_API_KEY: 'sk-live-abcdefghijklmnop' });
  assert.ok(secrets.includes('sk-live-abcdefghijklmnop'));
  const text = redact('key=sk-live-abcdefghijklmnop bearer Bearer abcdefghijklmnopqrstuvwxyz', secrets);
  assert.ok(!text.includes('sk-live-abcdefghijklmnop'));
  assert.ok(text.includes('[redacted]'));
});

await testAsync('panel write route rejects a wrong token and accepts the injected one', async () => {
  const { BenchEngine } = await import('../src/engine.js');
  const { PassThrough } = await import('node:stream');
  const config = resolveConfig({ resultsDir: path.join(work, 'runs-api'), dataDir: packageRoot, benchmark: { model: 'deepseek/deepseek-chat' } }, packageRoot);
  const engine = new BenchEngine(config);
  const routes = [];
  const taps = [];
  const fakeServer = {
    register(route) {
      routes.push(route);
      return () => {};
    },
    tapIndex(tap) {
      taps.push(tap);
      return () => {};
    },
  };
  engine.serve(fakeServer);
  const route = routes.find((item) => item.path === `${config.routePath}/benchmark-run`);
  assert.ok(route?.handler, 'POST-capable handler route');
  const request = (method, body, headers) => {
    const req = new PassThrough();
    req.method = method;
    req.headers = headers;
    req.url = `${config.routePath}/benchmark-run`;
    setImmediate(() => req.end(body));
    return req;
  };
  const response = () => {
    const res = { statusCode: null, headers: {}, body: '', writeHead(status, headers) { this.statusCode = status; this.headers = headers ?? {}; }, end(body) { this.body = body ?? ''; } };
    return res;
  };
  let started = 0;
  engine.startBenchmarkRun = async () => {
    started += 1;
    return { run: { runId: 'bench-test', state: 'preflight', benchmarks: [], scope: 'full', includePreview: false, model: 'deepseek/deepseek-chat' } };
  };

  const denied = response();
  await route.handler(request('POST', JSON.stringify({}), { 'content-type': 'application/json', 'x-harness-bench-token': 'wrong' }), denied);
  assert.equal(denied.statusCode, 403);
  assert.equal(started, 0);

  const accepted = response();
  await route.handler(
    request('POST', JSON.stringify({ scope: 'full' }), { 'content-type': 'application/json', 'x-harness-bench-token': engine.runToken, origin: 'http://127.0.0.1:58148', host: '127.0.0.1:58148' }),
    accepted,
  );
  assert.equal(accepted.statusCode, 202);
  assert.equal(started, 1);

  const crossSite = response();
  await route.handler(
    request('POST', JSON.stringify({}), { 'content-type': 'application/json', 'x-harness-bench-token': engine.runToken, origin: 'http://evil.example', host: '127.0.0.1:58148' }),
    crossSite,
  );
  assert.equal(crossSite.statusCode, 403);

  const index = taps.map((tap) => tap('<!doctype html><head></head><body></body>')).join('');
  assert.ok(index.includes('__HARNESS_BENCH_TOKEN__'));
  assert.ok(index.includes(engine.runToken));
});

test('manifest pins are immutable values, not moving branches', () => {
  for (const manifest of BENCHMARK_MANIFESTS) {
    if (manifest.dataset.kind === 'git') assert.match(manifest.dataset.revision, /^[0-9a-f]{40}$/);
    if (manifest.dataset.kind === 'huggingface') assert.match(manifest.dataset.revision, /^[0-9a-f]{40}$/);
    assert.ok(manifest.runner.version, `${manifest.id} runner version`);
    assert.ok(manifest.evaluator.version, `${manifest.id} evaluator version`);
  }
});

console.log(failures === 0 ? '\nbenchmark tests passed' : `\n${failures} benchmark test(s) failed`);
process.exit(failures === 0 ? 0 : 1);
