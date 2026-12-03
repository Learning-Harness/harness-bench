/**
 * Pinned benchmark manifests.
 *
 * Every value here comes from the official source named beside it. A revision
 * is an immutable commit, release tag, or dataset digest; "main"/"latest" is
 * never treated as a pin. The plugin refuses to report a full benchmark result
 * when the job did not cover the official task population.
 *
 * `support.state` is deliberately conservative:
 *   ready    - the official runner, verifier and a DSH sandbox agent are wired
 *              and the adapter has been exercised at least against fixtures.
 *   preview  - the command and parser are wired, but the official execution
 *              route cannot yet host DSH without an upstream-specific adapter;
 *              a run records `blocked` instead of inventing a score.
 *   planned  - no executable route; only the metadata is kept.
 */

export const HARBOR_VERSION = '0.27.0';
export const DSH_VERSION = '0.2.2-rc.5';
export const NODE_VERSION = '24.11.0';

const pkg = (name) => ({ name, version: null });

/** Placeholders are resolved by `resolveTemplate`; unknown keys throw. */
export const BENCHMARK_MANIFESTS = [
  {
    id: 'terminal-bench-2.1',
    name: 'Terminal-Bench 2.1',
    version: '2.1',
    adapter: 'terminal-bench',
    source: 'https://github.com/harbor-framework/terminal-bench-2-1',
    docs: 'https://www.tbench.ai/leaderboard/terminal-bench/2.1',
    license: 'Apache-2.0 (upstream repository)',
    support: {
      state: 'ready',
      reason:
        'Harbor + a Harbor-installed DSH agent run each task inside its container; the task verifier is the official scoring authority. At least 5 trials per task are required for a leaderboard-comparable result.',
    },
    dataset: {
      kind: 'harbor-hub',
      id: 'terminal-bench/terminal-bench-2-1',
      revision: 'latest (Harbor records the resolved lock in the job directory; pin the lock digest in the run manifest)',
      url: 'https://hub.harborframework.com/datasets/terminal-bench/terminal-bench-2-1/latest',
      totalTasks: 89,
      split: 'full',
      sizeGb: 25,
    },
    runner: {
      name: 'Harbor',
      version: HARBOR_VERSION,
      install: [
        {
          label: 'Install Harbor',
          command: ['uv', 'tool', 'install', `harbor==${HARBOR_VERSION}`],
          timeoutMs: 15 * 60 * 1000,
        },
      ],
    },
    evaluator: {
      name: 'Terminal-Bench 2.1 task verifier',
      version: '2.1',
      artifact: 'Harbor JobResult v1 (trial_results[].verifier_result.rewards)',
      docs: 'https://github.com/harbor-framework/terminal-bench-2-1',
    },
    sandbox: {
      provider: 'docker',
      network: 'Task-defined; Harbor applies the task environment policy.',
      agentPlacement: 'installed',
    },
    requires: {
      commands: ['uv', 'docker'],
      credentials: ['DEEPSEEK_API_KEY'],
      diskGb: 25,
      platforms: ['win32', 'linux', 'darwin'],
    },
    trials: 5,
    command: {
      argv: [
        'harbor',
        'run',
        '-d',
        'terminal-bench/terminal-bench-2-1',
        '-a',
        '{agent}',
        '-m',
        '{model}',
        '-n',
        '{concurrency}',
        '-k',
        '{trials}',
        '-o',
        '{jobs}',
        '--job-name',
        '{job}',
      ],
      cwd: '{cache}',
      env: { PYTHONPATH: '{sandboxAgentDir}' },
    },
    scope: { fullArgs: [], smokeArgs: ['-l', '3'], officialTotalTasks: 89 },
  },
  {
    id: 'swe-bench-pro-v2',
    name: 'SWE-bench Pro V2',
    version: 'V2',
    adapter: 'swe-bench-pro-v2',
    source: 'https://github.com/scaleapi/SWE-bench_Pro-os/tree/main/v2',
    docs: 'https://labs.scale.com/leaderboard/swe_bench_pro_public_v2?tab=full',
    license: 'Upstream repository terms',
    support: {
      state: 'ready',
      reason:
        'Runs the official two-phase V2 protocol: DSH runs with network limited to the DeepSeek endpoint, captures model.patch, and the pinned PatchReplayAgent re-grades it on a pristine task image. A real-task smoke is still needed on a configured Modal host before reporting results.',
    },
    dataset: {
      kind: 'git',
      id: 'scaleapi/SWE-bench_Pro-os',
      revision: '66f92766bba642462d4bbe5479e83f91f9211862',
      url: 'https://github.com/scaleapi/SWE-bench_Pro-os',
      totalTasks: 642,
      hard51: 51,
      split: 'v2/tasks (HARD-51 is a separate subset)',
      sizeGb: 120,
    },
    runner: {
      name: 'Harbor (Modal)',
      version: '0.22.0',
      install: [
        {
          label: 'Install Harbor with Modal',
          command: ['uvx', '--from', 'harbor[modal]==0.22.0', 'harbor', '--version'],
          timeoutMs: 20 * 60 * 1000,
        },
        {
          label: 'Fetch SWE-bench Pro V2 at the pinned commit',
          command: ['git', '-c', 'http.sslBackend=openssl', 'clone', 'https://github.com/scaleapi/SWE-bench_Pro-os', '{repo}'],
          timeoutMs: 30 * 60 * 1000,
        },
        {
          label: 'Check out the pinned commit',
          command: ['git', '-C', '{repo}', 'checkout', '66f92766bba642462d4bbe5479e83f91f9211862'],
          timeoutMs: 5 * 60 * 1000,
        },
        {
          label: 'Verify dataset checksums',
          command: ['bash', '-lc', 'cd "{repo}/v2" && shasum -a 256 -c SHA256SUMS'],
          timeoutMs: 30 * 60 * 1000,
        },
      ],
    },
    evaluator: {
      name: 'SWE-bench Pro V2 patch replay verifier',
      version: 'V2 @ 66f9276',
      artifact: 'Harbor JobResult v1 from the regrade job',
      docs: 'https://github.com/scaleapi/SWE-bench_Pro-os/blob/main/v2/README.md',
    },
    sandbox: {
      provider: 'modal',
      network:
        'Agent phase no-network; only the model endpoint allowlisted. Modal >= 1.5.1 is required for the per-phase policy.',
      agentPlacement: 'locked',
    },
    requires: {
      commands: ['uv', 'git', 'bash', 'docker'],
      credentials: ['DEEPSEEK_API_KEY', 'MODAL_TOKEN_ID', 'MODAL_TOKEN_SECRET'],
      diskGb: 120,
      platforms: ['linux', 'darwin'],
    },
    trials: 1,
    command: {
      argv: [
        'harbor',
        'run',
        '-p',
        '{repo}/v2/tasks',
        '-e',
        'modal',
        '-n',
        '{concurrency}',
        '-a',
        '{agent}',
        '-m',
        '{model}',
        '--allow-agent-host',
        '{modelHost}',
        '-o',
        '{jobs}',
        '--job-name',
        '{job}',
      ],
      cwd: '{repo}',
      env: { PYTHONPATH: '{repo}/v2/tooling;{sandboxAgentDir}' },
    },
    scope: { fullArgs: [], smokeArgs: ['-l', '1'], officialTotalTasks: 642 },
  },
  {
    id: 'workbuddy-bench-v1',
    name: 'WorkBuddy-Bench',
    version: 'v1.0 (dataset revision 3e8ad83)',
    adapter: 'workbuddy',
    source: 'https://github.com/Tencent/workbuddy-bench',
    docs: 'https://workbuddybench.com/',
    license: 'Tencent license',
    support: {
      state: 'ready',
      reason:
        'Registers DSH as a custom Harbor harness through WorkBuddy-Bench configs, downloads and checksum-verifies the pinned track archives, and invokes the official runner/evaluator separately for Code, Web, Office, and Security. A real-task smoke is still needed before reporting results.',
    },
    dataset: {
      kind: 'huggingface',
      id: 'tencent/workbuddy-bench',
      revision: '3e8ad839685c589d83a1dd60fe2d15eabb75f27a',
      url: 'https://huggingface.co/datasets/tencent/workbuddy-bench',
      totalTasks: 260,
      tracks: {
        code: 80,
        web: 70,
        office: 50,
        security: 60,
      },
      split: 'v1.0: code / web / office / security',
      sizeGb: 40,
    },
    runner: {
      name: 'WorkBuddy-Bench framework (Harbor)',
      version: 'a4ef69c',
      install: [
        {
          label: 'Fetch WorkBuddy-Bench at the pinned commit',
          command: ['git', '-c', 'http.sslBackend=openssl', 'clone', 'https://github.com/Tencent/workbuddy-bench', '{repo}'],
          timeoutMs: 30 * 60 * 1000,
        },
        {
          label: 'Check out the pinned commit',
          command: ['git', '-C', '{repo}', 'checkout', 'a4ef69ca0615a40b442c8f162361ab504b51bc4f'],
          timeoutMs: 5 * 60 * 1000,
        },
        {
          label: 'Install the framework',
          command: ['bash', '-lc', 'cd "{repo}" && uv sync'],
          timeoutMs: 30 * 60 * 1000,
        },
        {
          label: 'Extract the pinned WorkBuddy dataset archives',
          command: [
            'bash',
            '-lc',
            'set -euo pipefail; cd "{repo}"; mkdir -p datasets; for subset in code web office sec; do name="wb-bench-$subset-v1.0"; archive="{dataset}/$name.tar.gz"; test -f "$archive" || { echo "missing pinned archive: $archive" >&2; exit 1; }; grep "  $name.tar.gz$" "{dataset}/SHA256SUMS" | (cd "{dataset}" && sha256sum -c -); if [ -d "datasets/$name" ]; then echo "keep existing dataset $name"; continue; fi; stage="$(mktemp -d)"; tar -xzf "$archive" -C "$stage"; test -d "$stage/$name"; mv "$stage/$name" "datasets/$name"; rm -rf "$stage"; done',
          ],
          timeoutMs: 60 * 60 * 1000,
        },
      ],
    },
    evaluator: {
      name: 'WorkBuddy-Bench track verifier (Code tests / Web rubric / Office rule+judge / Security native)',
      version: 'v1.0',
      artifact: 'per-task reward.json and score.json under results/',
      docs: 'https://github.com/Tencent/workbuddy-bench/blob/main/configs/README.md',
    },
    sandbox: {
      provider: 'docker',
      network: 'Task-defined; the framework launches fresh containers per task.',
      agentPlacement: 'installed',
    },
    requires: {
      commands: ['uv', 'git', 'bash', 'docker'],
      credentials: ['DEEPSEEK_API_KEY'],
      diskGb: 40,
      platforms: ['linux', 'darwin'],
    },
    trials: 1,
    command: {
      argv: ['bash', '-lc', 'cd "{repo}" && uv run ./scripts/run.sh --job "{jobSlug}"'],
      cwd: '{repo}',
      env: {},
    },
    scope: { fullArgs: [], smokeArgs: [], officialTotalTasks: 260 },
    tracks: ['code', 'web', 'office', 'security'],
  },
  {
    id: 'jobbench-main',
    name: 'JobBench',
    version: 'main @ 660b33a (dataset 63da70a)',
    adapter: 'jobbench',
    source: 'https://github.com/Job-Bench/job-bench-eval',
    docs: 'https://job-bench.github.io/',
    license: 'Upstream repository terms',
    support: {
      state: 'ready',
      reason:
        'Uses JobBench’s official Harbor route with a custom DSH installed agent and the benchmark’s xAI Grok judge. The judge key and model key are passed only to the runner process/container. A real-task smoke is still needed before reporting results.',
    },
    dataset: {
      kind: 'huggingface',
      provisionedByRunner: true,
      id: 'JobBench/job-bench',
      revision: '63da70a21cd45caaa3fb0769701fe0c1bbff58de',
      url: 'https://huggingface.co/datasets/JobBench/job-bench',
      totalTasks: 65,
      splits: { main: 65, easy: 63 },
      split: 'main',
      sizeGb: 15,
    },
    runner: {
      name: 'JobBench Harbor evaluation',
      version: '660b33a',
      install: [
        {
          label: 'Fetch JobBench at the pinned commit',
          command: ['git', '-c', 'http.sslBackend=openssl', 'clone', 'https://github.com/Job-Bench/job-bench-eval', '{repo}'],
          timeoutMs: 30 * 60 * 1000,
        },
        {
          label: 'Check out the pinned commit',
          command: ['git', '-C', '{repo}', 'checkout', '660b33a86ed032559df0b2fdc1ad38cf7ceb83f3'],
          timeoutMs: 5 * 60 * 1000,
        },
        {
          label: 'Prepare Harbor route and datasets',
          command: ['bash', '-lc', 'cd "{repo}" && ./harbor/setup.sh --revision "{datasetRevision}"'],
          timeoutMs: 60 * 60 * 1000,
        },
      ],
    },
    evaluator: {
      name: 'JobBench weighted rubric judge (xAI grok-4.3)',
      version: 'main @ 660b33a',
      artifact: 'eval_result/ per task with per-block rubric results',
      docs: 'https://github.com/Job-Bench/job-bench-eval/blob/main/harbor/README.md',
    },
    sandbox: {
      provider: 'docker',
      network: 'Task-defined; some tasks need live web search, which the selected agent must provide.',
      agentPlacement: 'installed',
    },
    requires: {
      commands: ['uv', 'git', 'bash', 'jq', 'docker'],
      credentials: ['DEEPSEEK_API_KEY', 'JUDGE_API_KEY'],
      diskGb: 15,
      platforms: ['linux', 'darwin'],
    },
    trials: 1,
    command: {
      argv: ['bash', '-lc', 'cd "{repo}" && ./harbor/eval.sh --split main -a "{agent}" -m "{model}"'],
      cwd: '{repo}',
      env: { PYTHONPATH: '{sandboxAgentDir}' },
    },
    scope: { fullArgs: [], smokeArgs: ['-l', '2'], officialTotalTasks: 65 },
  },
  {
    id: 'harvey-lab',
    name: 'Harvey LAB',
    version: 'v1.3.0 @ ea35f83',
    adapter: 'harvey-lab',
    source: 'https://github.com/harveyai/harvey-labs',
    docs: 'https://github.com/harveyai/harvey-labs/blob/main/docs/eval-strategies.md',
    license: 'MIT',
    support: {
      state: 'preview',
      reason:
        'LAB runs its own in-process agent loop and tool executor, so an external CLI harness cannot be dropped in. The evaluator can still grade DSH-produced deliverables (all-pass + criterion pass rate), but that output-import path and the pinned dual-judge profile are not yet implemented for a one-click run.',
    },
    dataset: {
      kind: 'git',
      id: 'harveyai/harvey-labs',
      revision: 'ea35f83a173b0f44bffe16240de898167c8ad175',
      url: 'https://github.com/harveyai/harvey-labs',
      totalTasks: 2010,
      split: 'tasks/** (practice areas)',
      sizeGb: 60,
    },
    runner: {
      name: 'lab-core',
      version: 'v1.3.0',
      install: [
        {
          label: 'Fetch Harvey LAB at the pinned commit',
          command: ['git', '-c', 'http.sslBackend=openssl', 'clone', 'https://github.com/harveyai/harvey-labs', '{repo}'],
          timeoutMs: 60 * 60 * 1000,
        },
        {
          label: 'Check out the pinned commit',
          command: ['git', '-C', '{repo}', 'checkout', 'ea35f83a173b0f44bffe16240de898167c8ad175'],
          timeoutMs: 5 * 60 * 1000,
        },
        {
          label: 'Install lab-core and document tooling',
          command: ['bash', '-lc', 'cd "{repo}" && uv sync'],
          timeoutMs: 30 * 60 * 1000,
        },
      ],
    },
    evaluator: {
      name: 'LAB dual-judge rubric evaluator',
      version: 'v1.3.0 (Sonnet 4.6 + GPT-5.5 profile)',
      artifact: 'scores_dual.json and per-criterion judge output',
      docs: 'https://github.com/harveyai/harvey-labs/blob/main/docs/eval-strategies.md',
    },
    sandbox: {
      provider: 'podman',
      network: 'Per-task Podman sandbox with --network=none.',
      agentPlacement: 'in-process',
    },
    requires: {
      commands: ['uv', 'git', 'bash', 'podman', 'pandoc'],
      credentials: ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY'],
      diskGb: 60,
      platforms: ['linux', 'darwin'],
    },
    trials: 1,
    command: {
      argv: ['bash', '-lc', 'cd "{repo}" && uv run python -m lab_core.harness.run --model "{model}" --task "{labTask}"'],
      cwd: '{repo}',
      env: {},
    },
    scope: { fullArgs: [], smokeArgs: [], officialTotalTasks: 2010 },
  },
];

const BY_ID = new Map(BENCHMARK_MANIFESTS.map((item) => [item.id, item]));

export function benchmarkManifest(id) {
  return BY_ID.get(id) ?? null;
}

export function defaultBenchmarkIds() {
  return BENCHMARK_MANIFESTS.filter((item) => item.support.state !== 'planned').map((item) => item.id);
}

export function runnableBenchmarkIds({ includePreview = false } = {}) {
  return BENCHMARK_MANIFESTS.filter((item) => item.support.state === 'ready' || (includePreview && item.support.state === 'preview')).map(
    (item) => item.id,
  );
}

/**
 * Resolve `{placeholders}` in an argv/env template.
 * A missing or empty value throws: a benchmark command must never silently
 * run with a blank model, job name or agent path.
 */
export function resolveTemplate(value, vars) {
  if (typeof value === 'string') {
    return value.replace(/\{([A-Za-z][A-Za-z0-9]*)\}/g, (_match, key) => {
      const resolved = vars[key];
      if (resolved === undefined || resolved === null || String(resolved).trim() === '') {
        throw new Error(`benchmark variable "${key}" is not configured`);
      }
      return String(resolved);
    });
  }
  if (Array.isArray(value)) return value.map((item) => resolveTemplate(item, vars));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = resolveTemplate(item, vars);
    return out;
  }
  return value;
}

/** Stable identity of a pinned benchmark, recorded in every run manifest. */
export function manifestIdentity(manifest) {
  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    source: manifest.source,
    dataset: {
      id: manifest.dataset.id,
      revision: manifest.dataset.revision,
      split: manifest.dataset.split,
      totalTasks: manifest.dataset.totalTasks,
    },
    runner: { name: manifest.runner.name, version: manifest.runner.version },
    evaluator: { name: manifest.evaluator.name, version: manifest.evaluator.version },
    sandbox: { ...manifest.sandbox },
    support: { ...manifest.support },
  };
}

export { pkg };
