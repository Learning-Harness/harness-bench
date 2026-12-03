/** Markdown rendering of one scorecard plus its normalized run. */
import { round } from './util.js';

const ICON = { pass: '✓', warn: '!', fail: '✗', na: '–' };

const GROUP_LABELS = {
  consistency: 'Consistency',
  errorPrevention: 'Error prevention',
  repeatability: 'Repeatability',
  automation: 'Automation',
  evolution: 'Evolution (git history)',
};

export function renderReport(scorecard, run) {
  if (scorecard.mode === 'project') return renderProjectReport(scorecard);
  const lines = [];
  const harness = scorecard.harness ?? {};
  lines.push(`# Harness Bench — ${harness.name ?? 'unknown'}${harness.model ? ` · ${harness.model}` : ''}`);
  lines.push('');
  lines.push(
    `Run \`${scorecard.runId}\` · ${scorecard.createdAt} · source \`${shortPath(scorecard.source?.file)}\` · adapter \`${scorecard.source?.adapter ?? '?'}\``,
  );
  if (scorecard.task) lines.push(`Task: **${scorecard.task.suite}/${scorecard.task.id}** — ${scorecard.task.title}`);
  lines.push('');
  const composite = scorecard.composite;
  if (composite.kind === 'task') {
    lines.push(`**Task score Q: ${composite.score} / 100** · ${composite.success ? 'success' : 'not a success'}${composite.full ? ' · every case passed (R1)' : ''}`);
  } else if (composite.kind === 'observed') {
    lines.push(`**Not graded** — ${composite.reason}.`);
  } else {
    lines.push(`**Composite: ${composite.score} / 100 (${composite.grade})**`);
  }
  lines.push('');
  const cases = scorecard.outcome?.cases;
  if (cases) {
    lines.push('## Outcome cases', '', 'Q = gate × Σ weight × passed, on the final workspace only (Harness-Bench rules).', '');
    lines.push('| Case | Weight | Result | Detail |', '| --- | ---: | :---: | --- |');
    for (const item of cases.cases) {
      const weight = item.gate ? 'gate' : `${Math.round(item.weight * 100)}%${item.core ? ' core' : ''}`;
      const detail = item.checks.map((check) => check.detail).join('; ').replace(/\|/g, '\\|').replace(/\n/g, ' ');
      lines.push(`| ${item.title} (\`${item.id}\`) | ${weight} | ${item.passed ? '✓' : '✗'} | ${detail} |`);
    }
    lines.push('');
  }
  const figures = scorecard.figures;
  if (figures) {
    const pct = (value) => (value === null || value === undefined ? '—' : `${Math.round(value * 1000) / 10}%`);
    lines.push('## Session figures', '', 'Raw numbers, reported beside the score and never folded into it.', '');
    lines.push('| Turns ok | Turns failed | Tool calls | Tool errors | Error streak | Steps | Fresh tokens | Cache hit | Peak context | Cost |');
    lines.push('| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
    lines.push(`| ${figures.turnsCompleted} | ${figures.turnsFailed} | ${figures.toolCalls} | ${figures.toolErrors} (${pct(figures.toolErrorRate)}) | ${figures.maxErrorStreak} | ${figures.steps} | ${fmt(figures.freshTokens)} | ${pct(figures.cacheHitRate)} | ${pct(figures.contextPressure)} | $${round(figures.costUsd, 4)} |`);
    lines.push('');
  }
  const pluginStats = scorecard.plugins;
  if (pluginStats) {
    const pct = (value) => (value === null || value === undefined ? '—' : `${Math.round(value * 1000) / 10}%`);
    lines.push('## Plugins', '', 'Which extensions the session used and how they behaved. Raw figures, not scored.', '');
    if (pluginStats.plugins.length === 0) {
      lines.push('No plugin, skill or MCP tool was offered or called.', '');
    } else {
      lines.push('| Plugin | Kind | Calls | Errors | Avg time | Result (~tokens) | Tools |');
      lines.push('| --- | --- | ---: | ---: | ---: | ---: | --- |');
      for (const item of pluginStats.plugins) {
        lines.push(`| ${item.name} | ${item.kind} | ${item.calls} | ${item.errors}${item.calls ? ` (${pct(item.errorRate)})` : ''} | ${item.avgMs === null ? '—' : `${(item.avgMs / 1000).toFixed(1)} s`} | ${fmt(item.resultTokens)} | ${item.tools.join(', ')} |`);
      }
      lines.push('');
      lines.push(`Plugin share of tool calls: ${pct(pluginStats.share)} (${pluginStats.pluginCalls} plugin · ${pluginStats.builtinCalls} DSH built-in).`);
      lines.push(pluginStats.offeredKnown ? `Installed but never used: ${pluginStats.unused.length ? pluginStats.unused.join(', ') : 'none'}.` : 'The log does not list offered tools, so unused plugins cannot be told apart.');
      lines.push('');
    }
  }
  const hs = scorecard.harnessScore;
  if (hs) {
    lines.push(`## Harness score — ${hs.scored ? `${hs.score} / 100 (${hs.grade})` : 'not scored'}`, '');
    lines.push('How well the harness (DSH + its plugins) ran in this session. It grades the harness, not the work. One session is a weak signal; compare harnesses on several sessions (harness_bench_harnesses).', '');
    lines.push(`Plugin set: ${hs.plugins.length ? hs.plugins.join(', ') : 'none'}`, '');
    if (!hs.scored) {
      lines.push(`Not scored: ${hs.reason}.`, '');
    } else {
      lines.push('| Part | Score | Basis |', '| --- | ---: | --- |');
      for (const [id, part] of Object.entries(hs.parts)) lines.push(`| ${id} | ${part.score ?? '—'} | ${part.detail} |`);
      lines.push('');
    }
  }
  if (scorecard.capability) {
    lines.push(`## Harness capability — ${scorecard.capability.score ?? '—'} / 100`, '', scorecard.capability.note, '');
  }
  lines.push('## Score card');
  lines.push('');
  lines.push('| Dimension | Score | Grade | Weight | Failed | N/A |');
  lines.push('| --- | ---: | :---: | ---: | ---: | ---: |');
  for (const [id, dimension] of Object.entries(scorecard.dimensions)) {
    const weight = dimension.weight === null ? '—' : `${Math.round((dimension.weight ?? 0) * 100)}%`;
    lines.push(
      `| ${dimension.label} (\`${id}\`) | ${dimension.score === null ? '—' : dimension.score} | ${dimension.grade} | ${weight} | ${dimension.summary.failed} | ${dimension.summary.notApplicable} |`,
    );
  }
  lines.push('');
  lines.push('## Tokens');
  lines.push('');
  const usage = scorecard.totals.usage;
  const tokens = scorecard.dimensions.tokens?.evidence ?? {};
  lines.push('| Input | Cache read | Cache write | Output | Total | Cost (est.) |');
  lines.push('| ---: | ---: | ---: | ---: | ---: | ---: |');
  const costLabel = Number.isFinite(scorecard.totals.costUsd)
    ? `$${round(scorecard.totals.costUsd, 4)} (est., ${scorecard.totals.priceSource ?? 'catalog'})`
    : 'unavailable (no exact provider/model price)';
  lines.push(
    `| ${fmt(usage.input)} | ${fmt(usage.cacheRead)} | ${fmt(usage.cacheWrite)} | ${fmt(usage.output)} | ${fmt(usage.total)} | ${costLabel} |`,
  );
  lines.push('');
  lines.push(
    `Cache hit rate: ${tokens.cacheHitRate === undefined ? '—' : `${Math.round(tokens.cacheHitRate * 100)}%`} · Tokens/step: ${fmt(tokens.tokensPerStep)} · Tokens/tool call: ${fmt(tokens.tokensPerToolCall)} · Peak context: ${fmt(tokens.peakContextTokens)}${tokens.contextWindow ? ` / ${fmt(tokens.contextWindow)}` : ''}`,
  );
  lines.push('');
  lines.push('## Calls');
  lines.push('');
  const calls = scorecard.dimensions.calls?.evidence ?? {};
  lines.push(`Tool calls: **${calls.total ?? 0}** across **${calls.distinct ?? 0}** tools · errors: ${Math.round((calls.errorRate ?? 0) * 100)}% · attributed: ${Math.round((calls.attributionCoverage ?? 0) * 100)}%`);
  const categories = Object.entries(calls.byCategory ?? {}).sort((a, b) => b[1] - a[1]);
  if (categories.length > 0) {
    lines.push('');
    lines.push(categories.map(([category, count]) => `${category}: ${count}`).join(' · '));
  }
  const perTool = toolTable(run);
  if (perTool.length > 0) {
    lines.push('');
    lines.push('| Tool | Category | Calls | Errors | Avg ms | Avg result bytes |');
    lines.push('| --- | --- | ---: | ---: | ---: | ---: |');
    for (const row of perTool) {
      lines.push(`| \`${row.name}\` | ${row.category} | ${row.calls} | ${row.errors} | ${row.avgMs} | ${row.avgBytes} |`);
    }
  }
  lines.push('');
  lines.push('## Skills and extensions');
  lines.push('');
  lines.push(`- Skills loaded: ${list(calls.skills)}`);
  lines.push(`- Plugins / MCP / subagents: ${list(calls.plugins)}`);
  lines.push(`- MCP servers: ${list(calls.mcpServers)}`);
  lines.push(`- Unattributed tools: ${list((calls.unattributed ?? []).map((entry) => entry.name))}`);
  lines.push('');
  lines.push('## Checks');
  lines.push('');
  for (const [id, dimension] of Object.entries(scorecard.dimensions)) {
    lines.push(`### ${dimension.label} — ${dimension.score ?? '—'} (${dimension.grade})`);
    lines.push('');
    for (const item of dimension.checks) {
      const detail = item.detail ? ` — ${item.detail}` : '';
      const source = item.source === 'declared' ? ' _(declared)_' : '';
      lines.push(`- ${ICON[item.status] ?? '?'} ${item.label}${detail}${source}`);
    }
    lines.push('');
  }
  if (scorecard.flags.length > 0) {
    lines.push('## Flags');
    lines.push('');
    for (const flag of scorecard.flags) lines.push(`- **${flag.dimension}**: ${flag.message}`);
    lines.push('');
  }
  lines.push('## Method');
  lines.push('');
  lines.push(
    'Weighted dimensions with a chain rule: a failed mandatory check zeroes its dimension. Token accounting, logging fidelity, call attribution, and reproducibility are derived from the harness log; visualization mixes log evidence with any declared `harnessUi` capabilities. Costs use the configured price table and are estimates, not billing.',
  );
  lines.push('');
  return lines.join('\n');
}

function toolTable(run) {
  if (!run?.calls?.length) return [];
  const groups = new Map();
  for (const call of run.calls) {
    const group = groups.get(call.name) ?? { name: call.name, category: call.category ?? 'other', calls: 0, errors: 0, durations: [], bytes: [] };
    group.calls += 1;
    if (call.result?.isError === true) group.errors += 1;
    if (Number.isFinite(call.durationMs)) group.durations.push(call.durationMs);
    if (Number.isFinite(call.result?.bytes)) group.bytes.push(call.result.bytes);
    groups.set(call.name, group);
  }
  return [...groups.values()]
    .sort((a, b) => b.calls - a.calls)
    .slice(0, 12)
    .map((group) => ({
      name: group.name,
      category: group.category,
      calls: group.calls,
      errors: group.errors,
      avgMs: group.durations.length ? Math.round(avg(group.durations)) : '—',
      avgBytes: group.bytes.length ? fmt(Math.round(avg(group.bytes))) : '—',
    }));
}

function avg(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function fmt(value) {
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US');
}

function list(values) {
  if (!Array.isArray(values) || values.length === 0) return '—';
  return values.map((value) => `\`${value}\``).join(', ');
}

function shortPath(file) {
  if (!file) return '—';
  const text = String(file).replace(/\\/g, '/');
  const parts = text.split('/');
  return parts.length > 4 ? `…/${parts.slice(-3).join('/')}` : text;
}

const GROUP_PREFIX = {
  consistency: 'eff.consistency',
  errorPrevention: 'eff.error',
  repeatability: 'eff.repeat',
  automation: 'eff.auto',
  evolution: 'eff.evolution',
};

/** Two-axis report for a finished-project audit. */
export function renderProjectReport(scorecard) {
  const lines = [];
  const subject = scorecard.subject ?? {};
  const evidence = scorecard.dimensions.evidence ?? { evidence: {} };
  const effectiveness = scorecard.dimensions.effectiveness ?? { evidence: {} };
  lines.push(`# Harness audit — ${subject.name ?? scorecard.harness?.name ?? 'project'}`);
  lines.push('');
  lines.push(`\`${subject.path ?? '?'}\` · ${subject.files ?? 0} files (${subject.codeFiles ?? 0} code) · run \`${scorecard.runId}\``);
  lines.push('');
  lines.push(`**Composite: ${scorecard.composite.score} / 100 (${scorecard.composite.grade})**`);
  lines.push('');
  lines.push('| Axis | Score | Grade | Weight | Question it answers |');
  lines.push('| --- | ---: | :---: | ---: | --- |');
  lines.push(
    `| Harness evidence | ${evidence.score ?? '—'} | ${evidence.grade ?? '—'} | ${Math.round((scorecard.composite.weights.evidence ?? 0) * 100)}% | Did the group actually build a harness? |`,
  );
  lines.push(
    `| Harness effectiveness | ${effectiveness.score ?? '—'} | ${effectiveness.grade ?? '—'} | ${Math.round((scorecard.composite.weights.effectiveness ?? 0) * 100)}% | Does the harness improve how the project is built? |`,
  );
  lines.push('');
  lines.push('## Harness evidence');
  lines.push('');
  lines.push('| Category | Score | Items | Examples |');
  lines.push('| --- | ---: | ---: | --- |');
  for (const category of evidence.evidence?.categories ?? []) {
    lines.push(
      `| ${category.label} | ${category.score ?? '—'} | ${category.count ?? 0} | ${(category.examples ?? []).map((item) => `\`${item}\``).join(', ') || '—'} |`,
    );
  }
  lines.push('');
  lines.push('### Evidence checks');
  lines.push('');
  for (const item of evidence.checks ?? []) {
    const detail = item.detail ? ` — ${item.detail}` : '';
    lines.push(`- ${ICON[item.status] ?? '?'} ${item.label}${detail}`);
  }
  lines.push('');
  lines.push('## Harness effectiveness');
  lines.push('');
  const groups = effectiveness.evidence?.groups ?? {};
  const checks = effectiveness.checks ?? [];
  for (const [key, prefix] of Object.entries(GROUP_PREFIX)) {
    const own = checks.filter((item) => item.id.startsWith(prefix));
    if (own.length === 0) continue;
    lines.push(`### ${GROUP_LABELS[key]} — ${groups[key] ?? '—'}`);
    lines.push('');
    for (const item of own) {
      const detail = item.detail ? ` — ${item.detail}` : '';
      const tag = item.kind === 'hygiene' ? ' _(hygiene, ½ weight)_' : '';
      lines.push(`- ${ICON[item.status] ?? '?'} ${item.label}${tag}${detail}`);
    }
    lines.push('');
  }
  const history = effectiveness.evidence?.history;
  if (history?.facts?.commits) {
    const f = history.facts;
    lines.push(`History: ${f.commits} commits by ${f.authors} author(s), ${f.firstCommit} → ${f.lastCommit}; harness adopted ${f.adoptedAt ?? 'never'}${f.adoptionIndex ? ` (commit ${f.adoptionIndex})` : ''}; ${f.harnessCommits ?? 0} harness commit(s) by ${f.harnessAuthors ?? 0} author(s); ${f.agentCommits ?? 0} agent-assisted commit(s).`);
    lines.push('');
  } else if (history && !history.available) {
    lines.push(`History: unavailable (${history.reason}).`);
    lines.push('');
  }
  const facts = effectiveness.evidence?.facts ?? {};
  lines.push(
    `Facts: tests ${facts.tests ?? 0} · lint configs ${facts.lintConfigs ?? 0} · CI runs tests ${facts.enforcedTests ? 'yes' : 'no'} · hooks ${facts.hooks ?? 0} · lockfiles ${facts.lockfiles ?? 0}`,
  );
  lines.push('');
  if (scorecard.flags.length > 0) {
    lines.push('## Gaps');
    lines.push('');
    for (const flag of scorecard.flags) lines.push(`- **${flag.dimension}**: ${flag.message}`);
    lines.push('');
  }
  lines.push('## Method');
  lines.push('');
  lines.push(
    'Evidence is detected from repository artifacts: rules files, skill definitions, agent definitions, hook configuration, CI/task runners, and project documentation. Effectiveness is an auditable proxy: a config file earns credit only when CI or a hook enforces it (tests run in CI, lint enforced, hooks wired, scripts and lockfiles present). The Evolution group reads git history: when the harness arrived, whether it was maintained and by whom, and how fix and test-co-change rates moved after adoption. Lockfile, toolchain, setup, dependency-bot and release checks are general hygiene and carry half weight. It is not a controlled before/after experiment; before/after deltas are observational.',
  );
  lines.push('');
  return lines.join('\n');
}
