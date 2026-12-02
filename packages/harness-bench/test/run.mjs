/**
 * Engine tests. Run with the DSH-bundled Node (Electron in Node mode) or any
 * Node >= 22 that provides `zlib.zstdCompressSync`.
 *
 *   node test/run.mjs
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { BenchEngine } from '../src/engine.js';
import { resolveConfig } from '../src/config.js';
import { foldEvents, makeLiveProjection } from '../src/live/fold.js';
import { LiveMonitor } from '../src/live/monitor.js';

const packageRoot = path.resolve(import.meta.dirname, '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-bench-test-'));
const resultsDir = path.join(work, 'runs');
const config = resolveConfig({ resultsDir, dataDir: packageRoot }, packageRoot);
const engine = new BenchEngine(config);

const base = 1796020800000;

function dshRecords() {
  let seq = 0;
  let time = base;
  const event = (type, data) => {
    seq += 1;
    time += 250;
    return { type, seq: seq - 1, time, data };
  };
  return [
    {
      type: 'session',
      version: 4,
      id: 'session-fixture-1',
      createdAt: base,
      cwd: 'D:\\harness-bench',
      isSeeded: false,
      delegationDepth: 0,
      agentPreset: 'standard',
    },
    event('turn/start', { turn: 1 }),
    event('step/start', { turn: 1, step: 1 }),
    event('user/message', {
      turn: 1,
      step: 1,
      role: 'user',
      id: 'u1',
      content: [{ type: 'text', text: 'Tìm 3 dòng ERROR đầu tiên trong logs/app.log' }],
      source: { kind: 'user' },
    }),
    event('request/context', { provider: 'deepseek-account', model: 'deepseek-flash', contextWindow: 1048576 }),
    event('assistant/message', {
      turn: 1,
      step: 1,
      message: {
        role: 'assistant',
        content: [{ type: 'text', text: 'Đọc log trước.' }],
        source: { kind: 'model', provider: 'deepseek-account', model: 'deepseek-flash' },
      },
      usage: { inputTokens: 1200, outputTokens: 80, cacheReadTokens: 900, cacheWriteTokens: 0, totalTokens: 2180 },
      stream: [],
    }),
    event('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'read', arguments: '{"path":"logs/app.log"}' }),
    event('tool/result', {
      turn: 1,
      step: 1,
      message: { role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: 'ERROR line one' }], isError: false },
    }),
    event('tool/call', {
      turn: 1,
      step: 1,
      callId: 'c2',
      name: 'skill',
      arguments: '{"name":"dsh-doc"}',
    }),
    event('tool/result', {
      turn: 1,
      step: 1,
      message: {
        role: 'tool',
        toolCallId: 'c2',
        content: [{ type: 'text', text: '<skill_content name="dsh-doc">…' }],
        isError: false,
      },
    }),
    event('tool/call', {
      turn: 1,
      step: 1,
      callId: 'c3',
      name: 'mcp__filesystem__read_file',
      arguments: '{"path":"logs/app.log"}',
    }),
    event('tool/result', {
      turn: 1,
      step: 1,
      message: { role: 'tool', toolCallId: 'c3', content: [{ type: 'text', text: 'ok' }], isError: false },
    }),
    event('step/end', { turn: 1, step: 1 }),
    event('turn/end', { turn: 1, reason: { kind: 'completed' } }),
  ];
}

function writeZstdFrames(records, file) {
  const frames = [];
  frames.push(zlib.zstdCompressSync(Buffer.from(`${JSON.stringify(records[0])}\n`)));
  for (let index = 1; index < records.length; index += 3) {
    const chunk = records
      .slice(index, index + 3)
      .map((record) => JSON.stringify(record))
      .join('\n');
    frames.push(zlib.zstdCompressSync(Buffer.from(`${chunk}\n`)));
  }
  fs.writeFileSync(file, Buffer.concat(frames));
}

const dshFile = path.join(work, 'session.v4.jsonl.zstd');
writeZstdFrames(dshRecords(), dshFile);

// 1. DSH session log, decoded from multiple zstd frames, with a task attached.
const dshResult = engine.scan({ source: dshFile, task: '01-token-heavy-read', suite: 'core' });
assert.equal(dshResult.scorecard.source.adapter, 'dsh', 'adapter detection');
assert.equal(dshResult.run.log.events, dshRecords().length - 1, 'every event decoded from its own zstd frame');
assert.equal(dshResult.run.log.hasSeq, true, 'sequence numbers detected');
assert.equal(dshResult.run.calls.length, 3, 'three tool calls');
assert.equal(dshResult.run.totals.usage.total, 2180, 'usage summed');
assert.ok(dshResult.run.skills.some((skill) => skill.name === 'dsh-doc'), 'skill name extracted from arguments');
assert.ok(dshResult.run.plugins.some((plugin) => plugin.name === 'mcp:filesystem'), 'MCP owner attributed');
assert.equal(dshResult.scorecard.task?.id, '01-token-heavy-read', 'task attached');
assert.ok(dshResult.scorecard.dimensions.task.score === 100, 'task checklist satisfied');
assert.ok(dshResult.scorecard.composite.score >= 70, `DSH composite ${dshResult.scorecard.composite.score} >= 70`);
assert.ok(fs.existsSync(path.join(resultsDir, 'runs', dshResult.scorecard.runId, 'report.md')), 'report written');

// 2. The same events as a plain (uncompressed) JSONL file.
const plainFile = path.join(work, 'session.v4.jsonl');
fs.writeFileSync(plainFile, dshRecords().map((record) => JSON.stringify(record)).join('\n'));
const plain = engine.scan({ source: plainFile, save: false });
assert.equal(plain.scorecard.source.adapter, 'dsh', 'plain JSONL detected');
assert.equal(plain.run.log.events, dshResult.run.log.events, 'same event count');

// 3. Claude Code transcript.
const claude = engine.scan({ source: path.join(packageRoot, 'fixtures', 'claude-code.jsonl') });
assert.equal(claude.scorecard.source.adapter, 'claude-code', 'Claude Code detected');
assert.equal(claude.run.calls.length, 2, 'two Claude tool calls');
assert.ok(claude.run.totals.usage.cacheRead > 0, 'cache read tokens mapped');
assert.ok(claude.scorecard.composite.score > 40, 'Claude composite is plausible');

// 4. Generic JSONL.
// Every saved run carries its chart timeline (redrawable and comparable later).
assert.equal(dshResult.scorecard.timeline.source, 'projection', 'timeline: DSH logs replay the live projection');
assert.equal(dshResult.scorecard.timeline.series[0].calls, 3, 'timeline: same numbers as live');
const savedTimeline = JSON.parse(fs.readFileSync(path.join(resultsDir, 'runs', dshResult.scorecard.runId, 'scorecard.json'), 'utf8')).timeline;
assert.equal(savedTimeline.series.length, dshResult.scorecard.timeline.series.length, 'timeline: persisted in scorecard.json');
assert.equal(claude.scorecard.timeline.source, 'run', 'timeline: other harnesses rebuild it from the normalized run');
assert.ok(claude.scorecard.timeline.series.length > 0, 'timeline: claude-code run has points');
const generic = engine.scan({ source: path.join(packageRoot, 'fixtures', 'generic.jsonl') });
assert.equal(generic.scorecard.source.adapter, 'generic', 'generic adapter');
assert.equal(generic.scorecard.harness.name, 'codex', 'harness name from the session record');
assert.equal(generic.run.log.compactions, 1, 'compaction counted');

// 5. Stored artifacts and leaderboard.
const index = engine.runs();
assert.equal(index.length, 3, 'three saved runs');
const latest = engine.latest();
assert.equal(latest.runId, generic.scorecard.runId, 'latest points at the newest run');
const board = engine.leaderboard();
assert.equal(board.length, 3, 'one leaderboard row per harness');
const dshRow = board.find((row) => row.harness === 'dsh');
assert.equal(dshRow?.task, 'core/01-token-heavy-read', 'leaderboard rows are keyed by task, not mixed across tasks');
const report = engine.report(dshResult.scorecard.runId);
assert.ok(report.markdown.includes('Harness Bench'), 'report renders');
assert.ok(report.markdown.includes('Tool / skill / plugin calls'), 'report includes the calls dimension');

// 6. Unknown inputs fail with actionable messages.
assert.throws(() => engine.scan({ source: path.join(work, 'missing.jsonl') }), /ENOENT|no such file/i);
assert.throws(() => engine.scan({ source: dshFile, adapter: 'nope' }), /unknown adapter/);

// 7. Finished-project audit: Harness Evidence + Harness Effectiveness.
const projectRoot = path.join(work, 'fixture-project');
writeFixtureProject(projectRoot);
const project = engine.auditProject({ path: projectRoot, name: 'fixture-project' });
assert.equal(project.scorecard.mode, 'project', 'project mode recorded');
assert.ok(project.scorecard.dimensions.evidence.score >= 80, `evidence ${project.scorecard.dimensions.evidence.score} >= 80`);
assert.ok(project.scorecard.dimensions.effectiveness.score >= 70, `effectiveness ${project.scorecard.dimensions.effectiveness.score} >= 70`);
assert.ok(project.scorecard.composite.score >= 80, `project composite ${project.scorecard.composite.score} >= 80`);
assert.ok(project.scorecard.totals.rules >= 1 && project.scorecard.totals.skills >= 2, 'rules and skills detected');
assert.ok(project.scorecard.totals.hooks >= 1 && project.scorecard.totals.workflows >= 1, 'hooks and workflows detected');
const projectReport = engine.report(project.scorecard.runId);
assert.ok(projectReport.markdown.includes('Harness audit'), 'project report renders');
assert.ok(projectReport.markdown.includes('Harness effectiveness'), 'project report has both axes');

const bareRoot = path.join(work, 'bare-project');
fs.mkdirSync(path.join(bareRoot, 'src'), { recursive: true });
fs.writeFileSync(path.join(bareRoot, 'src', 'index.js'), 'export const answer = 42;\n');
const bare = engine.auditProject({ path: bareRoot, name: 'bare-project' });
assert.ok(bare.scorecard.composite.score < 20, `bare project ${bare.scorecard.composite.score} < 20`);

// 8. Adversarial: the same layout filled with placeholders must score far lower.
const fakeRoot = path.join(work, 'fake-project');
writeFakeProject(fakeRoot);
const fake = engine.auditProject({ path: fakeRoot, name: 'fake-project', save: false });
const fakeChecks = Object.fromEntries(
  [...fake.scorecard.dimensions.evidence.checks, ...fake.scorecard.dimensions.effectiveness.checks].map((item) => [item.id, item.status]),
);
assert.equal(fakeChecks['evidence.skills.depth'], 'fail', 'stub skills earn no depth');
assert.equal(fakeChecks['evidence.agents.depth'], 'fail', 'stub agents earn no depth');
assert.equal(fakeChecks['evidence.rules.grounded'], 'fail', 'rules pointing at a missing script and path are not grounded');
assert.equal(fakeChecks['evidence.hooks.wired'], 'fail', 'an echo-only hook is not a gate');
assert.equal(fakeChecks['evidence.workflows.wired'], 'fail', 'an echo-only CI is not a gate');
assert.equal(fakeChecks['eff.error.typecheck'], 'warn', 'tsconfig that nothing runs is only a warning');
assert.ok(
  fake.scorecard.composite.score <= project.scorecard.composite.score - 30,
  `fake ${fake.scorecard.composite.score} is at least 30 below real ${project.scorecard.composite.score}`,
);

// 9. Git history: harness adopted early and maintained vs bolted on at the end.
if (gitAvailable()) {
  const harnessFiles = {
    'AGENTS.md': realRules(),
    '.claude/skills/review/SKILL.md': skill('review', 'Review a diff for regressions before it is committed.'),
    'package.json': JSON.stringify({ name: 'g', private: true, scripts: { test: 'node --test', lint: 'eslint src' } }, null, 2),
  };
  const steady = [{ files: { ...harnessFiles, 'src/index.js': 'export const v = 0;\n' }, subject: 'Set up project and agent rules' }];
  for (let index = 1; index <= 24; index += 1) {
    const files = { [`src/m${index}.js`]: `export const v = ${index};\n`, [`test/m${index}.test.js`]: `// test ${index}\n` };
    if (index % 6 === 0) files['AGENTS.md'] = `${realRules()}\n- Lesson ${index}: keep \`src/m${index}.js\` pure.\n`;
    steady.push({
      files,
      subject: index % 8 === 0 ? `Fix edge case in m${index}` : `Add module m${index}`,
      author: index % 2 === 0 ? 'b' : 'a',
      trailer: index % 3 === 0 ? 'Co-Authored-By: Claude <noreply@anthropic.com>' : undefined,
    });
  }
  const steadyRoot = path.join(work, 'git-steady');
  buildGitProject(steadyRoot, steady);

  const bolted = [];
  for (let index = 0; index < 24; index += 1) {
    bolted.push({ files: { [`src/m${index}.js`]: `export const v = ${index};\n` }, subject: index % 3 === 0 ? `fix bug in m${index}` : `add m${index}`, author: index % 2 ? 'b' : 'a' });
  }
  bolted.push({ files: { ...harnessFiles, 'test/smoke.test.js': '// smoke\n' }, subject: 'Add harness for grading' });
  const boltedRoot = path.join(work, 'git-bolted');
  buildGitProject(boltedRoot, bolted);

  const steadyAudit = engine.auditProject({ path: steadyRoot, name: 'git-steady', save: false });
  const boltedAudit = engine.auditProject({ path: boltedRoot, name: 'git-bolted', save: false });
  const steadyGroups = steadyAudit.scorecard.dimensions.effectiveness.evidence.groups;
  const boltedGroups = boltedAudit.scorecard.dimensions.effectiveness.evidence.groups;
  const statusOf = (audit, id) => audit.scorecard.dimensions.effectiveness.checks.find((item) => item.id === id)?.status;
  assert.equal(steadyAudit.scorecard.dimensions.effectiveness.evidence.history.available, true, 'history read');
  assert.equal(statusOf(steadyAudit, 'eff.evolution.adoption'), 'pass', 'early adoption passes');
  assert.equal(statusOf(steadyAudit, 'eff.evolution.maintained'), 'pass', 'maintained harness passes');
  assert.equal(statusOf(steadyAudit, 'eff.evolution.team'), 'pass', 'two maintainers pass');
  assert.equal(statusOf(steadyAudit, 'eff.evolution.agent-commits'), 'pass', 'agent trailers detected');
  assert.equal(statusOf(boltedAudit, 'eff.evolution.adoption'), 'fail', 'bolted-on harness fails adoption');
  assert.equal(statusOf(boltedAudit, 'eff.evolution.maintained'), 'fail', 'never-touched harness fails maintenance');
  assert.ok(steadyGroups.evolution >= 80, `steady evolution ${steadyGroups.evolution} >= 80`);
  assert.ok(boltedGroups.evolution <= 30, `bolted evolution ${boltedGroups.evolution} <= 30`);
} else {
  console.warn('git not found: history tests skipped');
}

const boardAfterAudit = engine.leaderboard();
const projectRow = boardAfterAudit.find((row) => row.mode === 'project');
assert.ok(projectRow, 'project row appears in the leaderboard');
assert.equal(projectRow.task, null, 'project rows are not mixed into run tasks');
assert.ok(boardAfterAudit.some((row) => row.mode === 'run'), 'run rows keep their own mode');

// 10. Live: the harnessBench projection fold over committed events.
const projection = makeLiveProjection(config);
const liveEvents = dshRecords().slice(1);
// Current DSH logs carry the tool-result call id at message.source.callId.
for (const event of liveEvents) {
  if (event.type === 'tool/result') {
    const { toolCallId, ...message } = event.data.message;
    event.data.message = { ...message, source: { kind: 'tool', callId: toolCallId } };
  }
}
const folded = foldEvents(projection, liveEvents);
assert.equal(folded.v.calls, 3, 'live: three tool calls');
assert.equal(folded.v.pendingCalls, 0, 'live: every result matched by source.callId');
assert.equal(folded.v.usage.total, 2180, 'live: usage summed');
assert.equal(folded.v.byCategory.skill, 1, 'live: skill call classified');
assert.equal(folded.v.byCategory.mcp, 1, 'live: MCP call classified');
assert.equal(folded.v.skills['dsh-doc'], 1, 'live: skill name extracted');
assert.equal(folded.v.owners['mcp:filesystem'], 1, 'live: MCP owner attributed');
assert.equal(folded.v.contextWindow, 1048576, 'live: context window from request/context');
assert.equal(folded.v.turns, 1, 'live: turn counted');
assert.equal(folded.v.status, 'ok', 'live: no alerts on a healthy run');
assert.deepEqual(projection.wire.viewSchema.parse(projection.wire.view(folded)), folded.v, 'live: view passes its schema');
assert.equal(projection.stateSchema.parse(JSON.parse(JSON.stringify(folded))).v.calls, 3, 'live: state survives a JSON checkpoint');
assert.equal(projection.apply(folded, { type: 'user/message', seq: 99, time: base, data: {} }), folded, 'live: ignored events keep the state reference');
const pendingOnly = projection.apply(folded, { type: 'tool/call', seq: 100, time: base, data: { callId: 'x', name: 'read', arguments: '{}' } });
assert.notEqual(pendingOnly.v, folded.v, 'live: a new call changes the view');

let noisy = projection.apply(projection.init(), { type: 'request/context', seq: 0, time: base, data: { contextWindow: 10000 } });
for (let index = 0; index < 3; index += 1) {
  noisy = projection.apply(noisy, { type: 'tool/call', seq: 1 + index * 2, time: base + index, data: { callId: `r${index}`, name: 'grep', arguments: '{"q":"x"}' } });
  noisy = projection.apply(noisy, {
    type: 'tool/result',
    seq: 2 + index * 2,
    time: base + index,
    data: { message: { role: 'tool', isError: true, source: { kind: 'tool', callId: `r${index}` }, content: [] } },
  });
}
noisy = projection.apply(noisy, { type: 'assistant/message', seq: 10, time: base + 9, data: { usage: { inputTokens: 9000, outputTokens: 50 } } });
const codes = noisy.v.alerts.map((alert) => alert.code);
assert.ok(codes.includes('tool-loop'), 'live: identical repeated calls raise tool-loop');
assert.ok(codes.includes('error-streak'), 'live: consecutive failures raise error-streak');
assert.ok(codes.includes('context-pressure'), 'live: 90% context raises context-pressure');
assert.equal(noisy.v.status, 'error', 'live: worst severity becomes the status');

// 10b. Live: per-step series for the charts.
assert.equal(folded.v.series.length, 1, 'series: one point per model step');
assert.deepEqual(
  { input: folded.v.series[0].input, cacheRead: folded.v.series[0].cacheRead, output: folded.v.series[0].output, calls: folded.v.series[0].calls },
  { input: 1200, cacheRead: 900, output: 80, calls: 3 },
  'series: step tokens and the calls issued in that step',
);
assert.equal(noisy.v.series[0].errors, 0, 'series: errors before the first step are not charted on a later point');
assert.equal(noisy.v.errorsByCategory.core, 3, 'series: failures counted by category');
assert.ok(noisy.v.alerts.every((alert) => Number.isFinite(alert.point)), 'series: every alert carries its step point');
let manySteps = projection.init();
for (let index = 1; index <= 230; index += 1) {
  manySteps = projection.apply(manySteps, { type: 'assistant/message', seq: index, time: base + index, data: { turn: 1, step: index, usage: { inputTokens: 10, outputTokens: 1 } } });
}
assert.equal(manySteps.v.series.length, 200, 'series: bounded to 200 points');
assert.equal(manySteps.v.droppedPoints, 30, 'series: dropped points counted');
assert.equal(manySteps.v.series[199].n, 230, 'series: point numbers keep counting');
let compacted = projection.apply(folded, { type: 'compaction/end', seq: 200, time: base + 999, data: {} });
compacted = projection.apply(compacted, { type: 'assistant/message', seq: 201, time: base + 1000, data: { turn: 2, step: 1, usage: { inputTokens: 300, outputTokens: 5 } } });
assert.equal(compacted.v.series[compacted.v.series.length - 1].compaction, true, 'series: compaction marks the next step');

// 11. Live: the monitor follows session events through a Cordis-shaped context.
const handlers = {};
const effects = [];
const preexisting = {
  id: 'pre-1',
  header: { type: 'session', version: 4, id: 'pre-1', cwd: 'D:\\work', createdAt: base },
  snapshotEvents: () => liveEvents,
};
const fakeCtx = {
  on: (name, handler) => {
    (handlers[name] ??= []).push(handler);
  },
  effect: (fn) => effects.push(fn()),
  get: (name) => (name === 'sessions' ? { list: () => [preexisting] } : undefined),
  logger: { warn: (message) => assert.fail(`unexpected live warning: ${message}`) },
};
const emit = (name, ...args) => (handlers[name] ?? []).forEach((handler) => handler(...args));
const liveConfig = resolveConfig({ resultsDir, dataDir: packageRoot, live: { saveOnDispose: true } }, packageRoot);
const liveEngine = new BenchEngine(liveConfig);
liveEngine.live = new LiveMonitor(fakeCtx, liveEngine, liveConfig).start();
await new Promise((resolve) => setTimeout(resolve, 20));
const seededRow = liveEngine.liveSessions().find((row) => row.sessionId === 'pre-1');
assert.ok(seededRow?.scorecard, 'live: a session live before mount is seeded and scored');
assert.equal(seededRow.scorecard.totals.toolCalls, 3, 'live: seeded score covers the whole session');
assert.equal(seededRow.partial, false, 'live: seeded capture is complete');

const fresh = { id: 'new-1', header: { type: 'session', version: 4, id: 'new-1', createdAt: base } };
emit('session/created', fresh);
for (const event of liveEvents.slice(0, -1)) emit('session/event', fresh, event);
assert.equal(liveEngine.liveSessions().find((row) => row.sessionId === 'new-1').scorecard, null, 'live: no score before the turn ends');
emit('session/event', fresh, liveEvents[liveEvents.length - 1]);
await new Promise((resolve) => setTimeout(resolve, 20));
const freshRow = liveEngine.liveSessions().find((row) => row.sessionId === 'new-1');
assert.ok(freshRow.scorecard.composite.score > 0, 'live: rescored at turn end');
assert.ok(freshRow.scorecard.dimensions.tokens.score > 0, 'live: token dimension scored from live usage');
const liveScan = liveEngine.scan({ source: 'live:new-1', save: false });
assert.equal(liveScan.scorecard.source.file, 'live:new-1', 'live: scan source="live:<id>" scores the running session');
const runsBefore = liveEngine.runs().length;
emit('session/disposed', fresh);
assert.equal(liveEngine.runs().length, runsBefore + 1, 'live: saveOnDispose persists the final run');
assert.ok(!liveEngine.liveSessions().some((row) => row.sessionId === 'new-1'), 'live: disposed session retired');
assert.throws(() => liveEngine.scan({ source: 'live:missing' }), /no live session/);
assert.throws(() => engine.scan({ source: 'live' }), /not running/);
for (const dispose of effects) dispose?.();

// 12. Runner: run a task end to end on a (fake) headless harness, verify the outcome, score the log.
const fakeSessions = path.join(work, 'fake-sessions');
const runnerConfig = (fix) =>
  resolveConfig(
    {
      resultsDir,
      dataDir: packageRoot,
      sessionsDir: fakeSessions,
      runner: { command: [process.execPath, path.join(packageRoot, 'test', 'fake-dsh.mjs')], env: { FAKE_DSH_SESSIONS: fakeSessions, FAKE_DSH_FIX: fix ? '1' : '0' } },
    },
    packageRoot,
  );
const fixedRun = await new BenchEngine(runnerConfig(true)).runTask({ task: '03-multi-step-edit' });
assert.equal(fixedRun.outcome.completed, true, 'runner: harness completed');
assert.equal(fixedRun.outcome.verify.passed, true, 'runner: verify passes when the agent fixed the code');
assert.ok(!fs.existsSync(fixedRun.outcome.workDir), 'runner: temporary workspace removed');
const fixedTask = fixedRun.scorecard.dimensions.task;
assert.equal(fixedTask.checks.find((item) => item.id === 'task.verify').status, 'pass', 'runner: task.verify pass');
assert.equal(fixedTask.checks.find((item) => item.id === 'task.prompt').status, 'pass', 'runner: the runner attests the prompt');
assert.ok(fixedTask.score > 0, 'runner: task dimension scored');
assert.equal(fixedRun.scorecard.outcome.verify.passed, true, 'runner: outcome stored on the scorecard');
assert.ok(fs.readFileSync(path.join(packageRoot, 'suites/core/tasks/03-multi-step-edit/workspace/src/sum.js'), 'utf8').includes('a - b'), 'runner: the task workspace itself is never modified');

const brokenRun = await new BenchEngine(runnerConfig(false)).runTask({ task: '03-multi-step-edit', keep: true, save: false });
assert.equal(brokenRun.outcome.verify.passed, false, 'runner: verify fails when the bug is left in');
assert.equal(brokenRun.scorecard.dimensions.task.score, 0, 'runner: a failed verify zeroes the task dimension (chain rule)');
assert.ok(fs.existsSync(brokenRun.outcome.workDir), 'runner: keep=true leaves the workspace');
fs.rmSync(brokenRun.outcome.workDir, { recursive: true, force: true });

const logOnly = engine.scan({ source: path.join(fakeSessions, '--fake-cwd--', fixedRun.outcome.sessionId, 'session.v4.jsonl'), suite: 'core', task: '03-multi-step-edit', save: false });
assert.equal(logOnly.scorecard.dimensions.task.checks.find((item) => item.id === 'task.verify').status, 'na', 'runner: a log-only scan cannot claim the outcome');
await assert.rejects(new BenchEngine(config).runTask({ task: '03-multi-step-edit' }), /runner.command is not configured/);

console.log(
  JSON.stringify(
    {
      ok: true,
      work,
      runs: board.map((row) => ({ harness: row.harness, version: row.version, composite: row.composite, runs: row.runs })),
    },
    null,
    2,
  ),
);

function skill(name, description) {
  return `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n\n1. Read the relevant files under src/ and test/ before acting.\n2. ${description} Explain each step and why.\n3. Run npm test and npm run lint; stop and report if either fails.\n4. Summarise what changed, what was verified, and what was not.\n`;
}

function agent(name, role) {
  return `---\nname: ${name.toLowerCase()}\ndescription: ${role}\n---\n\n# ${name}\n\n${role} It never edits files outside src/ and test/, and it reports results as a short checklist with evidence for each item.\n`;
}

function realRules() {
  return [
  '# Project rules',
  '',
  '- Source lives in `src/`; the public entry point is `src/index.js`. Keep exports stable.',
  '- Every change to `src/` ships with a test under `test/`, written with node:assert.',
  '- Run `npm test` and `npm run lint` before calling work done; both must pass.',
  '- Prefer small, reviewable commits with a one-line imperative subject.',
  '- Record architecture decisions in `docs/adr/` using the numbered template.',
  ].join('\n');
}

function writeFiles(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}

/** Same layout as a real harness, but every artifact is a placeholder. */
function writeFakeProject(root) {
  const stub = '---\nname: x\n---\n\nTODO\n';
  writeFiles(root, {
    'AGENTS.md': '# Rules\n\nFollow best practices. Run `npm run verify` and keep `src/core/` clean.\n',
    '.claude/skills/a/SKILL.md': stub,
    '.claude/skills/b/SKILL.md': stub,
    '.claude/skills/c/SKILL.md': stub,
    '.claude/agents/one.md': '# One\n',
    '.claude/agents/two.md': '# Two\n',
    '.husky/pre-commit': '#!/bin/sh\n# npm test\necho "check passed"\n',
    '.github/workflows/ci.yml': 'name: ci\non: [push]\njobs:\n  ok:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo "test lint ok"\n',
    'tsconfig.json': '{}\n',
    'package.json': JSON.stringify({ name: 'fake', private: true, scripts: { start: 'node src/index.js' } }, null, 2),
    'src/index.js': 'export const answer = 42;\n',
    'test/index.test.js': "import assert from 'node:assert/strict';\nassert.equal(42, 42);\n",
    'README.md': '# Fake\n',
  });
}

function gitAvailable() {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Build a repository commit by commit. Each step is
 * { files: {rel: content}, subject, author?: 'a'|'b', trailer?: string }.
 */
function buildGitProject(root, steps) {
  fs.mkdirSync(root, { recursive: true });
  const run = (args, env = {}) =>
    execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=.nohooks', '-c', 'core.autocrlf=false', ...args], {
      cwd: root,
      stdio: 'ignore',
      env: { ...process.env, ...env },
    });
  run(['init', '-q']);
  const people = { a: ['Ana', 'ana@example.test'], b: ['Binh', 'binh@example.test'] };
  steps.forEach((step, index) => {
    writeFiles(root, step.files);
    run(['add', '-A']);
    const [name, email] = people[step.author ?? 'a'];
    const date = new Date(base + index * 86_400_000).toISOString();
    const message = step.trailer ? `${step.subject}\n\n${step.trailer}` : step.subject;
    run(['commit', '-q', '--allow-empty', '-m', message], {
      GIT_AUTHOR_NAME: name,
      GIT_AUTHOR_EMAIL: email,
      GIT_COMMITTER_NAME: name,
      GIT_COMMITTER_EMAIL: email,
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
    });
  });
}

function writeFixtureProject(root) {
  const files = {
    'AGENTS.md': realRules(),
    '.claude/skills/review/SKILL.md': skill('review', 'Review a diff for regressions before it is committed.'),
    '.claude/skills/docs/SKILL.md': skill('docs', 'Write user-facing documentation for a changed feature.'),
    '.claude/skills/release/SKILL.md': skill('release', 'Prepare a release: changelog, version bump, tag.'),
    '.claude/agents/reviewer.md': agent('Reviewer', 'Reads the staged diff, runs the test suite, and lists regressions with file and line.'),
    '.claude/agents/fixer.md': agent('Fixer', 'Takes one failing test or lint error and applies the smallest change that fixes it.'),
    '.husky/pre-commit': 'npm test\nnpm run lint\n',
    '.github/workflows/ci.yml':
      'name: ci\non:\n  push:\n  pull_request:\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm ci\n      - run: npm test\n      - run: npm run lint\n',
    '.github/dependabot.yml': 'version: 2\n',
    'package.json': JSON.stringify(
      { name: 'fixture', private: true, scripts: { test: 'node test/index.test.js', lint: 'eslint src' }, engines: { node: '>=20' } },
      null,
      2,
    ),
    'package-lock.json': '{}\n',
    '.nvmrc': '20\n',
    '.eslintrc.json': '{}\n',
    '.prettierrc': '{}\n',
    'src/index.js': 'export const answer = 42;\n',
    'test/index.test.js': "import assert from 'node:assert/strict';\nassert.equal(42, 42);\n",
    'README.md': `# Fixture\n\nnpm install\nnpm test\n\n${'Usage notes.\n'.repeat(80)}`,
    'docs/architecture.md': '# Architecture\n',
    'docs/guide.md': '# Guide\n',
    'docs/adr/0001-choice.md': '# ADR 1\n',
  };
  writeFiles(root, files);
}
