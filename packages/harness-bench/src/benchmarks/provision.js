/**
 * Provisioning for pinned benchmark inputs.
 *
 * Provisioning is idempotent and verifies what it installs:
 *  - a git checkout must resolve to the manifest commit;
 *  - a Hugging Face snapshot is written only after the pinned revision is
 *    fetched, and the marker records that revision;
 *  - a Harbor Hub dataset is pulled by Harbor itself, so the job lock (not a
 *    guessed revision) is the provenance recorded in the run manifest.
 *
 * Nothing here writes a credential. `onLine` receives redacted output only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { runProcess } from './process.js';
import { redact } from './redact.js';
import { resolveTemplate } from './manifests.js';

export function cachePaths(config, benchmarkId) {
  const root = config.benchmark.cacheDir;
  return {
    root,
    repo: path.join(root, 'sources', benchmarkId),
    dataset: path.join(root, 'datasets', benchmarkId),
    jobs: path.join(config.benchmark.jobsDir, benchmarkId),
  };
}

function markerFile(config, benchmarkId) {
  return path.join(cachePaths(config, benchmarkId).dataset, '.ready.json');
}

function readMarker(config, benchmarkId) {
  try {
    return JSON.parse(fs.readFileSync(markerFile(config, benchmarkId), 'utf8'));
  } catch {
    return null;
  }
}

async function gitHead(repo) {
  const result = await runProcess({ command: 'git', args: ['-C', repo, 'rev-parse', 'HEAD'], timeoutMs: 15000 });
  return result.ok ? result.stdout.trim() : null;
}

function isGit(dir) {
  try {
    return fs.statSync(path.join(dir, '.git')).isDirectory() || fs.statSync(path.join(dir, '.git')).isFile();
  } catch {
    return false;
  }
}

/**
 * @param {object} options
 * @param {object} options.manifest
 * @param {object} options.config
 * @param {string[]} [options.secrets]
 * @param {AbortSignal} [options.signal]
 * @param {(line:string)=>void} [options.onLine]
 * @param {(cmd:string,args:string[],opts?:object)=>Promise<object>} [options.run]
 */
export async function provisionBenchmark(options) {
  const { manifest, config, secrets = [], signal, onLine } = options;
  const run = options.run ?? ((cmd, args, opts) => runProcess({ command: cmd, args, timeoutMs: opts?.timeoutMs, cwd: opts?.cwd, env: opts?.env, signal, onLine, secrets }));
  const readHead = options.gitHead ?? gitHead;
  const paths = cachePaths(config, manifest.id);
  const steps = [];
  const blockers = [];

  if (!config.benchmark.allowInstall) {
    return { ok: false, skipped: true, steps, blockers: ['provisioning is disabled (benchmark.allowInstall=false)'], paths };
  }

  fs.mkdirSync(paths.root, { recursive: true });
  fs.mkdirSync(paths.dataset, { recursive: true });
  fs.mkdirSync(paths.jobs, { recursive: true });

  const vars = {
    cache: paths.root,
    repo: paths.repo,
    dataset: paths.dataset,
    jobs: paths.jobs,
  };
  const runStep = async (step) => {
    let command;
    let args;
    try {
      [command, ...args] = resolveTemplate(step.command, vars);
    } catch (error) {
      blockers.push(`${step.label}: ${error.message}`);
      steps.push({ label: step.label, status: 'failed', detail: error.message });
      return false;
    }
    const result = await run(command, args, { timeoutMs: step.timeoutMs, cwd: step.cwd ? resolveTemplate(step.cwd, vars) : undefined });
    steps.push({ label: step.label, status: result.ok ? 'done' : 'failed', detail: result.ok ? null : redact(result.stderr || `exit ${result.code}`, secrets) });
    if (!result.ok) blockers.push(`${step.label} failed`);
    return result.ok;
  };

  // Runner installation is independent of where the benchmark dataset lives.
  // Reconcile any runner checkout first so repeat runs do not try to clone
  // into an existing directory (notably WorkBuddy and JobBench).
  const installSteps = manifest.runner.install ?? [];
  const isGitStep = (step) =>
    /clone|checkout/i.test(step.label) ||
    (Array.isArray(step.command) && step.command.some((part) => /^(clone|checkout)$/i.test(String(part))));
  const isCheckoutStep = (step) =>
    /checkout/i.test(step.label) ||
    (Array.isArray(step.command) && step.command.some((part) => /^checkout$/i.test(String(part))));
  const gitSteps = installSteps.filter(isGitStep);
  const runnerSteps = installSteps.filter((step) => !gitSteps.includes(step));

  if (gitSteps.length > 0) {
    const checkoutStep = gitSteps.find(isCheckoutStep);
    const expectedRevision = checkoutStep
      ? resolveTemplate(checkoutStep.command, vars).at(-1)
      : manifest.dataset.revision;
    if (isGit(paths.repo)) {
      const head = await readHead(paths.repo);
      if (head === expectedRevision) {
        steps.push({ label: 'Pinned runner checkout', status: 'present', detail: head });
      } else {
        steps.push({ label: 'Pinned runner checkout', status: 'warn', detail: `found ${head ?? 'unknown'}, checking out ${expectedRevision}` });
        const fetch = await run('git', ['-C', paths.repo, 'fetch', '--all', '--tags'], { timeoutMs: 30 * 60 * 1000 });
        if (!fetch.ok) blockers.push(`git fetch failed: ${fetch.stderr || fetch.code}`);
        for (const step of gitSteps.filter(isCheckoutStep)) {
          if (!(await runStep(step))) break;
        }
        const checkedOut = await readHead(paths.repo);
        if (checkedOut !== expectedRevision) blockers.push(`runner checkout is ${checkedOut ?? 'missing'}, expected ${expectedRevision}`);
      }
    } else if (fs.existsSync(paths.repo)) {
      // Preserve anything at this path; never recursively remove a cache.
      blockers.push(`repository path exists but is not a Git checkout: ${paths.repo}`);
    } else {
      for (const step of gitSteps) if (!(await runStep(step))) break;
      const checkedOut = await readHead(paths.repo);
      if (checkedOut !== expectedRevision) blockers.push(`runner checkout is ${checkedOut ?? 'missing'}, expected ${expectedRevision}`);
    }
  }

  if (manifest.dataset.kind === 'git') {
    const head = await readHead(paths.repo);
    if (head !== manifest.dataset.revision) blockers.push(`dataset checkout is ${head ?? 'missing'}, expected ${manifest.dataset.revision}`);
    else steps.push({ label: 'Dataset revision verified', status: 'done', detail: head });
    if (blockers.length === 0) {
      for (const step of runnerSteps) if (!(await runStep(step))) break;
    }
  } else if (manifest.dataset.kind === 'huggingface') {
    const marker = readMarker(config, manifest.id);
    if (marker?.revision === manifest.dataset.revision && fs.existsSync(marker.path ?? paths.dataset)) {
      steps.push({ label: 'Dataset snapshot', status: 'present', detail: manifest.dataset.revision });
    } else {
      const uvx = await run('uvx', ['--version'], { timeoutMs: 15000 });
      if (!uvx.ok) {
        blockers.push('uvx is required to download the pinned Hugging Face snapshot');
      } else {
        const args = [
          '--from',
          'huggingface_hub[hf_transfer]',
          'hf',
          'download',
          manifest.dataset.id,
          '--repo-type',
          'dataset',
          '--revision',
          manifest.dataset.revision,
          '--local-dir',
          paths.dataset,
        ];
        const result = await run('uvx', args, { timeoutMs: 4 * 60 * 60 * 1000 });
        steps.push({ label: 'Dataset snapshot', status: result.ok ? 'done' : 'failed', detail: result.ok ? manifest.dataset.revision : redact(result.stderr || `exit ${result.code}`, secrets) });
        if (!result.ok) blockers.push('Hugging Face snapshot download failed');
        else fs.writeFileSync(markerFile(config, manifest.id), JSON.stringify({ id: manifest.dataset.id, revision: manifest.dataset.revision, path: paths.dataset, at: new Date().toISOString() }, null, 2));
      }
    }
    if (blockers.length === 0) {
      for (const step of runnerSteps) if (!(await runStep(step))) break;
    }
  } else {
    steps.push({ label: 'Dataset snapshot', status: 'deferred', detail: 'Harbor pulls the Hub dataset; the job lock records the resolved revision.' });
    for (const step of runnerSteps) if (!(await runStep(step))) break;
  }

  const ok = blockers.length === 0;
  if (ok) {
    fs.writeFileSync(
      path.join(paths.root, `${manifest.id}.provisioned.json`),
      JSON.stringify({ benchmarkId: manifest.id, at: new Date().toISOString(), datasetRevision: manifest.dataset.revision, steps }, null, 2),
    );
  }
  return { ok, skipped: false, steps, blockers, paths };
}
