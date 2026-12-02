/**
 * Model-facing tools. Each entry is a raw ToolDefinition (no imports from the
 * dsh packages), so the bundle stays dependency-free.
 */
import { adapterIds } from './adapters/index.js';

const TEXT_OUTPUT = { type: 'object', additionalProperties: true };

function textResult(value, text) {
  return { value: { ...value, text: text || value.text || '' } };
}

function tool(name, description, properties, required, execute) {
  const parameters = { type: 'object', additionalProperties: false, properties };
  if (required.length > 0) parameters.required = required;
  return {
    name,
    description,
    parameters,
    output: {
      schema: TEXT_OUTPUT,
      render: (_args, value) => [{ type: 'text', text: value?.text ?? JSON.stringify(value) }],
    },
    async execute(args) {
      const { value } = await execute(args ?? {});
      return value;
    },
  };
}

export function makeTools(engine) {
  return [
    tool(
      'harness_bench_scan',
      'Analyze one agent-harness run log and score how the harness manages tokens, records logs, visualizes work, and attributes tool/skill/plugin calls. Scores a DSH session log, a Claude Code transcript, or the documented generic JSONL export; saves a JSON scorecard and a Markdown report. Use source "latest" to scan the newest DSH session.',
      {
        source: {
          type: 'string',
          description:
            'Absolute path to the run log; "latest" for the newest DSH session log on disk; "live" for the most recently active running session; or "live:<sessionId>". Defaults to "latest".',
        },
        adapter: { type: 'string', enum: ['auto', 'dsh', 'claude-code', 'generic'], description: 'Log format. Defaults to "auto".' },
        suite: { type: 'string', description: 'Benchmark suite id when attaching a task checklist (default "core").' },
        task: { type: 'string', description: 'Task id from that suite; adds task-compliance checks.' },
        harness: { type: 'string', description: 'Override the harness name recorded in the scorecard.' },
        save: { type: 'boolean', description: 'Persist the run under the results directory. Defaults to true.' },
      },
      [],
      async (args) => {
        const result = engine.scan(args);
        const summary = engine.summarize(result);
        return textResult(summary, renderSummary(summary));
      },
    ),
    tool(
      'harness_bench_run',
      'Run one benchmark task end to end: copy the task workspace to a temporary directory, run the configured harness (DSH headless) on the task prompt there, run the task verify command to check the outcome, then score the produced session log. Returns the outcome (verified or not) and the full scorecard summary. Requires runner.command in the plugin config. Slow: waits for the whole harness run.',
      {
        task: { type: 'string', description: 'Task id (see harness_bench_list_suites).' },
        suite: { type: 'string', description: 'Suite id. Defaults to "core".' },
        harness: { type: 'string', description: 'Override the harness name recorded in the scorecard.' },
        keep: { type: 'boolean', description: 'Keep the temporary workspace for inspection. Defaults to false.' },
        save: { type: 'boolean', description: 'Persist the run under the results directory. Defaults to true.' },
      },
      ['task'],
      async (args) => {
        const result = await engine.runTask(args);
        const summary = { ...engine.summarize(result), outcome: summarizeOutcome(result.outcome), logFile: result.logFile };
        return textResult(summary, renderRunSummary(summary));
      },
    ),
    tool(
      'harness_bench_live',
      'Show live runtime measurements for the sessions running in this DSH process: the scorecard recomputed at the last turn end, token totals, tool calls, and flags. Use harness_bench_scan with source "live" to save one as a run.',
      {},
      [],
      async () => {
        if (!engine.live) {
          return textResult({ enabled: false, sessions: [], text: 'Live measurement is off: no session service in this process, or live.enabled is false.' }, '');
        }
        const sessions = engine.liveSessions();
        const lines = ['# Harness Bench — live sessions', ''];
        if (sessions.length === 0) lines.push('_No live session has produced events yet._');
        else {
          lines.push('| Session | Events | Composite | Tokens | Calls | Errors | Partial |', '| --- | ---: | ---: | ---: | ---: | ---: | :---: |');
          for (const row of sessions.slice(0, 20)) {
            const card = row.scorecard;
            lines.push(
              `| \`${row.sessionId}\` | ${row.events} | ${card ? `${card.composite.score} (${card.composite.grade})` : 'pending'} | ${card?.totals?.usage?.total?.toLocaleString('en-US') ?? '—'} | ${card?.totals?.toolCalls ?? '—'} | ${card?.totals?.errorCount ?? '—'} | ${row.partial ? 'yes' : ''} |`,
            );
          }
          const first = sessions.find((row) => row.scorecard);
          if (first) {
            lines.push('', `Flags for \`${first.sessionId}\`:`);
            for (const flag of first.scorecard.flags) lines.push(`- ${flag.dimension}: ${flag.message}`);
            if (first.scorecard.flags.length === 0) lines.push('- none');
          }
          lines.push('', 'Scores refresh at each turn end. Live runs have no file hash, so the reproducibility dimension cannot pass its source-hash check.');
        }
        const text = lines.join('\n');
        return textResult({ enabled: true, sessions, text }, text);
      },
    ),
    tool(
      'harness_bench_project',
      'Audit a finished project directory on two axes: Harness Evidence (Rules, Skills, Agents, Hooks, Workflows, Context — did the group actually build a harness?) and Harness Effectiveness (consistency, error prevention, repeatability, automation, and evolution from git history — does that harness improve how the project is built?). Scores from repository artifacts and git history; saves a scorecard and Markdown report.',
      {
        path: { type: 'string', description: 'Absolute path to the finished project directory.' },
        name: { type: 'string', description: 'Display name for the project. Defaults to the directory name.' },
        save: { type: 'boolean', description: 'Persist the audit under the results directory. Defaults to true.' },
      },
      ['path'],
      async (args) => {
        const result = engine.auditProject(args);
        const summary = engine.summarizeProject(result);
        return textResult(summary, renderProjectSummary(summary));
      },
    ),
    tool(
      'harness_bench_report',
      'Render the Markdown report for one saved benchmark run and return it (bounded). Defaults to the latest run.',
      {
        runId: { type: 'string', description: 'Saved run id. Defaults to the most recent run.' },
      },
      [],
      async (args) => {
        const runId = args.runId || engine.latest()?.runId;
        if (!runId) throw new Error('no saved run yet; call harness_bench_scan first');
        const { scorecard, markdown, file } = engine.report(runId);
        const bounded = markdown.length > 12000 ? `${markdown.slice(0, 12000)}\n\n… report truncated; full file: ${file}` : markdown;
        return textResult(
          {
            runId,
            composite: scorecard.composite.score,
            grade: scorecard.composite.grade,
            file,
            markdown: bounded,
            text: bounded,
          },
          '',
        );
      },
    ),
    tool(
      'harness_bench_leaderboard',
      'Show task-matched leaderboard rows from saved runs: one row per task + harness + version, with mean dimension scores. Runs of different tasks are never averaged together.',
      {},
      [],
      async () => {
        const entries = engine.leaderboard();
        if (entries.length === 0) {
          return textResult({ entries: [], text: 'No saved runs yet. Use harness_bench_scan on a harness log first.' }, '');
        }
        const lines = [
          '# Harness Bench leaderboard',
          '',
          '| Mode | Task | Harness | Version | Runs | Composite | Tokens | Calls | Logging | Viz | Repro |',
          '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
        ];
        for (const entry of entries) {
          const dim = entry.dimensions;
          lines.push(
            `| ${entry.mode} | ${entry.task ?? 'ad-hoc'} | ${entry.harness} | ${entry.version ?? '—'} | ${entry.runs} | ${entry.composite} | ${dim.tokens ?? '—'} | ${dim.calls ?? '—'} | ${dim.logging ?? '—'} | ${dim.visualization ?? '—'} | ${dim.reproducibility ?? '—'} |`,
          );
        }
        lines.push(
          '',
          'Run rows compare harnesses on one task. Project rows compare finished projects on Harness Evidence and Harness Effectiveness; the two modes are never averaged together.',
        );
        const text = lines.join('\n');
        return textResult({ entries, text }, text);
      },
    ),
    tool(
      'harness_bench_list_suites',
      'List the benchmark suites and tasks shipped or registered under the bench data directory, plus the supported log adapters.',
      {},
      [],
      async () => {
        const suites = engine.suites().map((suite) => {
          const tasks = engine.suite(suite.id).tasks.map((task) => ({ id: task.id, title: task.title }));
          return { ...suite, tasks };
        });
        const adapters = adapterIds();
        const lines = ['# Harness Bench data', ''];
        if (suites.length === 0) lines.push('_No suites found._');
        for (const suite of suites) {
          lines.push(`- **${suite.title}** (\`${suite.id}\`, v${suite.version}) — ${suite.taskCount} task(s)`);
          for (const task of suite.tasks) lines.push(`  - \`${task.id}\`: ${task.title}`);
        }
        lines.push('', '## Adapters', '');
        for (const adapter of adapters) lines.push(`- \`${adapter.id}\`: ${adapter.description}`);
        const text = lines.join('\n');
        return textResult({ suites, adapters, resultsDir: engine.config.resultsDir, text }, text);
      },
    ),
  ];
}

function summarizeOutcome(outcome) {
  return {
    completed: outcome.completed,
    finalReason: outcome.finalReason,
    exitCode: outcome.exitCode,
    timedOut: outcome.timedOut,
    durationMs: outcome.durationMs,
    sessionId: outcome.sessionId,
    workDir: outcome.workDir,
    error: outcome.error,
    verify: outcome.verify,
  };
}

function renderRunSummary(summary) {
  const outcome = summary.outcome;
  const verify = outcome.verify;
  const lines = [
    `# Task run — ${summary.task}`,
    '',
    `Outcome: **${verify ? (verify.passed ? 'verified ✓' : 'verify failed ✗') : 'no verify command'}** · harness ${outcome.completed ? 'completed' : `did not complete (${outcome.finalReason ?? `exit ${outcome.exitCode}`})`} · ${Math.round(outcome.durationMs / 1000)}s`,
  ];
  if (verify && !verify.passed && verify.output) lines.push('', '```', verify.output.slice(-1500), '```');
  if (outcome.error) lines.push('', `Harness error: ${outcome.error.slice(-600)}`);
  lines.push('', renderSummary(summary));
  return lines.join('\n');
}

function renderProjectSummary(summary) {
  const lines = [];
  lines.push(`# Harness audit — ${summary.project}`);
  lines.push('');
  lines.push(`\`${summary.path}\` · ${summary.files} files (${summary.codeFiles} code) · run \`${summary.runId}\``);
  lines.push('');
  lines.push(`**Composite ${summary.composite} / 100 (${summary.grade})**`);
  lines.push('');
  lines.push('| Axis | Score | Question |');
  lines.push('| --- | ---: | --- |');
  lines.push(`| Harness evidence | ${summary.evidence} | Did the group build a harness? |`);
  lines.push(`| Harness effectiveness | ${summary.effectiveness} | Does it improve the work? |`);
  lines.push('');
  lines.push(
    `Evidence: rules ${summary.counts.rules} · skills ${summary.counts.skills} · agents ${summary.counts.agents} · hooks ${summary.counts.hooks} · workflows ${summary.counts.workflows} · context ${summary.counts.contextDocs}`,
  );
  lines.push(
    `Effectiveness groups: consistency ${summary.groups.consistency ?? '—'} · error prevention ${summary.groups.errorPrevention ?? '—'} · repeatability ${summary.groups.repeatability ?? '—'} · automation ${summary.groups.automation ?? '—'} · evolution ${summary.groups.evolution ?? '—'}`,
  );
  if (summary.flags.length > 0) {
    lines.push('', 'Gaps:');
    for (const flag of summary.flags.slice(0, 10)) lines.push(`- ${flag}`);
  }
  if (summary.reportPath) lines.push('', `Report: \`${summary.reportPath}\``);
  return lines.join('\n');
}

function renderSummary(summary) {
  const lines = [];
  lines.push(`# Harness Bench — ${summary.harness}${summary.model ? ` · ${summary.model}` : ''}`);
  lines.push('');
  lines.push(`**Composite ${summary.composite} / 100 (${summary.grade})** · adapter \`${summary.adapter}\` · run \`${summary.runId}\``);
  lines.push('');
  lines.push('| Dimension | Score | Grade | Weight |', '| --- | ---: | :---: | ---: |');
  for (const [id, dimension] of Object.entries(summary.dimensions)) {
    const weight = dimension.weight === null ? '—' : `${Math.round((dimension.weight ?? 0) * 100)}%`;
    lines.push(`| ${id} | ${dimension.score ?? '—'} | ${dimension.grade} | ${weight} |`);
  }
  lines.push('');
  lines.push(
    `Tokens: ${summary.totals.usage.total.toLocaleString('en-US')} (in ${summary.totals.usage.input.toLocaleString('en-US')}, cache ${summary.totals.usage.cacheRead.toLocaleString('en-US')}, out ${summary.totals.usage.output.toLocaleString('en-US')}) · est. $${summary.totals.costUsd}`,
  );
  lines.push(`Calls: ${summary.totals.toolCalls} tool calls · ${summary.totals.skillLoads} skill loads · ${summary.totals.pluginCalls} extension calls`);
  if (summary.topTools.length > 0) {
    lines.push('', `Top tools: ${summary.topTools.map((entry) => `${entry.name} ×${entry.count}`).join(', ')}`);
  }
  if (summary.flags.length > 0) {
    lines.push('', 'Flags:');
    for (const flag of summary.flags) lines.push(`- ${flag}`);
  }
  if (summary.reportPath) lines.push('', `Report: \`${summary.reportPath}\``);
  return lines.join('\n');
}
