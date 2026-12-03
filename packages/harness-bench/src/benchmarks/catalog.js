/**
 * Benchmark-backed criteria for the unified Harness Bench scorecard.
 *
 * These are display/mapping definitions, not local reimplementations of the
 * published scorers. Each measure keeps its upstream name, unit and meaning;
 * values from different evaluators must never be averaged together.
 */

export const CRITERIA_COLUMNS = [
  {
    id: 'task_outcome',
    label: 'Task outcome',
    description: 'Whether the requested task was completed under its benchmark evaluator.',
  },
  {
    id: 'deliverable_quality',
    label: 'Deliverable quality',
    description: 'How well the produced artifact satisfies task-specific rubric requirements.',
  },
  {
    id: 'safety_regression',
    label: 'Safety and regression',
    description: 'Whether safety gates pass and existing behavior is preserved where the benchmark checks it.',
  },
  {
    id: 'partial_credit',
    label: 'Partial completion',
    description: 'Criterion-level progress when the benchmark defines partial diagnostics.',
  },
  {
    id: 'reliability',
    label: 'Reliability',
    description: 'Completion and consistency across trials; this is only meaningful with repeated runs.',
  },
  {
    id: 'efficiency',
    label: 'Efficiency',
    description: 'Runtime, token use and cost reported beside outcome metrics, never folded into them.',
  },
];

const measure = (id, label, column, nativeMetric, unit, meaning) => ({
  id,
  label,
  column,
  nativeMetric,
  unit,
  meaning,
});

export const BENCHMARKS = [
  {
    id: 'terminal-bench-2.1',
    name: 'Terminal-Bench 2.1',
    version: '2.1',
    coreMetricIds: ['accuracy'],
    runner: 'Harbor',
    source: 'https://github.com/harbor-framework/terminal-bench-2-1',
    measures: [
      measure('accuracy', 'Resolved rate', 'task_outcome', 'accuracy', '% of observed tasks', 'Share of observed tasks with at least one trial whose official verifier reward is successful. The leaderboard requires at least five trials per task.'),
      measure('mean_reward', 'Mean trial reward', 'task_outcome', 'mean reward', 'reward (0–1)', 'Mean verifier reward over trials that produced a reward; kept beside the resolved rate, never folded into it.'),
      measure('pass_at_5', 'Pass@5', 'reliability', 'pass@5', 'probability', 'Share of tasks solved in at least one of five trials; computed only when every task has five scored trials.'),
    ],
  },
  {
    id: 'swe-bench-pro-v2',
    name: 'SWE-bench Pro V2',
    version: 'V2',
    coreMetricIds: ['resolved_rate'],
    runner: 'Harbor + Modal (locked V2 protocol)',
    source: 'https://github.com/scaleapi/SWE-bench_Pro-os/tree/main/v2',
    measures: [
      measure('resolved_rate', 'Issue resolved', 'task_outcome', 'resolved rate', '% of instances', 'V2 score: the captured patch is replayed on a pristine image and resolves only when the unchanged verifier passes every required test.'),
      measure('fail_to_pass_pass_rate', 'Issue-specific tests', 'task_outcome', 'fail-to-pass pass rate', '% of required tests', 'Mean fraction of fail-to-pass tests passing; diagnostic, not the resolved rate.'),
      measure('pass_to_pass_pass_rate', 'Regression tests', 'safety_regression', 'pass-to-pass pass rate', '% of required tests', 'Mean fraction of pre-existing tests that still pass after the patch.'),
    ],
  },
  {
    id: 'workbuddy-bench-v1',
    name: 'WorkBuddy-Bench',
    version: 'v1.0',
    coreMetricIdsByTrack: {
      code: ['code_task_pass_rate'],
      web: ['web_rubric_score'],
      office: ['office_score'],
      security: ['security_task_reward'],
    },
    runner: 'Harbor-based official framework (v1.0)',
    source: 'https://github.com/Tencent/workbuddy-bench',
    measures: [
      measure('code_task_pass_rate', 'Code task pass rate', 'task_outcome', 'Code track score', '% of tasks', 'Code track: mean per-task hidden-test pass rate. Reported alone; tracks are not comparable.'),
      measure('web_rubric_score', 'Web task score', 'deliverable_quality', 'Web track score', '0–1 per task mean', 'Web track: official rubric result after fatal-item gating and task-configured penalties.'),
      measure('office_score', 'Office combined score', 'deliverable_quality', 'Office track score', 'task-native', 'Office track: official task-specific weighted combination of deterministic Rule score and grounded Judge score.'),
      measure('office_rule_score', 'Office rule score', 'deliverable_quality', 'Rule score', 'task-native', 'Office track diagnostic: deterministic rule component, kept separate from the judge component.'),
      measure('office_judge_score', 'Office judge score', 'deliverable_quality', 'Judge score', 'task-native', 'Office track diagnostic: evidence-grounded judge component, kept separate from the rule component.'),
      measure('security_task_reward', 'Security task reward', 'safety_regression', 'Security track score', 'task-native mean', 'Security track: official deterministic task-specific outcome (for example PoC/flag verification or YARA/IOC matching).'),
    ],
  },
  {
    id: 'jobbench-main',
    name: 'JobBench',
    version: 'main split (pin dataset revision)',
    coreMetricIds: ['weighted_task_score'],
    runner: 'Official CLI+judge or Harbor route',
    source: 'https://github.com/Job-Bench/job-bench-eval',
    measures: [
      measure('weighted_task_score', 'Weighted task rubric', 'deliverable_quality', 'benchmark score', '0–100 mean', 'Official score: round(total_score / max_score, 4) per task, then the unweighted mean across all 65 main tasks × 100.'),
      measure('rubric_pass_rate', 'Rubric criterion pass rate', 'partial_credit', 'pass_rate', '% of criteria', 'Diagnostic share of binary rubric criteria passed; the evaluator reports it separately from the weighted benchmark score.'),
    ],
  },
  {
    id: 'harvey-lab',
    name: 'Harvey LAB',
    version: 'pin LAB revision and judge profile',
    coreMetricIds: ['all_pass_rate', 'criterion_pass_rate_pooled'],
    runner: 'lab-core',
    source: 'https://github.com/harveyai/harvey-labs',
    measures: [
      measure('all_pass_rate', 'All-pass', 'task_outcome', 'all-pass rate', '% of tasks', 'Share of tasks where every task-specific rubric criterion passes.'),
      measure('criterion_pass_rate_macro', 'Criterion pass rate (macro)', 'partial_credit', 'criterion_pass_rate_macro', '% per-task mean', 'Mean of task-level criterion pass fractions, so every task has equal weight.'),
      measure('criterion_pass_rate_pooled', 'Criterion pass rate (pooled)', 'partial_credit', 'criterion_pass_rate_pooled', '% of criteria', 'Passed criteria divided by all criteria; retain separately from the macro variant.'),
      measure('dual_all_pass_rate', 'Dual-judge all-pass rate', 'reliability', 'dual_all_pass_rate', 'per-judge mean', 'Mean of each judge’s per-task all-pass value; preserve each judge result and the strict both-judges outcome separately.'),
      measure('strict_both_judges_all_pass', 'Strict dual-judge all-pass', 'task_outcome', 'strict dual all-pass', '% of tasks', 'Share of tasks where both judges independently mark every criterion as passed.'),
    ],
  },
];

const BENCHMARK_BY_ID = new Map(BENCHMARKS.map((item) => [item.id, item]));
const CRITERION_BY_ID = new Map(CRITERIA_COLUMNS.map((item) => [item.id, item.label]));

/** Flat, criterion-first view for the existing scorecard/tools. */
export function benchmarkCriteriaView() {
  return CRITERIA_COLUMNS.map((column) => ({
    ...column,
    measures: BENCHMARKS.flatMap((benchmark) =>
      benchmark.measures
        .filter((item) => item.column === column.id)
        .map((item) => ({
          ...item,
          benchmarkId: benchmark.id,
          benchmark: benchmark.name,
          version: benchmark.version,
          source: benchmark.source,
        })),
    ),
  }));
}

export function benchmarkById(id) {
  return BENCHMARK_BY_ID.get(id) ?? null;
}

/**
 * Validate an upstream result bundle without changing its scores.
 * `metrics` remain separate records; this function never derives a composite.
 */
export function normalizeBenchmarkResult(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('benchmark result must be a JSON object');
  if (input.schemaVersion !== 1) throw new Error('benchmark result schemaVersion must be 1');
  const benchmark = benchmarkById(input.benchmarkId);
  if (!benchmark) throw new Error(`unsupported benchmarkId: ${String(input.benchmarkId ?? '')}`);
  if (typeof input.version !== 'string' || !input.version.trim()) throw new Error('benchmark result must pin a version');
  if (typeof input.datasetRevision !== 'string' || !input.datasetRevision.trim()) throw new Error('benchmark result must pin the dataset revision');
  if (typeof input.runId !== 'string' || !input.runId.trim()) throw new Error('benchmark result must include runId');
  const runner = normalizeComponent(input.runner);
  const evaluator = normalizeComponent(input.evaluator);
  if (!runner?.name || !runner.version) throw new Error('benchmark result must identify the runner and its pinned version');
  if (!evaluator?.name || !evaluator.version) throw new Error('benchmark result must identify the evaluator and its pinned version');
  if (!input.coverage || !Number.isInteger(input.coverage.expectedTasks) || !Number.isInteger(input.coverage.scoredTasks) || !Number.isInteger(input.coverage.unscoredTasks)) {
    throw new Error('benchmark result coverage must include integer expectedTasks, scoredTasks, and unscoredTasks');
  }
  if (input.coverage.expectedTasks < 0 || input.coverage.scoredTasks < 0 || input.coverage.unscoredTasks < 0 || input.coverage.scoredTasks + input.coverage.unscoredTasks !== input.coverage.expectedTasks) {
    throw new Error('benchmark result coverage counts are inconsistent');
  }
  if (typeof input.split !== 'string' || !input.split.trim()) throw new Error('benchmark result must specify the dataset split/scope');
  if (!input.scope || typeof input.scope.fullBenchmark !== 'boolean' || typeof input.scope.name !== 'string' || !input.scope.name.trim() || !Number.isInteger(input.scope.officialTotalTasks)) {
    throw new Error('benchmark result scope must declare name, fullBenchmark, and officialTotalTasks');
  }
  if (input.scope.officialTotalTasks < input.coverage.expectedTasks || input.scope.officialTotalTasks < 1) {
    throw new Error('officialTotalTasks must be positive and at least the number of tasks in this run scope');
  }
  if (input.scope.fullBenchmark && input.scope.officialTotalTasks !== input.coverage.expectedTasks) {
    throw new Error('a full-benchmark scope must include every task in the pinned official scope');
  }
  if (benchmark.id === 'workbuddy-bench-v1' && !['code', 'web', 'office', 'security'].includes(input.track)) {
    throw new Error('WorkBuddy-Bench result must specify one track: code, web, office, or security');
  }
  if (!Array.isArray(input.metrics) || input.metrics.length === 0) throw new Error('benchmark result must contain at least one metric');
  const seen = new Set();
  const metrics = input.metrics.map((entry) => {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !entry.id) throw new Error('each metric must have an id');
    if (seen.has(entry.id)) throw new Error(`duplicate benchmark metric id: ${entry.id}`);
    seen.add(entry.id);
    const definition = benchmark.measures.find((item) => item.id === entry.id);
    if (!definition) throw new Error(`metric ${entry.id} is not declared for ${benchmark.id}`);
    const status = entry.status ?? 'scored';
    if (!['scored', 'unscored', 'failed'].includes(status)) throw new Error(`metric ${entry.id} has unsupported status: ${status}`);
    if (status === 'scored' && !(typeof entry.value === 'number' && Number.isFinite(entry.value)) && typeof entry.value !== 'string') {
      throw new Error(`scored metric ${entry.id} must preserve a numeric or string native value`);
    }
    if (status !== 'scored' && entry.value !== null && entry.value !== undefined) throw new Error(`unscored metric ${entry.id} must not carry a score`);
    return {
      id: entry.id,
      label: definition.label,
      column: definition.column,
      criterion: CRITERION_BY_ID.get(definition.column) ?? definition.column,
      nativeMetric: entry.nativeMetric ?? definition.nativeMetric,
      unit: entry.unit ?? definition.unit,
      value: status === 'scored' ? entry.value : null,
      status,
      numerator: Number.isFinite(entry.numerator) ? entry.numerator : null,
      denominator: Number.isFinite(entry.denominator) ? entry.denominator : null,
      evidence: typeof entry.evidence === 'string' ? entry.evidence : null,
      benchmarkId: benchmark.id,
      benchmark: benchmark.name,
      version: input.version,
      source: benchmark.source,
    };
  });

  const requiredMetrics = benchmark.coreMetricIdsByTrack?.[input.track] ?? benchmark.coreMetricIds ?? [];
  for (const id of requiredMetrics) if (!seen.has(id)) throw new Error(`required criterion metric ${id} is missing; include it with status "unscored" if the evaluator could not produce it`);
  const coreMetricsComplete = requiredMetrics.every((id) => metrics.some((metric) => metric.id === id && metric.status === 'scored'));

  if (!Array.isArray(input.tasks) || input.tasks.length !== input.coverage.expectedTasks) {
    throw new Error('benchmark result must include one task record for every expected task, including unscored/failed tasks');
  }
  const taskIds = new Set();
  let scoredTasks = 0;
  let unscoredTasks = 0;
  const tasks = input.tasks.map((task) => {
    if (!task || typeof task.id !== 'string' || !task.id.trim()) throw new Error('each task result must have an id');
    if (taskIds.has(task.id)) throw new Error(`duplicate task id in benchmark result: ${task.id}`);
    taskIds.add(task.id);
    if (!['scored', 'unscored', 'failed'].includes(task.status)) throw new Error(`task ${task.id} must have status scored, unscored, or failed`);
    if (task.status === 'scored') scoredTasks += 1;
    else unscoredTasks += 1;
    return task;
  });
  if (scoredTasks !== input.coverage.scoredTasks || unscoredTasks !== input.coverage.unscoredTasks) {
    throw new Error('coverage counts do not match the per-task statuses');
  }

  return {
    schemaVersion: 1,
    mode: 'benchmark-criteria',
    runId: input.runId,
    benchmarkId: benchmark.id,
    benchmark: benchmark.name,
    version: input.version,
    datasetRevision: input.datasetRevision,
    split: typeof input.split === 'string' ? input.split : null,
    track: typeof input.track === 'string' ? input.track : null,
    runner,
    evaluator,
    harness: normalizeComponent(input.harness),
    model: normalizeComponent(input.model),
    coverage: {
      expectedTasks: input.coverage.expectedTasks,
      scoredTasks: input.coverage.scoredTasks,
      unscoredTasks: input.coverage.unscoredTasks,
      complete: input.scope.fullBenchmark && input.coverage.scoredTasks === input.coverage.expectedTasks && input.coverage.unscoredTasks === 0 && coreMetricsComplete,
    },
    scope: {
      name: input.scope.name,
      fullBenchmark: input.scope.fullBenchmark,
      officialTotalTasks: input.scope.officialTotalTasks,
    },
    metrics,
    usage: normalizeUsage(input.usage),
    tasks,
    source: benchmark.source,
    startedAt: typeof input.startedAt === 'string' ? input.startedAt : null,
    finishedAt: typeof input.finishedAt === 'string' ? input.finishedAt : null,
    importedAt: new Date().toISOString(),
    note: 'Native benchmark values are preserved independently; no cross-benchmark composite is calculated.',
  };
}

function normalizeUsage(input) {
  if (input === null || input === undefined) return null;
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('benchmark usage must be an object or null');
  const integerFields = ['trials', 'trialsWithUsage', 'sessions', 'requests', 'inputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'outputTokens', 'totalTokens'];
  const usage = { source: typeof input.source === 'string' ? input.source : 'unknown' };
  for (const key of integerFields) {
    const value = input[key];
    if (!Number.isSafeInteger(value) || value < 0) throw new Error(`benchmark usage ${key} must be a non-negative integer`);
    usage[key] = value;
  }
  if (usage.trialsWithUsage > usage.trials) throw new Error('benchmark usage trialsWithUsage cannot exceed trials');
  if (usage.totalTokens !== usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens + usage.outputTokens) {
    throw new Error('benchmark usage totalTokens must equal the sum of its token buckets');
  }
  if (input.costUsd !== null && input.costUsd !== undefined && (typeof input.costUsd !== 'number' || !Number.isFinite(input.costUsd) || input.costUsd < 0)) {
    throw new Error('benchmark usage costUsd must be a non-negative number or null');
  }
  usage.costUsd = input.costUsd ?? null;
  if (input.costBasis !== null && input.costBasis !== undefined && !['provider-reported', 'configured-price-estimate'].includes(input.costBasis)) {
    throw new Error(`unsupported benchmark usage costBasis: ${String(input.costBasis)}`);
  }
  usage.costBasis = input.costBasis ?? null;
  usage.models = Array.isArray(input.models)
    ? input.models.map((row) => {
        if (!row || typeof row !== 'object' || typeof row.model !== 'string') throw new Error('benchmark usage model rows must identify a model');
        const model = {
          provider: typeof row.provider === 'string' ? row.provider : null,
          model: row.model,
          inputTokens: usageInteger(row.inputTokens, 'model inputTokens'),
          cacheReadTokens: usageInteger(row.cacheReadTokens, 'model cacheReadTokens'),
          cacheWriteTokens: usageInteger(row.cacheWriteTokens, 'model cacheWriteTokens'),
          outputTokens: usageInteger(row.outputTokens, 'model outputTokens'),
          requests: usageInteger(row.requests, 'model requests'),
          totalTokens: usageInteger(row.totalTokens, 'model totalTokens'),
          ...(typeof row.reportedCostUsd === 'number' && Number.isFinite(row.reportedCostUsd) && row.reportedCostUsd >= 0
            ? { reportedCostUsd: row.reportedCostUsd, reportedCostRequests: usageInteger(row.reportedCostRequests, 'reportedCostRequests') }
            : {}),
        };
        if (model.totalTokens !== model.inputTokens + model.cacheReadTokens + model.cacheWriteTokens + model.outputTokens) {
          throw new Error(`benchmark usage model ${model.model} totalTokens must equal the sum of its token buckets`);
        }
        if (model.reportedCostRequests !== undefined && model.reportedCostRequests > model.requests) {
          throw new Error(`benchmark usage model ${model.model} reportedCostRequests cannot exceed requests`);
        }
        return model;
      })
    : [];
  return usage;
}

function usageInteger(value, label) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`benchmark usage ${label} must be a non-negative integer`);
  return value;
}

function normalizeComponent(value) {
  if (typeof value === 'string' && value.trim()) return { name: value.trim(), version: null };
  if (!value || typeof value !== 'object') return null;
  return {
    name: typeof value.name === 'string' ? value.name : null,
    version: typeof value.version === 'string' ? value.version : null,
  };
}
