/**
 * Terminal-Bench 2.1 adapter.
 *
 * Route: `harbor run -d terminal-bench/terminal-bench-2-1` with the plugin's
 * `DshAgent` (a Harbor installed agent). Harbor starts the task container,
 * installs DSH inside it, runs the task instruction, and then the task's own
 * verifier produces the reward. This adapter reads that job; it does not
 * reimplement the verifier.
 */
import path from 'node:path';
import { benchmarkManifest, resolveTemplate } from '../manifests.js';
import { runProcess } from '../process.js';
import { cachePaths } from '../provision.js';
import { passAtK, readHarborJob, groupTrials, harborPassAtK } from './harbor-result.js';
import { buildHarborResult, fullScope, metric } from './harbor-common.js';
import { aggregateHarborUsage } from './harbor-usage.js';
import { redact } from '../redact.js';

const ID = 'terminal-bench-2.1';

export function createTerminalBenchAdapter() {
  const manifest = benchmarkManifest(ID);
  return {
    id: ID,
    manifest,
    async execute({ config, runId, scope, signal, log, run = runProcess, routeEnv = null, secrets = [] }) {
      const paths = cachePaths(config, ID);
      const job = jobName(runId);
      const vars = {
        cache: paths.root,
        jobs: paths.jobs,
        agent: 'dsh_agent:DshAgent',
        model: routeEnv?.model ?? config.benchmark.model,
        concurrency: String(config.benchmark.trialConcurrency ?? 2),
        trials: String(config.benchmark.trials?.[ID] ?? manifest.trials ?? 5),
        job,
        sandboxAgentDir: path.join(config.dataDir, 'sandbox', 'harbor'),
      };
      const resolved = resolveTemplate(manifest.command, vars);
      const scopeArgs = scope === 'smoke' ? manifest.scope.smokeArgs : manifest.scope.fullArgs;
      const args = [...resolved.argv.slice(1), ...scopeArgs];
      if (routeEnv) {
        args.push('--ae', `${routeEnv.credentialEnv}=${routeEnv.credential}`);
        args.push('--ae', `HB_DSH_PROVIDER=${routeEnv.provider}`);
        args.push('--ae', `HB_DSH_MODEL=${routeEnv.model}`);
        args.push('--ae', `HB_DSH_PROVIDER_CONFIG=${routeEnv.providerPatch}`);
      }
      const pythonPath = [process.env.PYTHONPATH, resolved.env.PYTHONPATH].filter(Boolean).join(path.delimiter);
      const env = { ...resolved.env, PYTHONPATH: pythonPath };
      const runSecrets = [...secrets, routeEnv?.credential].filter(Boolean);
      log?.(`$ harbor ${redact(args.join(' '), runSecrets)}`);
      const result = await run(resolved.argv[0], args, {
        cwd: resolved.cwd,
        env,
        timeoutMs: config.benchmark.timeoutMs,
        signal,
        onLine: log,
        secrets: runSecrets,
      });
      const jobDir = path.join(paths.jobs, job);
      return {
        ok: result.ok,
        jobDir,
        jobName: job,
        stdout: result.stdout,
        stderr: result.stderr,
        timedOut: result.timedOut,
        aborted: result.aborted,
        durationMs: result.durationMs,
        command: `${resolved.argv[0]} ${redact(args.join(' '), runSecrets)}`,
      };
    },
    async collect({ jobDir, runId, config, routeEnv = null }) {
      const job = readHarborJob(jobDir);
      if (job.trials.length === 0) throw new Error(`Harbor job at ${jobDir} has no trial results`);
      const groups = groupTrials(job.trials);
      if (groups.length === 0) throw new Error('Harbor job has no task names');
      const scored = groups.filter((group) => group.status === 'scored');
      const successes = scored.filter((group) => group.successes > 0).length;
      const accuracy = scored.length > 0 ? Math.round((successes / scored.length) * 10000) / 100 : null;
      const rewards = groups.map((group) => group.meanReward).filter((value) => Number.isFinite(value));
      const meanReward = rewards.length > 0 ? rewards.reduce((sum, value) => sum + value, 0) / rewards.length : null;
      const trialsPerTask = Number(config.benchmark.trials?.[ID] ?? manifest.trials ?? 5);
      const rawPass = harborPassAtK(job.job, 5);
      const derivedPass = passAtK(groups, Math.max(1, trialsPerTask));
      const passValue = rawPass !== null ? rawPass : derivedPass.eligible === groups.length && derivedPass.value !== null ? derivedPass.value / 100 : null;
      const metrics = [
        metric('accuracy', accuracy, {
          status: accuracy === null ? 'unscored' : 'scored',
          numerator: successes,
          denominator: scored.length,
          evidence: `${successes}/${scored.length} observed tasks have at least one successful trial`,
        }),
        metric('mean_reward', meanReward, {
          status: meanReward === null ? 'unscored' : 'scored',
          evidence: 'Mean task reward over trials that produced a verifier reward (0–1).',
        }),
        metric('pass_at_5', passValue, {
          status: passValue === null ? 'unscored' : 'scored',
          evidence:
            passValue === null
              ? `Not computed: pass@${trialsPerTask} needs at least ${trialsPerTask} scored trials for every task; Harbor reports it only when the job has enough trials.`
              : `pass@${trialsPerTask}; Harbor stats when present, otherwise derived from trial outcomes.`,
        }),
      ];
      const scope = fullScope(manifest.dataset.totalTasks, groups);
      return [
        buildHarborResult({
          manifest,
          trials: job.trials,
          job: job.job,
          groups,
          runId,
          scope,
          metrics,
          model: routeEnv?.model ?? config.benchmark.model,
          requiredMetrics: ['accuracy'],
          datasetRevision: lockRevision(job.lock) ?? manifest.dataset.revision,
          harness: { name: 'DSH', version: config.benchmark.agent?.dshVersion ?? null },
          usage: aggregateHarborUsage(job.trials, config),
        }),
      ];
    },
  };
}

function jobName(runId) {
  return `hb-${String(runId).replace(/[^a-zA-Z0-9-]+/g, '-').slice(-40)}-tb21`.toLowerCase();
}

function lockRevision(lock) {
  if (!lock || typeof lock !== 'object') return null;
  const direct = lock.dataset?.revision ?? lock.dataset?.version ?? lock.revision;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const datasets = lock.datasets;
  if (Array.isArray(datasets)) {
    for (const entry of datasets) {
      const value = entry?.revision ?? entry?.version ?? entry?.ref;
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
  }
  return null;
}
