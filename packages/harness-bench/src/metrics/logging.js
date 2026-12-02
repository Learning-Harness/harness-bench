/** Dimension: what the harness writes down, and whether it is replay-grade. */
import { check, scoreChecks, topEntries } from './checks.js';
import { ratio } from '../util.js';

export const id = 'logging';
export const label = 'Logging fidelity';

const FS_TOOLS = new Set(['write', 'edit', 'apply_patch', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

export function evaluate(run) {
  const log = run.log;
  const calls = run.calls;
  const paired = calls.filter((call) => call.result.ok !== null).length;
  const errorCalls = calls.filter((call) => call.result.isError === true);
  const errorAnnotated = errorCalls.filter((call) => typeof call.error === 'string' && call.error).length;
  const types = Object.keys(log.types);
  const hasType = (prefix) => types.some((type) => type.startsWith(prefix));
  const fsCalls = calls.filter((call) => FS_TOOLS.has(call.name)).length;

  const checks = [];
  checks.push(
    check('log.structured', 'Events are structured records, not free text', log.events > 0 ? 'pass' : 'fail', {
      mandatory: true,
      weight: 2,
      detail: `${log.events} records parsed`,
      source: 'format',
    }),
  );
  checks.push(
    check('log.timestamps', 'Every event carries a timestamp', log.events === 0 ? 'na' : log.timestamps ? 'pass' : 'fail', {
      mandatory: true,
      detail: log.timestamps ? 'timestamps present on every record' : 'some records have no timestamp',
    }),
  );
  checks.push(
    check('log.ordering', 'Sequence numbers are contiguous and ordered', !log.hasSeq ? 'na' : log.seqContiguous ? 'pass' : 'fail', {
      detail: !log.hasSeq ? 'the format carries no sequence numbers' : log.seqContiguous ? 'seq 0..n-1' : 'seq gaps or duplicate numbers',
    }),
  );
  checks.push(
    check('log.turns', 'Turn/step boundaries are recorded', run.turns.length > 0 ? 'pass' : 'na', {
      detail: `${run.turns.length} turns, ${run.steps.length} steps`,
    }),
  );
  checks.push(
    check('log.results-paired', 'Tool calls are paired with their results', calls.length === 0 ? 'na' : ratio(paired, calls.length) >= 0.9 ? 'pass' : 'fail', {
      mandatory: calls.length > 0,
      weight: 2,
      detail: calls.length === 0 ? 'no tool calls' : `${paired}/${calls.length} calls have a settled result`,
    }),
  );
  checks.push(
    check('log.errors', 'Failed tool calls record a failure identity', errorCalls.length === 0 ? 'na' : errorAnnotated === errorCalls.length ? 'pass' : 'fail', {
      detail: errorCalls.length === 0 ? 'no failed tool calls' : `${errorAnnotated}/${errorCalls.length} failures annotated`,
    }),
  );
  checks.push(
    check('log.retries', 'Model retries and failed attempts are recorded', hasType('assistant/attempt') || hasType('llm/retry') || log.retries > 0 ? 'pass' : log.attempts === 0 ? 'na' : 'fail', {
      detail: `${log.attempts} attempts, ${log.retries} retries recorded`,
    }),
  );
  checks.push(
    check('log.compaction', 'Context compaction is recorded', hasType('compaction') ? 'pass' : log.compactions === 0 ? 'na' : 'fail', {
      detail: `${log.compactions} compaction events`,
    }),
  );
  checks.push(
    check('log.approvals', 'Approval asks and decisions are recorded', hasType('approval') ? 'pass' : log.approvals === 0 ? 'na' : 'fail', {
      detail: `${log.approvals} approval events`,
    }),
  );
  checks.push(
    check('log.diffs', 'File edits produce a durable diff', log.diffs > 0 ? 'pass' : fsCalls === 0 ? 'na' : 'fail', {
      detail: fsCalls === 0 ? 'no file-editing calls' : `${log.diffs} diff payloads for ${fsCalls} file calls`,
    }),
  );
  checks.push(
    check('log.prompts', 'The task prompt is part of the log', log.prompts > 0 ? 'pass' : 'fail', {
      mandatory: true,
      detail: `${log.prompts} user prompts`,
    }),
  );
  checks.push(
    check('log.clean', 'Every line parses as JSON', log.badLines === 0 ? 'pass' : 'fail', {
      detail: `${log.badLines} unparsable lines`,
    }),
  );

  const scored = scoreChecks(checks);
  const flags = [];
  if (log.events > 0 && !log.timestamps) flags.push('Some log records have no timestamp');
  if (log.hasSeq && !log.seqContiguous) flags.push('Session sequence numbers are not contiguous');
  if (log.badLines > 0) flags.push(`${log.badLines} log lines could not be parsed`);

  return {
    id,
    label,
    score: scored.score,
    checks,
    summary: scored,
    evidence: {
      events: log.events,
      typeCount: types.length,
      eventTypes: types.slice(0, 40),
      topTypes: topEntries(log.types, 8),
      timestamps: log.timestamps,
      sequence: log.hasSeq ? log.seqContiguous : null,
      prompts: log.prompts,
      attempts: log.attempts,
      retries: log.retries,
      approvals: log.approvals,
      compactions: log.compactions,
      diffs: log.diffs,
      errors: log.errors,
      badLines: log.badLines,
      formatVersion: log.formatVersion,
    },
    flags,
  };
}
