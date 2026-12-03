/**
 * Shared normalization for adapters that consume a Harbor job.
 *
 * The returned object is validated by `normalizeBenchmarkResult` before it is
 * stored, so an adapter cannot quietly add a metric the catalog does not
 * declare, invent coverage, or turn a missing trial into a zero.
 */
import { normalizeBenchmarkResult } from '../catalog.js';
import { groupTrials } from './harbor-result.js';

export function metric(id, value, { status = 'scored', numerator = null, denominator = null, evidence = null, unit = null } = {}) {
  return {
    id,
    value: status === 'scored' ? value : null,
    status,
    numerator,
    denominator,
    evidence,
    ...(unit ? { unit } : {}),
  };
}

export function taskRecords(groups) {
  return groups.map((group) => ({
    id: group.id,
    status: group.status,
    trials: group.trials,
    scoredTrials: group.scoredTrials,
    successes: group.successes,
    meanReward: group.meanReward,
    evidence: `Harbor task ${group.id}: ${group.successes}/${group.scoredTrials} successful trial(s)`,
    ...(group.errors.length > 0 ? { errors: group.errors } : {}),
  }));
}

/**
 * @param {object} options
 * @param {object} options.manifest
 * @param {object[]} options.trials Harbor TrialResult objects
 * @param {object|null} options.job Harbor JobResult
 * @param {string} options.runId
 * @param {object} options.scope {name, fullBenchmark, officialTotalTasks, expectedTasks?}
 * @param {Array} options.metrics raw metric entries
 * @param {string} options.model
 * @param {string} [options.track]
 * @param {string} [options.datasetRevision]
 * @param {string} [options.evaluatorVersion]
 * @param {string[]} [options.requiredMetrics]
 * @param {object} [options.harness]
 */
export function buildHarborResult(options) {
  const {
    manifest,
    trials,
    job,
    runId,
    scope,
    metrics,
    model,
    track = null,
    datasetRevision,
    evaluatorVersion,
    requiredMetrics,
    harness,
    usage = null,
  } = options;
  const groups = options.groups ?? groupTrials(trials);
  const expected = Number.isInteger(scope.expectedTasks) ? scope.expectedTasks : groups.length;
  const scored = groups.filter((group) => group.status === 'scored').length;
  const failed = groups.filter((group) => group.status === 'failed').length;
  const unscored = groups.filter((group) => group.status === 'unscored').length + Math.max(0, expected - groups.length);
  const coreComplete = (requiredMetrics ?? []).every((id) => metrics.some((item) => item.id === id && item.status === 'scored'));
  const raw = {
    schemaVersion: 1,
    benchmarkId: manifest.id,
    version: options.version ?? manifest.version,
    datasetRevision: datasetRevision ?? manifest.dataset.revision,
    split: options.split ?? manifest.dataset.split,
    runId,
    runner: { name: manifest.runner.name, version: manifest.runner.version },
    evaluator: { name: manifest.evaluator.name, version: evaluatorVersion ?? manifest.evaluator.version },
    harness: harness ?? { name: 'DSH', version: null },
    model: { name: model, version: null },
    scope: {
      name: scope.name,
      fullBenchmark: scope.fullBenchmark === true,
      officialTotalTasks: scope.officialTotalTasks ?? manifest.dataset.totalTasks,
    },
    coverage: {
      expectedTasks: expected,
      scoredTasks: scored,
      unscoredTasks: unscored + failed,
    },
    metrics,
    usage,
    tasks: taskRecords(groups),
    startedAt: job?.started_at ?? null,
    finishedAt: job?.finished_at ?? null,
    ...(track ? { track } : {}),
  };
  const normalized = normalizeBenchmarkResult(raw);
  normalized.coverage.complete =
    normalized.scope.fullBenchmark &&
    normalized.coverage.scoredTasks === normalized.coverage.expectedTasks &&
    normalized.coverage.unscoredTasks === 0 &&
    coreComplete;
  return normalized;
}

/** A task is complete only when every official task is present and scored. */
export function fullScope(officialTotal, groups) {
  const complete = groups.length === officialTotal && groups.every((group) => group.status === 'scored');
  return {
    name: complete ? 'full official task set' : `observed ${groups.length} of ${officialTotal} official tasks`,
    fullBenchmark: complete,
    officialTotalTasks: officialTotal,
  };
}
