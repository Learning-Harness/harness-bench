/** Dimension: tool, skill, plugin, MCP, and subagent invocation observability. */
import { check, scoreChecks, topEntries } from './checks.js';
import { num, ratio, round } from '../util.js';

export const id = 'calls';
export const label = 'Tool / skill / plugin calls';

export function evaluate(run, ctx) {
  const thresholds = ctx.config.thresholds;
  const calls = run.calls;
  const total = calls.length;
  const paired = calls.filter((call) => call.result.ok !== null).length;
  const withDuration = calls.filter((call) => Number.isFinite(call.durationMs)).length;
  const withResultBytes = calls.filter((call) => num(call.result.bytes) > 0).length;
  const withArgs = calls.filter((call) => num(call.argsBytes) > 0).length;
  const named = calls.filter((call) => call.name && call.name !== 'unknown').length;
  const attributed = calls.filter((call) => call.category !== 'other' && call.owner !== 'unattributed').length;
  const errors = calls.filter((call) => call.result.isError === true).length;
  const errorRate = total > 0 ? errors / total : 0;
  const distinct = new Set(calls.map((call) => call.name));
  const extensionCalls = calls.filter((call) => ['plugin', 'mcp', 'subagent'].includes(call.category));
  const extensionAttributed = extensionCalls.filter((call) => call.owner && call.owner !== 'unattributed' && call.owner !== call.category);
  const avgDuration = withDuration > 0 ? calls.reduce((sum, call) => sum + call.durationMs, 0) / withDuration : 0;
  const byCategory = {};
  for (const call of calls) byCategory[call.category] = (byCategory[call.category] ?? 0) + 1;
  const byTool = {};
  for (const call of calls) byTool[call.name] = (byTool[call.name] ?? 0) + 1;
  const byOwner = {};
  for (const call of calls) byOwner[call.owner] = (byOwner[call.owner] ?? 0) + 1;
  const unattributedTools = {};
  for (const call of calls) {
    if (call.category === 'other') unattributedTools[call.name] = (unattributedTools[call.name] ?? 0) + 1;
  }

  const checks = [];
  checks.push(
    check('calls.recorded', 'Tool calls are recorded', total > 0 ? 'pass' : 'na', {
      mandatory: total > 0,
      weight: 2,
      detail: `${total} tool calls`,
    }),
  );
  checks.push(
    check('calls.named', 'Every call carries its tool name', total === 0 ? 'na' : named === total ? 'pass' : 'fail', {
      mandatory: true,
      detail: `${named}/${total} calls named`,
    }),
  );
  checks.push(
    check('calls.arguments', 'Call arguments are captured', total === 0 ? 'na' : ratio(withArgs, total) >= 0.8 ? 'pass' : ratio(withArgs, total) >= 0.5 ? 'warn' : 'fail', {
      detail: `${withArgs}/${total} calls carry arguments`,
    }),
  );
  checks.push(
    check('calls.results', 'Calls are paired with results and result sizes', total === 0 ? 'na' : ratio(paired, total) >= 0.9 ? 'pass' : 'fail', {
      weight: 2,
      detail: `${paired}/${total} paired, ${withResultBytes} sized`,
    }),
  );
  checks.push(
    check('calls.duration', 'Per-call latency is recorded', total < 3 ? 'na' : ratio(withDuration, total) >= 0.5 ? 'pass' : 'fail', {
      detail: total < 3 ? 'fewer than 3 calls' : `${withDuration}/${total} calls timed (avg ${Math.round(avgDuration)} ms)`,
    }),
  );
  // The log itself must say which plugin owns a call. The taxonomy's guess
  // from the tool name feeds the Plugins table, but scoring it would grade
  // this plugin's own configuration instead of the harness.
  const capture = run.capture;
  const extensions = calls.filter((call) => call.category !== 'core');
  const ownedInLog = calls.filter((call) => call.loggedOwner).length;
  checks.push(
    check(
      'calls.owner-recorded',
      'The log records which plugin / MCP server owns each tool',
      !capture ? 'na' : extensions.length === 0 ? 'na' : ownedInLog > 0 ? (ratio(ownedInLog, extensions.length) >= 0.9 ? 'pass' : 'warn') : 'fail',
      {
        weight: 2,
        detail: !capture
          ? 'adapter cannot tell a logged owner from a guessed one'
          : extensions.length === 0
            ? 'no extension calls in this run'
            : ownedInLog > 0
              ? `${ownedInLog} calls carry their owner; ${extensions.length} non-core calls`
              : `no call names its plugin; ${attributed}/${total} owners here are guessed from tool names (taxonomy)`,
      },
    ),
  );
  checks.push(
    check('calls.skills', 'Skill loads are identified by name', run.skills.length === 0 ? 'na' : run.skills.every((skill) => skill.name) ? 'pass' : 'fail', {
      detail: run.skills.length === 0 ? 'no skill loaded in this run' : run.skills.map((skill) => skill.name).join(', '),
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
      total,
      distinct: distinct.size,
      paired,
      withDuration,
      avgDurationMs: round(avgDuration, 1),
      errorRate: round(errorRate, 4),
      attributionCoverage: round(ratio(attributed, total), 4),
      byCategory,
      topTools: topEntries(byTool, 8),
      topOwners: topEntries(byOwner, 6),
      skills: [...new Set(run.skills.map((skill) => skill.name))],
      plugins: [...new Set(run.plugins.map((plugin) => plugin.name))],
      pluginCalls: run.plugins.length,
      skillCalls: run.skills.length,
      mcpServers: [...new Set(calls.filter((call) => call.category === 'mcp').map((call) => call.owner))],
      unattributed: topEntries(unattributedTools, 5),
    },
    flags: total > 0 && attributed === 0 ? ['No tool call could be attributed to a source'] : [],
  };
}
