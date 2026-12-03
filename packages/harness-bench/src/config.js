/**
 * Configuration defaults and merge rules for the Harness Bench bundle.
 *
 * The bundle ships zero runtime dependencies; `Config` is not exported, so the
 * Loader passes this module's merged object through unchanged. Every tunable is
 * documented in `docs/DETAIL.md` so a user can override it in cordis.patch.yml.
 */
import os from 'node:os';
import path from 'node:path';

/** Tool taxonomy: ordered rules decide the category and owner of one tool call. */
export const DEFAULT_TAXONOMY = {
  rules: [
    { match: '^mcp__', category: 'mcp', ownerFrom: 'mcp' },
    { match: '^mcp[:_]', category: 'mcp', ownerFrom: 'mcp' },
    { tools: ['skill', 'Skill'], category: 'skill' },
    {
      tools: [
        'subagent',
        'subagent_fork',
        'send_message',
        'wait_agent',
        'list_agents',
        'interrupt_agent',
        'spawn_teammate',
        'team_task_create',
        'team_task_get',
        'team_task_list',
        'team_task_update',
        'workflow',
        'Task',
        'list_subagent_models',
      ],
      category: 'subagent',
    },
    { match: '^cordis_', category: 'plugin', owner: 'dsh-tool-cordis' },
    { match: '^harness_bench_', category: 'bench', owner: 'harness-bench' },
    { tools: ['plugin_manager', 'plugin_market'], category: 'plugin', owner: 'plugin-manager' },
    { match: '^plugin[:_]', category: 'plugin' },
    {
      tools: [
        'read',
        'read_image',
        'write',
        'edit',
        'apply_patch',
        'glob',
        'grep',
        'pwsh',
        'bash',
        'shell',
        'Read',
        'Write',
        'Edit',
        'MultiEdit',
        'NotebookEdit',
        'Glob',
        'Grep',
        'Bash',
        'WebFetch',
        'WebSearch',
        'job_list',
        'job_output',
        'job_kill',
        'todo_write',
        'present',
        'web_search',
        'web_fetch',
        'ask_user_question',
        'create_goal',
        'get_goal',
        'update_goal',
        'create_schedule',
        'schedule_create',
        'schedule_edit',
        'schedule_list',
        'schedule_view',
        'office_render',
        'office_convert',
        'office_recalculate',
        'lsp',
        'read_image',
        'working_directory',
        'propose_action',
        'load_workspace_dependencies',
      ],
      category: 'core',
    },
  ],
  /** Optional explicit tool → plugin/package attribution, e.g. { office_render: 'dsh-tool-office' }. */
  toolOwners: {},
};

export const DEFAULT_PRICES = {}; // Exact route:model -> "catalog-provider:catalog-model" mappings only; no wildcard/fallback rates.

/**
 * Weights of the harness CAPABILITY checklist (what the log records). The task
 * is not weighted here: when a task is run, its score Q is the score.
 */
export const DEFAULT_WEIGHTS = {
  tokens: 0.3,
  logging: 0.3,
  calls: 0.25,
  reproducibility: 0.15,
  // Declared in config, never observed in a log: shown, not scored.
  visualization: 0,
};

/** Two-axis weights for a finished-project audit. */
export const DEFAULT_PROJECT_WEIGHTS = {
  evidence: 0.45,
  effectiveness: 0.55,
};

export const DEFAULT_THRESHOLDS = {
  cacheHitRate: 0.3,
  contextPressure: 0.85,
  tokensPerToolCall: 20000,
  attributionCoverage: 0.8,
  tokensPerStep: 40000,
  toolErrorRate: 0.25,
};

export const DEFAULT_HARNESS_UI = {
  // Declared UI capabilities per harness name. `null` means "infer from the log".
  dsh: {
    usagePanel: true,
    toolCards: true,
    diffView: true,
    timeline: true,
    contextMeter: true,
    compactionView: true,
  },
  'claude-code': {
    usagePanel: false,
    toolCards: true,
    diffView: true,
    timeline: false,
    contextMeter: false,
    compactionView: false,
  },
  codex: {
    usagePanel: false,
    toolCards: true,
    diffView: true,
    timeline: false,
    contextMeter: false,
    compactionView: false,
  },
};

/**
 * Live (runtime) measurement. The projection fold and the turn-end rescoring
 * both run inside the Host while a session is active.
 */
export const DEFAULT_LIVE = {
  enabled: true,
  // Events retained per live session for turn-end rescoring; older events are dropped and the run is marked partial.
  maxEvents: 20000,
  // Persist the scorecard when a session closes (after at least one turn), so
  // every session leaves a saved run without a manual scan.
  saveOnDispose: true,
  // Identical tool call (name + arguments) repeated this many times in a row raises a loop alert.
  repeatCallAlert: 3,
  // Consecutive failing tool results that raise an error-streak alert.
  errorStreakAlert: 3,
};

/** Task runner (harness_bench_run): how to launch the harness on a task. */
export const DEFAULT_RUNNER = {
  // Local task runner is also opt-in; core live/log/project features need no subprocess.
  command: [],
  profile: 'headless',
  permissionMode: 'workspace-write',
  approvalPolicy: 'never',
  timeoutMs: 10 * 60 * 1000,
  // Parent of the per-run temporary workspaces (default: OS temp dir).
  workRoot: null,
  // Extra environment for the harness process (e.g. a provider key name mapping).
  env: {},
};

/** One-click official benchmark runs (see src/benchmarks/manifests.js). */
export const DEFAULT_BENCHMARK = {
  enabled: false,
  // Core mode keeps evaluator network, Harbor, and Docker provisioning inactive.
  // Native benchmark output and runner caches. Kept outside the bundle so a
  // plugin update never deletes a downloaded dataset.
  cacheDir: null,
  jobsDir: null,
  selected: [],
  model: null,
  // Harbor model endpoint allowlist for the locked SWE-bench Pro V2 protocol.
  modelHost: null,
  trialConcurrency: 2,
  trials: {},
  timeoutMs: 24 * 60 * 60 * 1000,
  networkTimeoutMs: 15000,
  allowInstall: false,
  includePreview: false,
  credentials: {
    modelEnv: 'DEEPSEEK_API_KEY',
    judgeEnv: 'JUDGE_API_KEY',
  },
  agent: {
    dshVersion: '0.2.2-rc.5',
    nodeVersion: '24.11.0',
  },
};

export const DEFAULTS = {
  dataDir: null,
  resultsDir: null,
  routePath: '/harness-bench/api',
  maxSourceBytes: 64 * 1024 * 1024,
  maxToolCalls: 2000,
  exportMarkdown: true,
  prices: DEFAULT_PRICES,
  weights: DEFAULT_WEIGHTS,
  projectWeights: DEFAULT_PROJECT_WEIGHTS,
  thresholds: DEFAULT_THRESHOLDS,
  taxonomy: DEFAULT_TAXONOMY,
  harnessUi: DEFAULT_HARNESS_UI,
  harness: {},
  live: DEFAULT_LIVE,
  runner: DEFAULT_RUNNER,
  benchmark: DEFAULT_BENCHMARK,
};

/**
 * Merge one plugin row's raw config over the defaults.
 * @param {object|undefined} raw - the Loader row's `config`.
 * @param {string} packageDir - the bundle directory (default suite/data root).
 * @returns {object} fully resolved config.
 */
export function resolveConfig(raw, packageDir) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const merged = {
    ...DEFAULTS,
    ...input,
    prices: { ...(input.prices ?? {}) },
    weights: { ...DEFAULT_WEIGHTS, ...(input.weights ?? {}) },
    projectWeights: { ...DEFAULT_PROJECT_WEIGHTS, ...(input.projectWeights ?? {}) },
    thresholds: { ...DEFAULT_THRESHOLDS, ...(input.thresholds ?? {}) },
    taxonomy: {
      ...DEFAULT_TAXONOMY,
      ...(input.taxonomy ?? {}),
      rules: input.taxonomy?.rules ?? DEFAULT_TAXONOMY.rules,
      toolOwners: { ...DEFAULT_TAXONOMY.toolOwners, ...(input.taxonomy?.toolOwners ?? {}) },
    },
    harnessUi: { ...DEFAULT_HARNESS_UI, ...(input.harnessUi ?? {}) },
    live: { ...DEFAULT_LIVE, ...(input.live ?? {}) },
    runner: { ...DEFAULT_RUNNER, ...(input.runner ?? {}) },
    benchmark: {
      ...DEFAULT_BENCHMARK,
      ...(input.benchmark ?? {}),
      credentials: { ...DEFAULT_BENCHMARK.credentials, ...(input.benchmark?.credentials ?? {}) },
      agent: { ...DEFAULT_BENCHMARK.agent, ...(input.benchmark?.agent ?? {}) },
      trials: { ...DEFAULT_BENCHMARK.trials, ...(input.benchmark?.trials ?? {}) },
    },
  };
  merged.dataDir = typeof input.dataDir === 'string' && input.dataDir ? input.dataDir : packageDir;
  merged.resultsDir =
    typeof input.resultsDir === 'string' && input.resultsDir
      ? input.resultsDir
      : path.join(os.homedir(), '.dsh', 'harness-bench');
  merged.benchmark.cacheDir =
    typeof input.benchmark?.cacheDir === 'string' && input.benchmark.cacheDir
      ? input.benchmark.cacheDir
      : path.join(merged.resultsDir, 'benchmarks');
  merged.benchmark.jobsDir =
    typeof input.benchmark?.jobsDir === 'string' && input.benchmark.jobsDir
      ? input.benchmark.jobsDir
      : path.join(merged.resultsDir, 'jobs');
  merged.routePath = normalizeRoute(merged.routePath);
  return merged;
}

function normalizeRoute(value) {
  const text = typeof value === 'string' && value.trim() ? value.trim() : DEFAULTS.routePath;
  const withSlash = text.startsWith('/') ? text : `/${text}`;
  return withSlash.replace(/\/+$/, '') || DEFAULTS.routePath;
}

/** Price entry for one exact model id; unknown models stay unpriced. */
export function priceFor(prices, model) {
  if (!model || typeof prices?.[model] !== 'object') return null;
  const price = prices[model];
  return typeof price.provider === 'string' && typeof price.model === 'string'
    && price.provider.length <= 128 && price.model.length <= 256
    && /^[a-zA-Z0-9_.:/-]+$/.test(price.provider) && /^[a-zA-Z0-9_.:/()[\] -]+$/.test(price.model)
    ? price
    : null;
}
