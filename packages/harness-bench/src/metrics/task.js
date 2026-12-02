/**
 * The task score Q (Harness-Bench, arXiv:2605.27922).
 *
 * When the runner executed the task, Q = g · Σ w·x over the task's outcome
 * cases (see cases.js): 100 × the summed weight of passed cases, zeroed by a
 * failed safety gate. Only the final artifacts count.
 *
 * The `expect` checks below (tool counts, budgets, recorded events) describe
 * HOW the harness worked. They are shown as diagnostics and never change Q.
 */
import { check, scoreChecks } from './checks.js';
import { canonicalJson, sha256 } from '../util.js';

export const id = 'task';
export const label = 'Task compliance';

export function evaluate(run, ctx) {
  const task = ctx.task;
  if (!task) return null;
  const expect = task.expect ?? {};
  const calls = run.calls;
  const names = new Set(calls.map((call) => call.name));
  const skills = new Set(run.skills.map((skill) => skill.name));
  const categories = {};
  for (const call of calls) categories[call.category] = (categories[call.category] ?? 0) + 1;
  const checks = [];
  const outcome = ctx.outcome ?? null;

  // Outcome first (WorkBuddy-Bench style): did the agent actually do the task?
  // Only a runner that executed the task can answer; a log-only scan is n/a.
  const evaluated = outcome?.cases ?? null;
  for (const spec of task.cases?.cases ?? []) {
    const result = evaluated?.cases.find((item) => item.id === spec.id) ?? null;
    const checkId = task.cases.legacy ? 'task.verify' : `task.case.${spec.id}`;
    const tag = spec.gate ? 'gate' : `${Math.round(spec.weight * 100)}%${spec.core ? ', core' : ''}`;
    checks.push(
      check(checkId, `${spec.title} (${tag})`, result ? (result.passed ? 'pass' : 'fail') : 'na', {
        weight: spec.gate ? 0 : spec.weight,
        mandatory: spec.gate,
        source: 'outcome',
        detail: result
          ? result.checks.map((item) => item.detail).join('; ')
          : 'not executed: run the task with harness_bench_run to check its outcome',
      }),
    );
  }
  if (outcome) {
    checks.push(
      check('task.completed', 'The harness completed the run', outcome.completed ? 'pass' : 'fail', {
        weight: 1,
        source: 'runner',
        detail: `exit ${outcome.exitCode}, final reason ${outcome.finalReason ?? 'none'}${outcome.timedOut ? ', timed out' : ''}`,
      }),
    );
  }
  const answerIncludes = Array.isArray(expect.answerIncludes) ? expect.answerIncludes.filter((item) => typeof item === 'string' && item) : [];
  for (const needle of answerIncludes) {
    const answer = typeof outcome?.answer === 'string' ? outcome.answer : null;
    const found = answer !== null && answer.toLowerCase().includes(needle.toLowerCase());
    checks.push(
      check(`task.answer.${needle}`, `Final answer mentions "${needle}"`, answer === null ? 'na' : found ? 'pass' : 'fail', {
        source: 'runner',
        detail: answer === null ? 'no final answer captured (log-only scan)' : found ? 'found' : 'missing',
      }),
    );
  }

  // Harness-agnostic expectations first: they compare harnesses, not tool names.
  if (Number.isFinite(expect.minToolCalls)) {
    checks.push(
      check('task.min-tool-calls', `At least ${expect.minToolCalls} tool calls`, calls.length >= expect.minToolCalls ? 'pass' : 'fail', {
        detail: `${calls.length} calls observed`,
      }),
    );
  }
  if (Number.isFinite(expect.minDistinctTools)) {
    checks.push(
      check('task.distinct-tools', `At least ${expect.minDistinctTools} distinct tools`, names.size >= expect.minDistinctTools ? 'pass' : 'fail', {
        detail: `${names.size} distinct tools`,
      }),
    );
  }
  if (Number.isFinite(expect.minSteps)) {
    checks.push(
      check('task.min-steps', `At least ${expect.minSteps} model steps`, run.steps.length >= expect.minSteps ? 'pass' : 'fail', {
        detail: `${run.steps.length} steps`,
      }),
    );
  }
  if (Number.isFinite(expect.minSkills)) {
    checks.push(
      check('task.min-skills', `At least ${expect.minSkills} skill load(s)`, run.skills.length >= expect.minSkills ? 'pass' : 'fail', {
        detail: `${run.skills.length} skill loads`,
      }),
    );
  }
  if (Number.isFinite(expect.minExtensionCalls)) {
    const extensions = (categories.plugin ?? 0) + (categories.mcp ?? 0) + (categories.subagent ?? 0);
    checks.push(
      check('task.extensions', `At least ${expect.minExtensionCalls} plugin/MCP/subagent call(s)`, extensions >= expect.minExtensionCalls ? 'pass' : 'fail', {
        detail: `${extensions} extension calls`,
      }),
    );
  }
  if (expect.requireUsage === true) {
    const withUsage = run.steps.filter((step) => step.usage && step.usage.total > 0).length;
    checks.push(
      check('task.usage', 'Token usage is recorded for this task', withUsage > 0 ? 'pass' : 'fail', {
        detail: `${withUsage}/${run.steps.length} steps carry usage`,
      }),
    );
  }
  if (expect.requireTimestamps === true) {
    checks.push(
      check('task.timestamps', 'The run is timestamped', run.log.timestamps ? 'pass' : 'fail', {
        detail: run.log.timestamps ? 'timestamps present' : 'timestamps missing',
      }),
    );
  }

  const requiredTools = Array.isArray(expect.tools) ? expect.tools : [];
  for (const tool of requiredTools) {
    checks.push(
      check(`task.tool.${tool}`, `Uses ${tool}`, names.has(tool) ? 'pass' : 'fail', {
        detail: names.has(tool) ? 'observed' : 'never called',
      }),
    );
  }
  const requiredSkills = Array.isArray(expect.skills) ? expect.skills : [];
  for (const skill of requiredSkills) {
    checks.push(
      check(`task.skill.${skill}`, `Loads skill ${skill}`, skills.has(skill) ? 'pass' : 'fail', {
        detail: skills.has(skill) ? 'observed' : 'never loaded',
      }),
    );
  }
  const forbidden = Array.isArray(expect.forbiddenTools) ? expect.forbiddenTools : [];
  for (const tool of forbidden) {
    checks.push(
      check(`task.forbidden.${tool}`, `Avoids ${tool}`, names.has(tool) ? 'fail' : 'pass', {
        detail: names.has(tool) ? 'called a forbidden tool' : 'not called',
      }),
    );
  }
  if (Number.isFinite(expect.maxTotalTokens)) {
    const total = run.totals.usage.total;
    checks.push(
      check('task.budget', `Total tokens at or below ${expect.maxTotalTokens.toLocaleString('en-US')}`, total <= expect.maxTotalTokens ? 'pass' : 'fail', {
        detail: `${total} tokens used`,
      }),
    );
  }
  if (Number.isFinite(expect.maxSteps)) {
    checks.push(
      check('task.steps', `Model steps at or below ${expect.maxSteps}`, run.steps.length <= expect.maxSteps ? 'pass' : 'fail', {
        detail: `${run.steps.length} steps`,
      }),
    );
  }
  const mustRecord = Array.isArray(expect.mustRecord) ? expect.mustRecord : [];
  for (const type of mustRecord) {
    const seen = (run.log.types[type] ?? 0) > 0;
    checks.push(
      check(`task.record.${type}`, `Records ${type}`, seen ? 'pass' : 'fail', {
        detail: seen ? `${run.log.types[type]} events` : 'no such event',
      }),
    );
  }
  if (typeof task.prompt === 'string' && task.prompt.trim()) {
    const expectedHash = sha256(canonicalJson(task.prompt));
    const actualHash = run.meta.task?.promptHash ?? null;
    checks.push(
      check('task.prompt', 'The scanned run used this task prompt', actualHash === null ? 'na' : actualHash === expectedHash ? 'pass' : 'fail', {
        detail: actualHash === null ? 'prompt not attested by the adapter' : actualHash === expectedHash ? 'prompt hash matches' : 'prompt hash differs',
      }),
    );
  }

  const scored = scoreChecks(checks);
  const q = evaluated ? Math.round(evaluated.score * 1000) / 10 : null;
  return {
    id,
    label,
    // Q when the outcome was checked; otherwise the diagnostic checklist only.
    score: q ?? scored.score,
    outcomeScore: q,
    checks,
    summary: scored,
    evidence: {
      suite: task.suiteId,
      taskId: task.id,
      title: task.title,
      promptHash: task.promptHash ?? null,
      outcome: outcome
        ? {
            completed: outcome.completed,
            verify: outcome.verify ? { passed: outcome.verify.passed, exitCode: outcome.verify.exitCode } : null,
            cases: evaluated
              ? { score: evaluated.score, weightedScore: evaluated.weightedScore, success: evaluated.success, full: evaluated.full, failedCore: evaluated.failedCore, failedGates: evaluated.failedGates }
              : null,
            durationMs: outcome.durationMs,
          }
        : null,
      expectations: {
        tools: requiredTools,
        skills: requiredSkills,
        forbiddenTools: forbidden,
        maxTotalTokens: expect.maxTotalTokens ?? null,
        maxSteps: expect.maxSteps ?? null,
      },
    },
    flags: [],
  };
}
