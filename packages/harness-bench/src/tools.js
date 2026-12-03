/**
 * Model-facing tools. Each entry is a raw ToolDefinition (no imports from the
 * dsh packages), so the bundle stays dependency-free.
 */
import { adapterIds } from './adapters/index.js';
import { harnessLabel } from './metrics/harness.js';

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
      'Run one benchmark task end to end: copy the task workspace to a temporary directory, run the configured harness (DSH headless) on the task prompt there, check the final workspace against the task outcome cases, and score it as Q = gate × Σ weight × passed (0–100, Harness-Bench rules). Returns the case results, Q, and the session figures. Use repeat for mean Q / R0.8 / R1 with confidence intervals. Requires runner.command in the plugin config. Slow: waits for every harness run.',
      {
        task: { type: 'string', description: 'Task id (see harness_bench_list_suites).' },
        comparisonId: { type: 'string', description: 'Optional label shared by control and harness runs, e.g. "js-maintenance-demo".' },
        condition: { type: 'string', enum: ['control', 'harness'], description: 'Comparison arm: "control" without the custom harness, or "harness" with it. Requires comparisonId.' },
        suite: { type: 'string', description: 'Suite id. Defaults to "core".' },
        harness: { type: 'string', description: 'Override the harness name recorded in the scorecard.' },
        keep: { type: 'boolean', description: 'Keep the temporary workspace for inspection. Defaults to false.' },
        save: { type: 'boolean', description: 'Persist the run under the results directory. Defaults to true.' },
        repeat: { type: 'number', description: 'Run the task k times (1–20) and report mean Q, R0.8 and R1 with 95% bootstrap CIs. Defaults to 1.' },
        profile: { type: 'string', description: 'DSH profile to run (a team harness = its plugin set). Defaults to runner.profile ("headless"). The run is recorded as harness "dsh:<profile>".' },
      },
      ['task'],
      async (args) => {
        const { results, aggregate } = await engine.runTaskRepeated(args);
        const summaries = results.map((result) => ({ ...engine.summarize(result), outcome: summarizeOutcome(result.outcome), logFile: result.logFile }));
        if (summaries.length === 1) return textResult(summaries[0], renderRunSummary(summaries[0]));
        return textResult({ aggregate, runs: summaries }, renderRepeatSummary(summaries, aggregate));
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
          lines.push('| Session | Events | Turns ok / failed | Tokens (fresh) | Calls | Tool errors | Capability | Partial |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: | :---: |');
          for (const row of sessions.slice(0, 20)) {
            const card = row.scorecard;
            lines.push(
              `| \`${row.sessionId}\` | ${row.events} | ${card?.figures ? `${card.figures.turnsCompleted} / ${card.figures.turnsFailed}` : 'pending'} | ${card?.figures ? `${card.figures.totalTokens.toLocaleString('en-US')} (${card.figures.freshTokens.toLocaleString('en-US')})` : '—'} | ${card?.figures?.toolCalls ?? '—'} | ${card?.figures?.toolErrors ?? '—'} | ${card?.capability?.score ?? '—'} | ${row.partial ? 'yes' : ''} |`,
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
      'harness_bench_harnesses',
      'Rank harnesses (DSH + a plugin set) on saved sessions: do the installed plugins get used (adoption), do they work (reliability), does the session run smoothly (efficiency). Grades the harness, never the content of the work. Use to compare teams\' DSH plugin sets.',
      {
        minSessions: { type: 'integer', minimum: 1, description: 'Scored sessions a harness needs before it is ranked (default 3).' },
        all: { type: 'boolean', description: 'Include saved runs of other harnesses (Claude Code, generic logs). Default: DSH only.' },
      },
      [],
      async (args = {}) => {
        const board = engine.harnessBoard({ minSessions: Number.isFinite(args.minSessions) ? args.minSessions : undefined, all: args.all === true });
        const text = renderBoard(board);
        return textResult({ ...board, text }, text);
      },
    ),
    tool(
      'harness_bench_leaderboard',
      'Show task-matched leaderboard rows from saved runs: one row per task + harness + version with mean task score Q, R0.8 and R1 (Harness-Bench) and the harness capability checklist. Runs of different tasks are never averaged together; plain sessions have no Q.',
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
          '| Mode | Task | Harness | Version | Runs | Mean Q [95% CI] | R0.8 | R1 | Capability | Tokens | Calls | Logging | Viz | Repro |',
          '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
        ];
        for (const entry of entries) {
          const dim = entry.dimensions;
          lines.push(
            `| ${entry.mode} | ${entry.task ?? 'ad-hoc'} | ${entry.harness} | ${entry.version ?? '—'} | ${entry.runs} | ${entry.composite === null || entry.composite === undefined ? '—' : `${entry.composite}${entry.ci ? ` [${entry.ci.mean[0]}, ${entry.ci.mean[1]}]` : ''}`} | ${entry.r08 == null ? '—' : `${entry.r08}%`} | ${entry.r1 == null ? '—' : `${entry.r1}%`} | ${entry.capability ?? '—'} | ${dim.tokens ?? '—'} | ${dim.calls ?? '—'} | ${dim.logging ?? '—'} | ${dim.visualization ?? '—'} | ${dim.reproducibility ?? '—'} |`,
          );
        }
        lines.push(
          '',
          'Q is scored only for tasks run with harness_bench_run (final artifacts checked); ad-hoc sessions show "—". R0.8 = share of runs with Q ≥ 80, R1 = share passing every case. Capability is what the harness log records, not how well it worked. Project rows compare finished projects on Harness Evidence and Effectiveness; the modes are never averaged together.',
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
    tool(
      'harness_bench_benchmark_criteria',
      'Show criterion-first task outcome measures from Terminal-Bench 2.1, SWE-bench Pro V2, WorkBuddy-Bench, JobBench and Harvey LAB. These scores describe the model-agent-harness system under a benchmark protocol; they are not direct measurements of harness quality. This lists definitions and sources; it does not run the benchmarks.',
      {},
      [],
      async () => {
        const criteria = engine.benchmarkCriteria();
        const lines = ['# Benchmark criteria map', '', 'Each measure keeps its upstream scale and evaluator. Values from different benchmarks are not averaged into a composite.', ''];
        for (const column of criteria) {
          lines.push(`## ${column.label}`, '', column.description, '', '| Measure | Benchmark source | Native metric / unit | What it measures |', '| --- | --- | --- | --- |');
          for (const item of column.measures) {
            lines.push(`| ${item.label} | ${item.benchmark} ${item.version} | ${item.nativeMetric} · ${item.unit} | ${item.meaning.replace(/\|/g, '\\|')} |`);
          }
          if (column.measures.length === 0) lines.push('| — | — | — | No official measure is mapped here yet. |');
          lines.push('');
        }
        lines.push('Native runner/evaluator integrations are not enabled by this catalog alone.');
        const text = lines.join('\n');
        return textResult({ criteria, text }, text);
      },
    ),
    tool(
      'harness_bench_benchmark_import',
      'Import a result JSON normalized from an official benchmark runner into the shared criterion-first table. These are benchmark task outcomes for a model-agent-harness system, not standalone harness-quality scores. Preserves native metric values and units, coverage, evaluator details and per-metric unscored states; never creates a cross-benchmark total. This imports results only; it does not install or launch benchmark runners.',
      {
        source: { type: 'string', description: 'Absolute path to a normalized benchmark result JSON (schemaVersion 1).' },
        save: { type: 'boolean', description: 'Persist as the latest benchmark scorecard. Defaults to true.' },
      },
      ['source'],
      async (args) => {
        const { scorecard, saved } = engine.importBenchmarkResult(args);
        const lines = [
          `# ${scorecard.benchmark} criteria — ${scorecard.runId}`,
          '',
          `Version: ${scorecard.version} · dataset ${scorecard.datasetRevision}${scorecard.split ? ` · split ${scorecard.split}` : ''}${scorecard.track ? ` · track ${scorecard.track}` : ''}`,
          `Coverage: ${scorecard.coverage.scoredTasks}/${scorecard.coverage.expectedTasks} scored · ${scorecard.coverage.unscoredTasks} unscored · ${scorecard.scope.fullBenchmark ? 'full benchmark scope' : `partial scope: ${scorecard.scope.name}`} · ${scorecard.coverage.complete ? 'complete' : 'partial'}`,
          `Runner: ${scorecard.runner.name} ${scorecard.runner.version} · evaluator: ${scorecard.evaluator.name} ${scorecard.evaluator.version}`,
          '',
          '| Criterion | Result | Unit | Status | Evidence |',
          '| --- | ---: | --- | --- | --- |',
        ];
        for (const item of scorecard.metrics) {
          const value = item.status === 'scored' ? item.value : '—';
          lines.push(`| ${item.label} (${item.nativeMetric}) | ${value} | ${item.unit} | ${item.status} | ${cellText(item.evidence ?? '—')} |`);
        }
        lines.push('', 'No score is combined across criteria or benchmarks.', `Source evaluator: ${scorecard.evaluator?.name ?? 'not specified'}${scorecard.evaluator?.version ? ` ${scorecard.evaluator.version}` : ''}.`);
        if (saved) lines.push(`Saved scorecard: ${saved.scorecardPath}`);
        const text = lines.join('\n');
        return textResult({ scorecard, saved, text }, text);
      },
    ),
    tool(
      'harness_bench_benchmark_run',
      'Run the official task benchmarks end to end (preflight, provisioning, official runner, official evaluator, normalized native metrics). Actions: start (background; returns the run manifest immediately), status, cancel. This never fabricates a score: a missing runtime, credential, dataset revision or unverified adapter is recorded as blocked with the exact reason. Only Terminal-Bench 2.1 currently has a ready DSH sandbox route; the others require preview=true and may still block.',
      {
        action: { type: 'string', enum: ['start', 'status', 'cancel'], description: 'Defaults to "status".' },
        benchmarks: { type: 'array', items: { type: 'string' }, description: 'Benchmark ids to run. Defaults to the configured selection.' },
        scope: { type: 'string', enum: ['full', 'smoke'], description: 'full runs the pinned official scope; smoke runs a small explicit subset and is marked partial.' },
        preview: { type: 'boolean', description: 'Allow adapters whose official DSH route is not verified. Defaults to false.' },
      },
      [],
      async (args) => {
        if (!engine.config.benchmark.enabled && args.action === 'start') {
          return textResult({ blocked: true, reason: 'Official runner is disabled. Core Live/Scan/Project does not install Harbor, Docker, or external benchmarks.' }, 'Official benchmark execution is disabled in the core profile. Import an evaluator result or explicitly enable benchmark.enabled in this plugin config to opt into external provisioning.');
        }
        if (args.action === 'cancel') {
          const cancelled = engine.cancelBenchmarkRun();
          return textResult({ ...cancelled, text: cancelled.cancelled ? `Cancellation requested for ${cancelled.runId}.` : 'No active benchmark run.' });
        }
        if (args.action === 'start') {
          const started = await engine.startBenchmarkRun({ benchmarks: args.benchmarks, scope: args.scope, includePreview: args.preview === true });
          const lines = [
            `# Benchmark run started — ${started.run.runId}`,
            '',
            `Scope: ${started.run.scope}${started.run.includePreview ? ' · preview adapters enabled' : ''} · model ${started.run.model ?? 'not configured'}`,
            '',
            '| Benchmark | Support | Status |',
            '| --- | --- | --- |',
            ...started.run.benchmarks.map((item) => `| ${item.name} | ${item.support} | ${item.status} |`),
            '',
            'The run continues in the background. Use action="status" (or the panel) for progress and results.',
          ];
          const text = lines.join('\n');
          return textResult({ run: started.run, text }, text);
        }
        const status = engine.benchmarkStatus();
        const run = status.run;
        const lines = ['# Benchmark runs', ''];
        if (!run) lines.push('_No benchmark run has started yet._');
        else {
          lines.push(`Latest: \`${run.runId}\` · ${run.state} · scope ${run.scope} · model ${run.model ?? 'not configured'}`, '');
          lines.push('| Benchmark | Status | Reason |', '| --- | --- | --- |');
          for (const item of run.benchmarks ?? []) lines.push(`| ${item.name} | ${item.status} | ${cellText(item.reason ?? '—')} |`);
          if (run.finishedAt) lines.push('', `Finished: ${run.finishedAt}`);
        }
        lines.push('', '## Adapters', '');
        for (const adapter of status.adapters) lines.push(`- \`${adapter.id}\` (${adapter.support}): ${adapter.reason}`);
        const text = lines.join('\n');
        return textResult({ running: status.running, run, adapters: status.adapters, text }, text);
      },
    ),
    tool(
      'harness_bench_benchmark_preflight',
      'Check the machine before a benchmark run: Docker daemon, pinned runner, dataset cache, disk, network and credential presence. Credential values are never read into the result. Returns per-benchmark blocked reasons and remediation.',
      {
        refresh: { type: 'boolean', description: 'Bypass the 30-second cache. Defaults to false.' },
        preview: { type: 'boolean', description: 'Include adapters whose official DSH route is not verified.' },
      },
      [],
      async (args) => {
        const preflight = await engine.benchmarkPreflight({ refresh: args.refresh === true, includePreview: args.preview === true });
        if (preflight.enabled === false) {
          const text = 'Official benchmark preflight is disabled in core mode; no Harbor, Docker, or external provisioning checks were run.';
          return textResult({ preflight, text }, text);
        }
        const lines = ['# Benchmark preflight', '', `Checked: ${preflight.checkedAt} · free disk ${preflight.freeGb ?? '?'} GB`, '', '| Check | Status | Detail |', '| --- | --- | --- |'];
        for (const item of preflight.shared) lines.push(`| ${item.label} | ${item.status} | ${cellText(item.detail ?? '')} |`);
        lines.push('', '## Benchmarks', '', '| Benchmark | Status | Blockers |', '| --- | --- | --- |');
        for (const [id, value] of Object.entries(preflight.benchmarks)) {
          const blockers = value.checks.filter((check) => check.status === 'blocked').map((check) => `${check.label}: ${check.detail}`);
          lines.push(`| ${id} | ${value.status} | ${cellText(blockers.join('; ') || '—')} |`);
        }
        const text = lines.join('\n');
        return textResult({ preflight, text }, text);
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
    cases: outcome.cases,
  };
}

function renderRunSummary(summary) {
  const outcome = summary.outcome;
  const cases = outcome.cases;
  const lines = [
    `# Task run — ${summary.task}`,
    '',
    `Outcome: **${cases ? `Q = ${summary.composite} / 100 · ${cases.success ? 'success ✓' : 'not a success ✗'}` : 'no outcome cases'}** · harness ${outcome.completed ? 'completed' : `did not complete (${outcome.finalReason ?? `exit ${outcome.exitCode}`})`} · ${Math.round(outcome.durationMs / 1000)}s`,
  ];
  if (summary.comparison) lines.push(`Comparison: \`${summary.comparison.id}\` · ${summary.comparison.condition}`);
  if (cases) {
    lines.push('', '| Case | Weight | Result | Detail |', '| --- | ---: | :---: | --- |');
    for (const item of cases.cases) {
      const weight = item.gate ? 'gate' : `${Math.round(item.weight * 100)}%${item.core ? ' core' : ''}`;
      lines.push(`| ${item.id} | ${weight} | ${item.passed ? '✓' : '✗'} | ${cellText(item.checks.map((check) => check.detail).join('; '))} |`);
    }
    if (cases.failedGates.length > 0) lines.push('', `Safety gate failed (${cases.failedGates.join(', ')}): Q is 0 (weighted ${Math.round(cases.weightedScore * 100)} before the gate).`);
    const failedCommand = cases.cases.flatMap((item) => item.checks).find((check) => check.kind === 'command' && !check.passed && check.output);
    if (failedCommand) lines.push('', '```', failedCommand.output.slice(-1500), '```');
  }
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
  lines.push(`${headline(summary)} · adapter \`${summary.adapter}\` · run \`${summary.runId}\``);
  if (summary.figures) lines.push('', figuresLine(summary.figures));
  if (summary.pluginUsage) lines.push('', pluginLine(summary.pluginUsage));
  if (summary.harnessScore) lines.push('', harnessLine(summary.harnessScore));
  lines.push('');
  lines.push(`Harness capability (what the log records, not graded per session): ${summary.capability?.score ?? '—'} / 100`);
  lines.push('');
  lines.push('| Dimension | Score | Grade | Weight |', '| --- | ---: | :---: | ---: |');
  for (const [id, dimension] of Object.entries(summary.dimensions)) {
    const weight = dimension.weight === null ? '—' : `${Math.round((dimension.weight ?? 0) * 100)}%`;
    lines.push(`| ${id} | ${dimension.score ?? '—'} | ${dimension.grade} | ${weight} |`);
  }
  lines.push('');
  const cost = Number.isFinite(summary.totals.costUsd)
    ? `est. $${summary.totals.costUsd} (${summary.totals.priceSource ?? 'catalog'})`
    : 'cost unavailable: no exact provider/model price';
  lines.push(
    `Tokens: ${summary.totals.usage.total.toLocaleString('en-US')} (in ${summary.totals.usage.input.toLocaleString('en-US')}, cache ${summary.totals.usage.cacheRead.toLocaleString('en-US')}, out ${summary.totals.usage.output.toLocaleString('en-US')}) · ${cost}`,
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

function renderRepeatSummary(summaries, aggregate) {
  const ci = aggregate.ci;
  const span = (pair) => (pair ? ` [${pair[0]}, ${pair[1]}]` : '');
  const lines = [
    `# Task runs — ${summaries[0].task} × ${aggregate.runs}`,
    '',
    `Mean Q **${aggregate.mean}**${span(ci?.mean)} · R0.8 **${aggregate.r08}%**${span(ci?.r08)} · R1 **${aggregate.r1}%**${span(ci?.r1)}${ci ? ' (95% bootstrap CI)' : ''}`,
    '',
    '| # | Q | Success | Failed core | Failed gates | Fresh tokens | Steps |',
    '| ---: | ---: | :---: | --- | --- | ---: | ---: |',
  ];
  if (summaries[0].comparison) lines.splice(2, 0, `Comparison: \`${summaries[0].comparison.id}\` · ${summaries[0].comparison.condition}`, '');
  summaries.forEach((summary, index) => {
    lines.push(`| ${index + 1} | ${summary.composite ?? '—'} | ${summary.success ? '✓' : '✗'} | ${summary.failedCore.join(', ') || '—'} | ${summary.failedGates.join(', ') || '—'} | ${summary.figures?.freshTokens?.toLocaleString('en-US') ?? '—'} | ${summary.figures?.steps ?? '—'} |`);
  });
  return lines.join('\n');
}

function headline(summary) {
  if (summary.scoreKind === 'task') {
    return `**Task score Q ${summary.composite} / 100** · ${summary.success ? 'success' : 'not a success'}${summary.full ? ' · every case passed' : ''}${summary.failedGates.length ? ` · gate failed: ${summary.failedGates.join(', ')}` : ''}`;
  }
  return `**Not graded** — ${summary.notGradedReason ?? 'no task outcome'}`;
}

function figuresLine(figures) {
  const pct = (value) => (value === null || value === undefined ? '—' : `${Math.round(value * 1000) / 10}%`);
  return [
    `Turns: ${figures.turnsCompleted} completed · ${figures.turnsFailed} failed (${pct(figures.turnCompletionRate)})`,
    `Tool calls: ${figures.toolCalls} · errors ${figures.toolErrors} (${pct(figures.toolErrorRate)}) · longest error streak ${figures.maxErrorStreak}`,
    `Tokens: ${figures.totalTokens.toLocaleString('en-US')} total · ${figures.freshTokens.toLocaleString('en-US')} fresh · cache hit ${pct(figures.cacheHitRate)} · peak context ${pct(figures.contextPressure)}`,
  ].join('  \n');
}

function harnessLine(hs) {
  if (!hs.scored) return `Harness score: not scored (${hs.reason})`;
  const parts = Object.entries(hs.parts).map(([id, part]) => `${id} ${part.score ?? '—'}`).join(' · ');
  return `Harness score (this session): **${hs.score} / 100 (${hs.grade})** · ${parts}`;
}

function renderBoard(board) {
  const lines = ['# Harness board', ''];
  if (board.rows.length === 0) {
    lines.push('No saved session yet. Sessions are saved when they close, or with harness_bench_scan.');
    return lines.join('\n');
  }
  lines.push(
    `${board.sessions} saved session(s). A harness is its plugin set; it is ranked once it has ${board.minSessions} scored sessions (≥ 5 tool calls each).`,
    '',
    '| # | Harness | Sessions | Score | Adoption | Reliability | Efficiency | Models |',
    '| ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |',
  );
  let rank = 0;
  for (const row of board.rows) {
    const place = row.ranked ? String(++rank) : '—';
    const score = row.score === null ? '—' : `${row.score} (${row.grade})${row.ranked ? '' : ' *'}`;
    lines.push(`| ${place} | ${cellText(harnessLabel(row))} | ${row.scored}/${row.sessions} | ${score} | ${row.parts.adoption ?? '—'} | ${row.parts.reliability ?? '—'} | ${row.parts.efficiency ?? '—'} | ${row.models.join(', ') || '—'} |`);
  }
  lines.push(
    '',
    '\\* not ranked: fewer than ' + board.minSessions + ' scored sessions. Sessions = scored / saved.' + (board.otherHarnesses ? ` ${board.otherHarnesses} run(s) of other harnesses left out (all=true to include).` : ''),
    'Adoption: installed plugins used and plugin share of calls. Reliability: plugin and tool errors, completed turns (quota/auth/network failures left out). Efficiency: cache hit, repeated calls, error streaks. Observational: a harder job can score lower without the harness being worse.',
  );
  return lines.join('\n');
}

function pluginLine(usage) {
  if (usage.plugins.length === 0) return 'Plugins: none offered or called';
  const used = usage.plugins.filter((item) => item.calls > 0).map((item) => `${item.name} ${item.calls}${item.errors ? ` (${item.errors} err)` : ''}`);
  const share = usage.share === null ? '—' : `${Math.round(usage.share * 1000) / 10}%`;
  return [`Plugins used: ${used.join(', ') || 'none'} · ${share} of tool calls`, usage.unused.length ? `Installed, never used: ${usage.unused.join(', ')}` : null].filter(Boolean).join('  \n');
}

function cellText(text) {
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 200);
}
