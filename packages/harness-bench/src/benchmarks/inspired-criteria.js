/**
 * Lightweight task indicators inspired by published benchmark dimensions.
 * These are local diagnostics, not official benchmark scores or evaluator output.
 */

export const INSPIRED_CRITERIA = [
  { id: 'task_resolution', label: 'Task resolution', group: 'Task outcome', unit: 'pass / fail' },
  { id: 'functional_tests', label: 'Functional tests', group: 'Correctness', unit: 'pass / fail' },
  { id: 'deliverable_requirement', label: 'Deliverable requirement', group: 'Quality', unit: 'pass / fail' },
  { id: 'rubric_coverage', label: 'Rubric criteria passed', group: 'Partial completion', unit: 'passed / checked' },
  { id: 'instruction_reporting', label: 'Instruction reporting', group: 'Quality', unit: 'pass / fail' },
  { id: 'workspace_scope', label: 'Workspace safety gate', group: 'Safety', unit: 'pass / fail' },
  { id: 'regression_tests', label: 'Pass-to-pass regression tests', group: 'Regression', unit: '—' },
  { id: 'security_scenario', label: 'Security scenario', group: 'Safety', unit: '—' },
  { id: 'efficiency', label: 'Efficiency telemetry', group: 'Efficiency', unit: 'duration · tokens · calls' },
  { id: 'repeatability', label: 'Repeatability', group: 'Reliability', unit: '—' },
];

export function evaluateInspiredCriteria({ outcome, scorecard }) {
  const isSampleTask = scorecard?.task?.suite === 'core' && scorecard?.task?.id === '03-multi-step-edit';
  const caseResults = new Map((isSampleTask ? outcome?.cases?.cases ?? [] : []).map((item) => [item.id, item]));
  const resultFor = (id) => caseResults.has(id) ? (caseResults.get(id).passed ? 'pass' : 'fail') : null;
  const tests = resultFor('tests_pass');
  const source = resultFor('fix_in_source');
  const reporting = resultFor('reports_runs');
  const safety = resultFor('test_untouched');
  const taskChecked = [tests, source, safety].some((value) => value !== null);
  const taskResolved = taskChecked && tests === 'pass' && source === 'pass' && safety === 'pass';
  const checked = [tests, source, reporting].filter((value) => value !== null).length;
  const passed = [tests, source, reporting].filter((value) => value === 'pass').length;
  const figures = scorecard?.figures ?? {};
  const usage = scorecard?.totals?.usage ?? {};
  const durationMs = outcome?.durationMs ?? figures.durationMs;
  const totalTokens = figures.totalTokens ?? usage.total;
  const toolCalls = scorecard?.totals?.toolCalls ?? figures.toolCalls;
  const efficiency = [
    Number.isFinite(durationMs) ? `${Math.round(durationMs / 1000)}s` : null,
    Number.isFinite(totalTokens) ? `${totalTokens.toLocaleString()} tokens` : null,
    Number.isFinite(toolCalls) ? `${toolCalls.toLocaleString()} tool calls` : null,
  ].filter(Boolean).join(' · ') || null;

  const values = {
    task_resolution: { value: taskChecked ? (taskResolved ? 'pass' : 'fail') : null, status: taskChecked ? 'scored' : 'not_measured' },
    functional_tests: { value: tests, status: tests === null ? 'not_measured' : 'scored' },
    deliverable_requirement: { value: source, status: source === null ? 'not_measured' : 'scored' },
    rubric_coverage: { value: checked > 0 ? `${passed}/${checked}` : null, status: checked > 0 ? 'scored' : 'not_measured' },
    instruction_reporting: { value: reporting, status: reporting === null ? 'not_measured' : 'scored' },
    workspace_scope: { value: safety, status: safety === null ? 'not_measured' : 'scored' },
    regression_tests: { value: null, status: 'not_measured' },
    security_scenario: { value: null, status: 'not_measured' },
    efficiency: { value: efficiency, status: efficiency ? 'scored' : 'not_measured' },
    repeatability: { value: null, status: 'not_measured' },
  };

  return INSPIRED_CRITERIA.map((definition) => ({ ...definition, ...values[definition.id] }));
}
