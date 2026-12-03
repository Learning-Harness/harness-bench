/**
 * Preflight for one-click benchmark runs.
 *
 * The checks are read-only except for creating the cache directory. They never
 * read a credential value into a result: `credentialPresence` reports names
 * only. A missing runtime is a warning when the plugin is allowed to install
 * it, and a blocker when it is not.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { benchmarkManifest, BENCHMARK_MANIFESTS } from './manifests.js';
import { credentialPresence } from './redact.js';

const NETWORK_TARGETS = [
  { id: 'github', url: 'https://github.com', label: 'GitHub' },
  { id: 'huggingface', url: 'https://huggingface.co', label: 'Hugging Face' },
  { id: 'pypi', url: 'https://pypi.org', label: 'PyPI' },
];

/** Minimal, testable command runner: argv only, bounded, no shell. */
export function execFileResult(command, args, { cwd, timeoutMs = 15000, env } = {}) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { cwd, timeout: timeoutMs, windowsHide: true, maxBuffer: 2 * 1024 * 1024, env: env ? { ...process.env, ...env } : process.env },
      (error, stdout, stderr) => {
        const code = typeof error?.code === 'number' ? error.code : error ? -1 : 0;
        const timedOut = Boolean(error?.killed) || error?.signal === 'SIGTERM';
        resolve({ ok: !error, code, stdout: String(stdout ?? '').trim(), stderr: String(stderr ?? '').trim(), timedOut });
      },
    );
  });
}

function versionTuple(text) {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(String(text ?? ''));
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

function compareVersion(a, b) {
  if (!a || !b) return null;
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

function check(id, label, status, detail = null, remediation = null) {
  return { id, label, status, detail, remediation };
}

function worst(checks) {
  if (checks.some((item) => item.status === 'blocked')) return 'blocked';
  if (checks.some((item) => item.status === 'warn')) return 'warn';
  if (checks.every((item) => item.status === 'skipped')) return 'skipped';
  return 'ok';
}

async function networkProbe(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'user-agent': 'harness-bench-preflight/1' },
    });
    return { ok: response.ok || response.status === 405 || response.status === 403, status: response.status };
  } catch (error) {
    return { ok: false, error: error?.name === 'AbortError' ? 'timeout' : String(error?.message ?? error) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @param {object} options
 * @param {object} options.config resolved plugin config
 * @param {object} [options.dshRoute] provider/model detected from the active DSH session
 * @param {string[]} [options.benchmarkIds]
 * @param {Function} [options.exec] override command runner (tests)
 * @param {Function} [options.probeNetwork] override network probe (tests)
 * @param {object} [options.env] environment used for credential presence
 * @param {string} [options.platform] override process.platform (tests)
 * @param {boolean} [options.includePreview]
 */
export async function runPreflight(options) {
  const config = options.config;
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const exec = options.exec ?? execFileResult;
  const probeNetwork = options.probeNetwork ?? ((url) => networkProbe(url, config.benchmark.networkTimeoutMs));
  const includePreview = options.includePreview ?? config.benchmark.includePreview;
  const selected = (options.benchmarkIds ?? config.benchmark.selected ?? []).filter((id) => benchmarkManifest(id));
  const cacheDir = config.benchmark.cacheDir;
  const sandboxAgentDir = path.join(config.dataDir, 'sandbox', 'harbor');

  try {
    fs.mkdirSync(cacheDir, { recursive: true });
  } catch (error) {
    // Reported by the disk check below.
  }

  const shared = [];
  shared.push(check('platform', 'Operating system', 'ok', `${platform} ${os.arch()}`, null));
  const node = versionTuple(process.versions.node);
  shared.push(check('node', 'Node.js', node && compareVersion(node, [24, 9, 0]) >= 0 ? 'ok' : 'blocked', process.versions.node, 'Install Node.js >= 24.9.0.'));

  const git = await exec('git', ['--version'], { timeoutMs: 10000 });
  shared.push(
    check(
      'git',
      'Git',
      git.ok ? 'ok' : 'blocked',
      git.ok ? git.stdout : git.stderr || 'not found',
      git.ok ? null : 'Install Git; the pinned dataset revision is checked out with git.',
    ),
  );
  if (git.ok) {
    // Git for Windows defaults to schannel, which fails on some proxies even
    // when Node's TLS stack works. Test the fallback the manifests pin.
    const gitTls = await exec('git', ['-c', 'http.sslBackend=openssl', 'ls-remote', 'https://github.com/harbor-framework/harbor', 'HEAD'], { timeoutMs: 20000 });
    shared.push(
      check(
        'git-network',
        'Git network',
        gitTls.ok ? 'ok' : 'warn',
        gitTls.ok ? 'HTTPS reachable' : 'HTTPS check failed',
        gitTls.ok ? null : 'Git could not reach GitHub. The pinned commits cannot be provisioned; a cached checkout can still be used.',
      ),
    );
  }

  const uv = await exec('uv', ['--version'], { timeoutMs: 10000 });
  shared.push(
    check(
      'uv',
      'uv',
      uv.ok ? 'ok' : config.benchmark.allowInstall ? 'warn' : 'blocked',
      uv.ok ? uv.stdout : 'not found',
      uv.ok ? null : 'Install uv (https://docs.astral.sh/uv/); Harbor and lab-core are installed with it.',
    ),
  );

  const bash = await exec('bash', ['-lc', 'echo ok'], { timeoutMs: 10000 });
  shared.push(
    check(
      'bash',
      'POSIX shell',
      bash.ok ? 'ok' : 'warn',
      bash.ok ? 'available' : 'not found',
      bash.ok ? null : 'Several official installers are bash scripts; without one those benchmarks cannot be provisioned on this machine.',
    ),
  );

  const docker = await exec('docker', ['info', '--format', '{{.ServerVersion}}'], { timeoutMs: 15000 });
  shared.push(
    check(
      'docker',
      'Docker daemon',
      docker.ok ? 'ok' : 'blocked',
      docker.ok ? `server ${docker.stdout}` : 'daemon not reachable',
      docker.ok ? null : 'Start Docker Desktop (or the Docker engine). The CLI alone is not enough: every official task runs in a container.',
    ),
  );

  for (const target of NETWORK_TARGETS) {
    const result = await probeNetwork(target.url);
    shared.push(
      check(
        `network-${target.id}`,
        `${target.label} reachability`,
        result.ok ? 'ok' : config.benchmark.allowInstall ? 'warn' : 'blocked',
        result.ok ? `HTTP ${result.status}` : result.error ?? 'unreachable',
        result.ok ? null : `The ${target.label} host is unreachable; provisioning and dataset downloads will fail.`,
      ),
    );
  }

  let freeGb = null;
  try {
    const stat = fs.statfsSync(cacheDir);
    freeGb = Math.round((Number(stat.bavail) * Number(stat.bsize)) / 1e9 * 10) / 10;
  } catch {
    freeGb = null;
  }
  shared.push(check('disk', 'Free disk space', freeGb === null ? 'warn' : 'ok', freeGb === null ? 'could not read' : `${freeGb} GB free at the cache root`, freeGb === null ? 'Check free space on the cache volume before provisioning.' : null));

  const dshRoute = options.dshRoute ?? null;
  const model = dshRoute?.model || config.benchmark.model;
  shared.push(
    check(
      'model',
      'Benchmark model',
      typeof model === 'string' && model.trim() ? 'ok' : 'blocked',
      typeof model === 'string' && model.trim() ? `${dshRoute?.provider ? `${dshRoute.provider} / ` : ''}${model.trim()}` : 'not configured',
      dshRoute?.model ? 'Detected from the active DSH session.' : 'Select a model in DSH and run a task so Harness Bench can detect it.',
    ),
  );

  const agentFile = path.join(sandboxAgentDir, 'dsh_agent.py');
  shared.push(
    check(
      'sandbox-agent',
      'DSH sandbox agent',
      fs.existsSync(agentFile) ? 'ok' : 'blocked',
      fs.existsSync(agentFile) ? 'sandbox/harbor/dsh_agent.py' : 'not found in the bundle',
      'Reinstall the bundle; the Harbor agent file is part of it.',
    ),
  );

  const credentialNames = dshRoute?.provider
    ? [dshRoute.credentialRef].filter(Boolean)
    : [...new Set([config.benchmark.credentials.modelEnv, 'DEEPSEEK_API_KEY'])];
  const credentials = credentialPresence(credentialNames, env);
  const routeCompatible = !dshRoute?.provider || ['openai-completions', 'anthropic-messages'].includes(dshRoute.api);
  shared.push(
    check(
      'credential-model',
      'Model credential',
      dshRoute?.provider
        ? dshRoute.configured && dshRoute.credentialAvailable !== false && routeCompatible ? 'ok' : 'blocked'
        : credentials.present.length > 0 ? 'ok' : 'blocked',
      dshRoute?.provider && !routeCompatible
        ? `detected ${dshRoute.provider}; DSH API adapter "${dshRoute.api ?? 'unknown'}" is not supported by the Harbor agent`
        : dshRoute?.configured && dshRoute.credentialAvailable !== false
        ? `configured in DSH: ${dshRoute.credentialRef}`
        : dshRoute?.provider && dshRoute.credentialAvailable === false
        ? `DSH credential is saved, but the credential service did not provide it to this run`
        : credentials.present.length > 0 ? `present: ${credentials.present.join(', ')}` : `missing: ${credentials.missing.join(', ')}`,
      dshRoute?.provider && !routeCompatible
        ? 'Use a DSH provider configured for OpenAI Completions or Anthropic Messages.'
        : dshRoute?.configured && dshRoute.credentialAvailable !== false
        ? `Detected DSH credential for ${dshRoute.provider}.`
        : dshRoute?.provider && dshRoute.credentialAvailable === false
        ? `Check DSH credential access for ${dshRoute.credentialRef}; no key value was displayed.`
        : `Set ${credentialNames.join(' or ')} in the benchmark runner environment.`,
    ),
  );

  const harborCli = await exec('harbor', ['--version'], { timeoutMs: 15000 });
  const harborVersion = versionTuple(harborCli.stdout || harborCli.stderr);
  const harborWanted = versionTuple(BENCHMARK_MANIFESTS[0].runner.version);
  shared.push(
    check(
      'harbor',
      'Harbor',
      harborCli.ok ? (harborVersion && harborWanted && compareVersion(harborVersion, harborWanted) >= 0 ? 'ok' : 'warn') : config.benchmark.allowInstall ? 'warn' : 'blocked',
      harborCli.ok ? `installed ${harborCli.stdout || harborCli.stderr}` : 'not installed',
      harborCli.ok ? (harborVersion && compareVersion(harborVersion, harborWanted) < 0 ? `Pinned runner is ${BENCHMARK_MANIFESTS[0].runner.version}.` : null) : 'Run provisioning or install Harbor with uv.',
    ),
  );

  const benchmarks = {};
  const routeAwareAdapters = new Set(['terminal-bench-2.1', 'swe-bench-pro-v2']);
  for (const id of selected) {
    const manifest = benchmarkManifest(id);
    const checks = [...shared];
    if (manifest.support.state === 'preview' && !includePreview) {
      checks.push(check('support', 'Adapter status', 'blocked', 'preview — not enabled', 'Enable "include preview" to attempt adapters whose official execution route is not verified.'));
    } else if (manifest.support.state === 'preview') {
      checks.push(check('support', 'Adapter status', 'warn', 'preview — unverified route', manifest.support.reason));
    } else if (manifest.support.state === 'ready') {
      checks.push(check('support', 'Adapter status', 'ok', 'ready', null));
    } else {
      checks.push(check('support', 'Adapter status', 'blocked', manifest.support.state, manifest.support.reason));
    }
    if (dshRoute?.provider && !routeAwareAdapters.has(id)) {
      checks.push(check('model-provider', 'Provider compatibility', 'blocked', `${manifest.name} adapter does not yet pass the active DSH provider route to its evaluator.`, 'Use Terminal-Bench 2.1 or SWE-bench Pro V2 with the detected DSH route, or configure the adapter-specific provider separately.'));
    } else if (dshRoute?.provider && !routeCompatible) {
      checks.push(check('model-provider', 'Provider compatibility', 'blocked', `${dshRoute.provider} uses unsupported DSH API adapter "${dshRoute.api ?? 'unknown'}".`, 'Use a provider configured for OpenAI Completions or Anthropic Messages.'));
    }
    for (const command of manifest.requires.commands) {
      if (command === 'docker' || command === 'git' || command === 'uv' || command === 'bash') continue;
      const probe = await exec(command, ['--version'], { timeoutMs: 10000 });
      checks.push(
        check(
          `command-${command}`,
          command,
          probe.ok ? 'ok' : config.benchmark.allowInstall ? 'warn' : 'blocked',
          probe.ok ? probe.stdout.split(/\r?\n/)[0].slice(0, 120) : 'not found',
          probe.ok ? null : `Install ${command}; it is part of this benchmark's official route.`,
        ),
      );
    }
    for (const name of manifest.requires.credentials) {
      if (name === config.benchmark.credentials.modelEnv || name === 'DEEPSEEK_API_KEY') continue;
      const present = credentialPresence([name], env);
      checks.push(
        check(
          `credential-${name}`,
          name,
          present.ok ? 'ok' : 'blocked',
          present.ok ? 'present' : 'missing',
          present.ok ? null : `Export ${name}; the judge or sandbox provider requires it.`,
        ),
      );
    }
    if (freeGb !== null) {
      checks.push(
        check(
          'disk-benchmark',
          'Disk for this benchmark',
          freeGb >= manifest.requires.diskGb ? 'ok' : 'blocked',
          `needs about ${manifest.requires.diskGb} GB, ${freeGb} GB free`,
          freeGb >= manifest.requires.diskGb ? null : 'Free disk space or choose a larger cache volume.',
        ),
      );
    }
    const repo = path.join(cacheDir, 'sources', manifest.id);
    if (manifest.dataset.kind === 'git') {
      const present = fs.existsSync(path.join(repo, '.git'));
      checks.push(
        check(
          'dataset-checkout',
          'Pinned checkout',
          present ? 'ok' : config.benchmark.allowInstall ? 'warn' : 'blocked',
          present ? repo : 'not provisioned',
          present ? null : 'Run provisioning; the plugin clones the repository at the pinned commit.',
        ),
      );
    } else if (manifest.dataset.kind === 'harbor-hub') {
      checks.push(
        check(
          'dataset-cache',
          'Pinned dataset',
          'ok',
          'pulled by Harbor at run time; the job lock records the resolved revision',
          null,
        ),
      );
    } else if (manifest.dataset.kind === 'huggingface') {
      const marker = path.join(cacheDir, 'datasets', manifest.id, '.ready.json');
      const present = fs.existsSync(marker);
      checks.push(
        check(
          'dataset-cache',
          'Pinned dataset',
          present ? 'ok' : config.benchmark.allowInstall ? 'warn' : 'blocked',
          present ? marker : 'not downloaded',
          present ? null : 'Run provisioning; the dataset is fetched at the revision in the manifest.',
        ),
      );
    }
    if (platform === 'win32' && manifest.requires.platforms.length > 0 && !manifest.requires.platforms.includes('win32')) {
      checks.push(check('platform-benchmark', 'Platform', 'blocked', manifest.requires.platforms.join(', '), 'This official route needs a POSIX host. Use WSL2 or a Linux machine.'));
    }
    const blockers = checks.filter((item) => item.status === 'blocked');
    const warnings = checks.filter((item) => item.status === 'warn');
    benchmarks[id] = { status: worst(checks), checks, blockers: blockers.map((item) => item.id), warnings: warnings.map((item) => item.id) };
  }

  const sharedBlockers = shared.filter((item) => item.status === 'blocked').map((item) => item.id);
  return {
    checkedAt: new Date().toISOString(),
    activeModel: dshRoute ? {
      status: dshRoute.status,
      provider: dshRoute.provider,
      model: dshRoute.model,
      credentialRef: dshRoute.credentialRef,
      configured: dshRoute.configured,
    } : null,
    platform: `${platform}-${os.arch()}`,
    freeGb,
    shared,
    sharedBlockers,
    benchmarks,
    ready: Object.values(benchmarks).some((item) => item.status !== 'blocked'),
  };
}
