/** Dimension: can another person re-run or re-analyze this exact run? */
import { check, scoreChecks } from './checks.js';

export const id = 'reproducibility';
export const label = 'Reproducibility';

export function evaluate(run) {
  const harness = run.harness;
  const source = run.meta.source ?? {};

  const checks = [];
  checks.push(
    check('repro.harness-identity', 'Harness name and version are recorded', harness.name && harness.version ? 'pass' : 'fail', {
      mandatory: true,
      weight: 2,
      detail: `${harness.name ?? 'unknown'} ${harness.version ?? '(no version)'}`,
    }),
  );
  checks.push(
    check('repro.route', 'Provider and model are recorded', harness.provider && harness.model ? 'pass' : 'fail', {
      mandatory: true,
      weight: 2,
      detail: `${harness.provider ?? '?'} / ${harness.model ?? '?'}`,
    }),
  );
  checks.push(
    check('repro.cwd', 'The working directory is recorded', harness.cwd ? 'pass' : 'fail', {
      detail: harness.cwd ?? 'missing',
    }),
  );
  checks.push(
    check('repro.digest', 'The source log is content-addressed', source.sha256 ? 'pass' : 'fail', {
      detail: source.sha256 ? `sha256:${String(source.sha256).slice(0, 12)}…` : 'no digest',
    }),
  );
  checks.push(
    check('repro.window', 'The run window is recorded', Number.isFinite(run.startedAt) && Number.isFinite(run.endedAt) ? 'pass' : 'fail', {
      detail: run.startedAt ? `${new Date(run.startedAt).toISOString()} → ${new Date(run.endedAt).toISOString()}` : 'missing timestamps',
    }),
  );
  // Re-running needs the request as sent, not just the model name.
  const capture = run.capture;
  checks.push(
    check('repro.request-config', 'Request settings (max tokens, reasoning effort…) are recorded', !capture ? 'na' : capture.requestConfig > 0 ? 'pass' : 'fail', {
      detail: !capture ? 'adapter cannot inspect requests' : `${capture.requestConfig} request headers with settings`,
    }),
  );
  checks.push(
    check('repro.tools-manifest', 'The tool list offered to the model is recorded', !capture ? 'na' : capture.toolsManifest > 0 ? 'pass' : 'fail', {
      detail: !capture ? 'adapter cannot inspect requests' : `${capture.toolsManifest} tool manifests`,
    }),
  );
  checks.push(
    check('repro.system-prompt', 'The system prompt is recorded', !capture ? 'na' : capture.systemPrompt > 0 ? 'pass' : 'fail', {
      detail: !capture ? 'adapter cannot inspect messages' : `${capture.systemPrompt} system messages`,
    }),
  );
  checks.push(
    check('repro.format', 'A declared log format is recorded', source.adapter ? 'pass' : 'fail', {
      detail: source.adapter ? `adapter: ${source.adapter}` : 'adapter unknown',
      source: 'format',
    }),
  );
  checks.push(
    check('repro.task-link', 'The run is linked to a benchmark task', run.meta.task?.id ? 'pass' : 'na', {
      detail: run.meta.task?.id ? `${run.meta.task.suite}/${run.meta.task.id}` : 'ad-hoc scan without a task',
    }),
  );

  const scored = scoreChecks(checks);
  return {
    id,
    label,
    score: scored.score,
    checks,
    summary: scored,
    evidence: {
      harness: harness.name,
      version: harness.version,
      provider: harness.provider,
      model: harness.model,
      cwd: harness.cwd,
      digest: source.sha256 ? `sha256:${source.sha256}` : null,
      adapter: source.adapter,
      startedAt: run.startedAt,
      endedAt: run.endedAt,
      durationMs: run.durationMs,
      task: run.meta.task?.id ?? null,
    },
    flags: [],
  };
}
