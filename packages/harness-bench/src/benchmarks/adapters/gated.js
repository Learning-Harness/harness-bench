/**
 * Adapters for benchmarks whose official route cannot yet host an unchanged
 * DSH agent. They keep the official command, dataset pin and result parser so
 * the gap is a single, named integration rather than a missing feature.
 *
 * `execute` returns `{ blocked: reason }`; it never fabricates a score. A
 * `collect` implementation is still provided because an operator may have run
 * the official job outside the plugin and want to import its artifacts.
 */
import { benchmarkManifest } from '../manifests.js';
import fs from 'node:fs';
import path from 'node:path';
import { runProcess } from '../process.js';
import { cachePaths } from '../provision.js';
import { readHarborJob, groupTrials, rewardMap } from './harbor-result.js';
import { buildHarborResult, fullScope, metric } from './harbor-common.js';
import { aggregateHarborUsage } from './harbor-usage.js';

function blockedExecute(manifest, extra) {
  return {
    ok: false,
    blocked: [manifest.support.reason, extra].filter(Boolean).join(' '),
    jobDir: null,
  };
}

function mean(values) {
  const finite = values.filter((value) => typeof value === 'number' && Number.isFinite(value));
  return finite.length > 0 ? finite.reduce((sum, value) => sum + value, 0) / finite.length : null;
}

function rewardValues(groups, key) {
  const out = [];
  for (const group of groups) {
    for (const trial of group.trials ?? []) {
      const rewards = rewardMap(trial);
      if (!rewards || !(key in rewards)) continue;
      const value = Number(rewards[key]);
      if (Number.isFinite(value)) out.push(value);
    }
  }
  return out;
}

function assertJob(jobDir) {
  const job = readHarborJob(jobDir);
  if (!job.trials.length) throw new Error(`no Harbor trial results under ${jobDir}`);
  return job;
}

function latestHarborJob(root, depth = 0, found = []) {
  if (!root || depth > 7 || !fs.existsSync(root)) return found;
  const parsed = readHarborJob(root);
  if (parsed.trials.length > 0) {
    found.push({ dir: root, finishedAt: Date.parse(parsed.job?.finished_at ?? '') || 0 });
    return found;
  }
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) if (entry.isDirectory()) latestHarborJob(path.join(root, entry.name), depth + 1, found);
  return found;
}

function workBuddyTrackResult({ manifest, track, jobDir, runId, config }) {
  const job = assertJob(jobDir);
  const groups = groupTrials(job.trials);
  const scored = groups.filter((group) => group.status === 'scored');
  const rewards = groups.map((group) => group.meanReward).filter((value) => Number.isFinite(value));
  const score = rewards.length ? mean(rewards) * 100 : null;
  const id = track === 'code' ? 'code_task_pass_rate' : track === 'web' ? 'web_rubric_score' : track === 'office' ? 'office_score' : 'security_task_reward';
  return buildHarborResult({
    manifest,
    trials: job.trials,
    job: job.job,
    groups,
    runId,
    scope: fullScope(manifest.dataset.tracks[track], groups),
    metrics: [metric(id, score, {
      status: score === null ? 'unscored' : 'scored',
      numerator: scored.length,
      denominator: groups.length,
      evidence: `WorkBuddy ${track} track: mean official task reward × 100. Tracks are never averaged together.`,
    })],
    model: config.benchmark.model,
    track,
    requiredMetrics: [id],
    harness: { name: 'DSH', version: config.benchmark.agent?.dshVersion ?? null },
    usage: aggregateHarborUsage(job.trials, config),
  });
}

/* ------------------------------------------------------------------ */
/* SWE-bench Pro V2                                                    */
/* ------------------------------------------------------------------ */

export function createSweBenchAdapter() {
  const manifest = benchmarkManifest('swe-bench-pro-v2');
  return {
    id: manifest.id,
    manifest,
    async execute({ config, runId, scope, signal, log, secrets = [], run = runProcess, dshRoute = null, routeEnv = null }) {
      const paths = cachePaths(config, manifest.id);
      const modelKey = routeEnv?.credential ?? process.env.DEEPSEEK_API_KEY;
      const modelEnv = routeEnv?.credentialEnv ?? 'DEEPSEEK_API_KEY';
      const model = routeEnv?.model ?? config.benchmark.model;
      if (!modelKey) return blockedExecute(manifest, 'The active DSH provider credential is unavailable to the benchmark runner.');
      if (dshRoute?.provider && !routeEnv) return blockedExecute(manifest, 'The active DSH provider route cannot be passed to Harbor.');
      const stem = `hb-${String(runId).replace(/[^a-zA-Z0-9-]+/g, '-').slice(-32)}-swe`;
      const agentJob = `${stem}-agent`;
      const regradeJob = `${stem}-regrade`;
      const sandboxAgentDir = path.join(config.dataDir, 'sandbox', 'harbor');
      const pythonPath = [path.join(paths.repo, 'v2', 'tooling'), sandboxAgentDir].join(path.delimiter);
      const env = { PYTHONPATH: [process.env.PYTHONPATH, pythonPath].filter(Boolean).join(path.delimiter) };
      const common = [
        '--from',
        `harbor[modal]==${manifest.runner.version}`,
        'harbor',
        'run',
        '-p',
        path.join(paths.repo, 'v2', 'tasks'),
        '-e',
        'modal',
        '-n',
        String(Math.max(1, Number(config.benchmark.trialConcurrency) || 1)),
        '-y',
      ];
      const invoke = async (label, args) => {
        log?.(`$ uvx --from harbor[modal]==${manifest.runner.version} harbor run ${label}`);
        return run('uvx', [...common, ...args], {
          cwd: paths.repo,
          env,
          timeoutMs: config.benchmark.timeoutMs,
          signal,
          onLine: log,
          secrets,
        });
      };
      const agentArgs = [
        ...(scope === 'smoke' ? ['-l', '1'] : []),
        '-a',
        'dsh_agent:DshAgent',
        '-m',
        model,
        '--ak',
        'disallowed_tools=WebFetch,WebSearch',
        '--ae',
        `${modelEnv}=${modelKey}`,
        '--ae',
        'HB_CAPTURE_PATCH=1',
        ...(routeEnv ? ['--ae', `HB_DSH_PROVIDER=${routeEnv.provider}`, '--ae', `HB_DSH_MODEL=${routeEnv.model}`, '--ae', `HB_DSH_PROVIDER_CONFIG=${routeEnv.providerPatch}`] : []),
        ...(routeEnv?.host ? ['--allow-agent-host', routeEnv.host] : ['--allow-agent-host', 'api.deepseek.com']),
        '--job-name',
        agentJob,
        '-o',
        paths.jobs,
      ];
      const agentResult = await invoke('locked DSH agent phase', agentArgs);
      const agentJobDir = path.join(paths.jobs, agentJob);
      if (!agentResult.ok) {
        return {
          ok: false,
          timedOut: agentResult.timedOut,
          aborted: agentResult.aborted,
          code: agentResult.code,
          jobDir: agentJobDir,
          agentJobDir,
          command: 'uvx harbor run <locked DSH agent phase>',
        };
      }

      const regradeArgs = [
        ...(scope === 'smoke' ? ['-l', '1'] : []),
        '-a',
        'patch_replay:PatchReplayAgent',
        '-m',
        'replay',
        '--ak',
        `source_job=${agentJobDir}`,
        '--job-name',
        regradeJob,
        '-o',
        paths.jobs,
      ];
      const regradeResult = await invoke('official patch replay phase', regradeArgs);
      return {
        ok: regradeResult.ok,
        timedOut: regradeResult.timedOut,
        aborted: regradeResult.aborted,
        code: regradeResult.code,
        durationMs: (agentResult.durationMs ?? 0) + (regradeResult.durationMs ?? 0),
        jobDir: path.join(paths.jobs, regradeJob),
        agentJobDir,
        agentJobName: agentJob,
        jobName: regradeJob,
        stdout: `${agentResult.stdout ?? ''}\n${regradeResult.stdout ?? ''}`,
        stderr: `${agentResult.stderr ?? ''}\n${regradeResult.stderr ?? ''}`,
        command: 'uvx harbor run <locked DSH agent phase>; uvx harbor run <official patch replay phase>',
      };
    },
    async collect({ jobDir, runId, config, execution, routeEnv = null }) {
      const job = assertJob(jobDir);
      const usageJob = execution?.agentJobDir ? assertJob(execution.agentJobDir) : job;
      const groups = groupTrials(job.trials);
      const scored = groups.filter((group) => group.status === 'scored');
      const resolved = scored.filter((group) => group.successes > 0).length;
      const resolvedRate = scored.length ? (resolved / scored.length) * 100 : null;
      const f2p = mean(rewardValues(groups, 'fail_to_pass'));
      const p2p = mean(rewardValues(groups, 'pass_to_pass'));
      const metrics = [
        metric('resolved_rate', resolvedRate, {
          status: resolvedRate === null ? 'unscored' : 'scored',
          numerator: resolved,
          denominator: scored.length,
          evidence: 'Resolved only when the replayed patch passes all fail-to-pass and pass-to-pass tests.',
        }),
        metric('fail_to_pass_pass_rate', f2p === null ? null : f2p * 100, {
          status: f2p === null ? 'unscored' : 'scored',
          evidence: f2p === null ? 'The job did not emit a fail_to_pass reward.' : 'Mean fail-to-pass pass fraction from the official verifier.',
        }),
        metric('pass_to_pass_pass_rate', p2p === null ? null : p2p * 100, {
          status: p2p === null ? 'unscored' : 'scored',
          evidence: p2p === null ? 'The job did not emit a pass_to_pass reward.' : 'Mean pass-to-pass pass fraction from the official verifier.',
        }),
      ];
      return [
        buildHarborResult({
          manifest,
          trials: job.trials,
          job: job.job,
          groups,
          runId,
          scope: fullScope(manifest.dataset.totalTasks, groups),
          metrics,
          model: routeEnv?.model ?? config.benchmark.model,
          requiredMetrics: ['resolved_rate'],
          harness: { name: 'DSH', version: config.benchmark.agent?.dshVersion ?? null },
          usage: aggregateHarborUsage(usageJob.trials, config),
        }),
      ];
    },
  };
}

/* ------------------------------------------------------------------ */
/* JobBench                                                           */
/* ------------------------------------------------------------------ */

export function createJobBenchAdapter() {
  const manifest = benchmarkManifest('jobbench-main');
  return {
    id: manifest.id,
    manifest,
    async execute({ config, runId, scope, signal, log, secrets = [], run = runProcess }) {
      const paths = cachePaths(config, manifest.id);
      const agent = 'dsh_agent:DshAgent';
      const model = config.benchmark.model;
      const job = `hb-${String(runId).replace(/[^a-zA-Z0-9-]+/g, '-').slice(-36)}-jb`.toLowerCase();
      const taskLimit = scope === 'smoke' ? ' -l 2' : '';
      const shellQuote = (value) => `'${String(value).replace(/'/g, "'\\''")}'`;
      const command = [
        `cd ${shellQuote(paths.repo)} && ./harbor/eval.sh --split main -a ${shellQuote(agent)} -m ${shellQuote(model)}`,
        `--job-name ${shellQuote(job)} --jobs-dir ${shellQuote(paths.jobs)}`,
        `-n ${Math.max(1, Number(config.benchmark.trialConcurrency) || 1)}`,
        '--ae "DEEPSEEK_API_KEY=$DEEPSEEK_API_KEY"',
        '--ve "JUDGE_API_KEY=$JUDGE_API_KEY"',
        taskLimit,
      ].filter(Boolean).join(' ');
      const env = {
        PYTHONPATH: [process.env.PYTHONPATH, path.join(config.dataDir, 'sandbox', 'harbor')].filter(Boolean).join(path.delimiter),
      };
      log?.(`$ ./harbor/eval.sh --split main -a ${agent} -m ${model} --job-name ${job} --jobs-dir <cache> ${scope === 'smoke' ? '-l 2' : ''}`);
      const result = await run('bash', ['-lc', command], {
        cwd: paths.repo,
        env,
        timeoutMs: config.benchmark.timeoutMs,
        signal,
        onLine: log,
        secrets,
      });
      return {
        ok: result.ok,
        jobDir: path.join(paths.jobs, job),
        jobName: job,
        timedOut: result.timedOut,
        aborted: result.aborted,
        code: result.code,
        durationMs: result.durationMs,
        stdout: result.stdout,
        stderr: result.stderr,
        command: `./harbor/eval.sh --split main -a ${agent} -m ${model} --job-name ${job} --jobs-dir <cache>`,
      };
    },
    async collect({ jobDir, runId, config }) {
      const job = assertJob(jobDir);
      const groups = groupTrials(job.trials);
      const scored = groups.filter((group) => group.status === 'scored');
      // Official score = mean of per-task weighted scores × 100, not the
      // summed points over summed possible points.
      const perTask = groups.map((group) => group.meanReward).filter((value) => typeof value === 'number' && Number.isFinite(value));
      const weighted = perTask.length ? mean(perTask) * 100 : null;
      const passRates = rewardValues(groups, 'pass_rate');
      const rubricPass = passRates.length ? mean(passRates) * 100 : null;
      const metrics = [
        metric('weighted_task_score', weighted, {
          status: weighted === null ? 'unscored' : 'scored',
          numerator: scored.length,
          denominator: groups.length,
          evidence: 'Mean per-task weighted rubric score, rounded per task by the official evaluator, × 100.',
        }),
        metric('rubric_pass_rate', rubricPass, {
          status: rubricPass === null ? 'unscored' : 'scored',
          evidence: rubricPass === null ? 'The evaluator did not emit the diagnostic pass_rate.' : 'Unweighted rubric criterion pass rate; diagnostic, not the benchmark score.',
        }),
      ];
      return [
        buildHarborResult({
          manifest,
          trials: job.trials,
          job: job.job,
          groups,
          runId,
          scope: fullScope(manifest.dataset.splits.main, groups),
          metrics,
          model: config.benchmark.model,
          requiredMetrics: ['weighted_task_score'],
          harness: { name: 'DSH', version: config.benchmark.agent?.dshVersion ?? null },
          usage: aggregateHarborUsage(job.trials, config),
        }),
      ];
    },
  };
}

/* ------------------------------------------------------------------ */
/* WorkBuddy-Bench                                                    */
/* ------------------------------------------------------------------ */

const TRACKS = ['code', 'web', 'office', 'security'];

function trackOf(taskId) {
  const first = String(taskId).split(/[\\/]/)[0].toLowerCase();
  if (TRACKS.includes(first)) return first;
  const match = /(^|[-_])(code|web|office|security)([-_]|$)/i.exec(String(taskId));
  return match ? match[2].toLowerCase() : null;
}

export function createWorkBuddyAdapter() {
  const manifest = benchmarkManifest('workbuddy-bench-v1');
  return {
    id: manifest.id,
    manifest,
    async execute({ config, runId, scope, signal, log, secrets = [], run = runProcess }) {
      const paths = cachePaths(config, manifest.id);
      const version = config.benchmark.agent?.dshVersion ?? '0.2.2-rc.5';
      const agentDir = path.join(config.dataDir, 'sandbox', 'harbor');
      const completed = [];
      const quote = (value) => `'${String(value).replace(/'/g, "'\\''")}'`;
      for (const track of ['code', 'web', 'office', 'sec']) {
        const dataName = `wb-bench-${track}-v1.0`;
        const datasetDir = path.join(paths.repo, 'datasets', dataName, 'tasks');
        let tasks;
        try {
          tasks = fs.readdirSync(datasetDir, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name).sort();
        } catch {
          return blockedExecute(manifest, `WorkBuddy track dataset is missing: ${datasetDir}`);
        }
        if (tasks.length === 0) return blockedExecute(manifest, `WorkBuddy track has no task folders: ${dataName}`);
        const selected = scope === 'smoke' ? tasks.slice(0, 2) : null;
        const suffix = String(runId).replace(/[^a-zA-Z0-9-]+/g, '-').slice(-26).toLowerCase();
        const jobSlug = `hb-${suffix}-${track}`;
        const resultsDir = path.join(paths.jobs, jobSlug);
        const jobConfigPath = path.join(paths.repo, 'configs', 'jobs', `${jobSlug}.yaml`);
        const lines = [
          'model: deepseek/harness-bench',
          `harness: harness-bench-dsh/${version}`,
          `dataset: datasets/${dataName}/tasks`,
          'harness_backend: local',
          'model_connection: direct',
          `jobs_dir: ${JSON.stringify(resultsDir)}`,
        ];
        if (selected) lines.push('task_selection:', '  mode: name', '  names:', ...selected.map((task) => `    - ${JSON.stringify(task)}`));
        lines.push('');
        if (fs.existsSync(jobConfigPath)) return blockedExecute(manifest, `refusing to overwrite existing run config ${jobConfigPath}`);
        fs.mkdirSync(path.dirname(jobConfigPath), { recursive: true });
        fs.writeFileSync(jobConfigPath, lines.join('\n'), { flag: 'wx', mode: 0o600 });
        const command = `cd ${quote(paths.repo)} && DEEPSEEK_BASE_URL=${quote(process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1')} uv run ./scripts/run.sh --job ${quote(jobSlug)}`;
        log?.(`$ uv run ./scripts/run.sh --job ${jobSlug} (${track}${selected ? `, ${selected.length} smoke tasks` : ''})`);
        const result = await run('bash', ['-lc', command], {
          cwd: paths.repo,
          env: { PYTHONPATH: [process.env.PYTHONPATH, path.join(paths.repo, 'src'), agentDir].filter(Boolean).join(path.delimiter) },
          timeoutMs: config.benchmark.timeoutMs,
          signal,
          onLine: log,
          secrets,
        });
        if (!result.ok) {
          return {
            ok: false,
            timedOut: result.timedOut,
            aborted: result.aborted,
            code: result.code,
            jobDir: resultsDir,
            command: `uv run ./scripts/run.sh --job ${jobSlug}`,
          };
        }
        const jobs = latestHarborJob(resultsDir).sort((left, right) => right.finishedAt - left.finishedAt);
        if (jobs.length === 0) {
          return { ok: false, code: result.code, jobDir: resultsDir, command: `uv run ./scripts/run.sh --job ${jobSlug}`, stderr: 'official WorkBuddy runner produced no Harbor JobResult' };
        }
        completed.push({ track: track === 'sec' ? 'security' : track, jobDir: jobs[0].dir, resultsDir, jobSlug, selectedTasks: selected });
      }
      return { ok: true, jobDir: paths.jobs, workbuddyTracks: completed, command: 'uv run ./scripts/run.sh --job hb-<run>-{code,web,office,sec}' };
    },
    async collect({ jobDir, runId, config, execution }) {
      if (Array.isArray(execution?.workbuddyTracks)) {
        return execution.workbuddyTracks.map(({ track, jobDir: trackJobDir }) => workBuddyTrackResult({ manifest, track, jobDir: trackJobDir, runId, config }));
      }
      const job = assertJob(jobDir);
      const groups = groupTrials(job.trials);
      const byTrack = new Map(TRACKS.map((track) => [track, []]));
      for (const group of groups) {
        const track = trackOf(group.id);
        if (!track) throw new Error(`cannot map task "${group.id}" to a WorkBuddy track; import a per-track job instead`);
        byTrack.get(track).push(group);
      }
      const results = [];
      for (const track of TRACKS) {
        const trackGroups = byTrack.get(track);
        if (trackGroups.length === 0) continue;
        const scored = trackGroups.filter((group) => group.status === 'scored');
        const rewards = trackGroups.map((group) => group.meanReward).filter((value) => Number.isFinite(value));
        const score = rewards.length ? mean(rewards) * 100 : null;
        const id = track === 'code' ? 'code_task_pass_rate' : track === 'web' ? 'web_rubric_score' : track === 'office' ? 'office_score' : 'security_task_reward';
        const metrics = [
          metric(id, score, {
            status: score === null ? 'unscored' : 'scored',
            numerator: scored.length,
            denominator: trackGroups.length,
            evidence: `WorkBuddy ${track} track: mean official task reward × 100. Tracks are never averaged together.`,
          }),
        ];
        results.push(
          buildHarborResult({
            manifest,
            trials: job.trials,
            job: job.job,
            groups: trackGroups,
            runId,
            scope: fullScope(manifest.dataset.tracks[track], trackGroups),
            metrics,
            model: config.benchmark.model,
            track,
            requiredMetrics: [id],
            harness: { name: 'DSH', version: config.benchmark.agent?.dshVersion ?? null },
            usage: aggregateHarborUsage(job.trials.filter((trial) => trackOf(trial.task_name) === track), config),
          }),
        );
      }
      if (results.length === 0) throw new Error('no WorkBuddy track could be identified in the job');
      return results;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Harvey LAB                                                         */
/* ------------------------------------------------------------------ */

export function createHarveyLabAdapter() {
  const manifest = benchmarkManifest('harvey-lab');
  return {
    id: manifest.id,
    manifest,
    async execute() {
      return blockedExecute(
        manifest,
        'LAB runs its own in-process agent loop; there is no external-CLI route, so the output-import evaluator is required.',
      );
    },
    async collect() {
      throw new Error(
        'Harvey LAB output import is not implemented: LAB grades deliverables from results/<run>/output with lab-core, and that per-task run layout is not produced yet.',
      );
    },
  };
}

export function createGatedAdapters() {
  return [createSweBenchAdapter(), createJobBenchAdapter(), createWorkBuddyAdapter(), createHarveyLabAdapter()];
}
