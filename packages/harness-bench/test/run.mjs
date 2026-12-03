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
// A log scan has no executed task: no score, only figures + capability.
assert.equal(dshResult.scorecard.composite.kind, 'observed', 'a log-only scan is observed, not graded');
assert.equal(dshResult.scorecard.composite.score, null, 'no task score without a run');
assert.ok(dshResult.scorecard.capability.score >= 70, `DSH capability ${dshResult.scorecard.capability.score} >= 70`);
assert.equal(dshResult.scorecard.dimensions.task.weight, null, 'the task is not a weighted capability');
assert.equal(dshResult.scorecard.figures.toolCalls, 3, 'figures: tool calls');
assert.equal(dshResult.scorecard.figures.totalTokens, 2180, 'figures: total tokens');
assert.equal(
  dshResult.scorecard.figures.freshTokens,
  dshResult.run.totals.usage.input + dshResult.run.totals.usage.cacheWrite + dshResult.run.totals.usage.output,
  'figures: fresh tokens exclude cache reads',
);
for (const id of ['cache.effective', 'context.pressure', 'efficiency.step', 'efficiency.tool-call', 'calls.error-rate']) {
  const all = Object.values(dshResult.scorecard.dimensions).flatMap((dimension) => dimension.checks.map((item) => item.id));
  assert.ok(!all.includes(id), `${id} is a figure, not a capability check`);
}
assert.ok(fs.existsSync(path.join(resultsDir, 'runs', dshResult.scorecard.runId, 'report.md')), 'report written');

// 2. The same events as a plain (uncompressed) JSONL file.
const plainFile = path.join(work, 'session.v4.jsonl');
fs.writeFileSync(plainFile, dshRecords().map((record) => JSON.stringify(record)).join('\n'));
const plain = engine.scan({ source: plainFile, save: false });
assert.equal(plain.scorecard.source.adapter, 'dsh', 'plain JSONL detected');
assert.equal(plain.run.log.events, dshResult.run.log.events, 'same event count');

// 2b. DSH can re-append a settled tool result much later (seen around
// compaction): the first result is the completion, copies are only counted.
{
  const records = dshRecords();
  const firstResult = records.find((record) => record.type === 'tool/result');
  const lastSeq = Math.max(...records.map((record) => record.seq ?? 0));
  const copy = JSON.parse(JSON.stringify(firstResult));
  copy.seq = lastSeq + 1;
  copy.time = firstResult.time + 30 * 60 * 1000;
  copy.data.message.isError = true;
  const dupFile = path.join(work, 'dup.session.v4.jsonl');
  fs.writeFileSync(dupFile, [...records, copy].map((record) => JSON.stringify(record)).join('\n'));
  const dup = engine.scan({ source: dupFile, save: false });
  const callId = firstResult.data.message.toolCallId ?? firstResult.data.message.source?.callId;
  const call = dup.run.calls.find((entry) => entry.id === callId || entry.callId === callId) ?? dup.run.calls[0];
  assert.equal(dup.run.calls.length, 3, 'dup: still three calls');
  assert.ok(call.durationMs < 60 * 1000, `dup: duration from the first result (${call.durationMs} ms)`);
  assert.equal(dup.scorecard.totals.toolErrors, plain.scorecard.totals.toolErrors, 'dup: re-appended copy adds no tool error');
  assert.equal(dup.scorecard.totals.duplicateResults, 1, 'dup: copy counted');
  const liveCopy = JSON.parse(JSON.stringify(copy));
  const { toolCallId, ...message } = liveCopy.data.message;
  liveCopy.data.message = { ...message, source: { kind: 'tool', callId: toolCallId ?? message.source?.callId } };
  const liveRecords = records.slice(1).map((record) => {
    if (record.type !== 'tool/result') return record;
    const { toolCallId: id, ...rest } = record.data.message;
    return { ...record, data: { ...record.data, message: { ...rest, source: { kind: 'tool', callId: id ?? rest.source?.callId } } } };
  });
  const liveDef = makeLiveProjection(config);
  const without = foldEvents(liveDef, liveRecords);
  const withCopy = foldEvents(liveDef, [...liveRecords, liveCopy]);
  assert.equal(withCopy.v.errors, without.v.errors, 'dup live: copy adds no error');
  assert.equal(withCopy.v.toolMs, without.v.toolMs, 'dup live: copy adds no tool time');
}

// 3. Claude Code transcript.
const claude = engine.scan({ source: path.join(packageRoot, 'fixtures', 'claude-code.jsonl') });
assert.equal(claude.scorecard.source.adapter, 'claude-code', 'Claude Code detected');
assert.equal(claude.run.calls.length, 2, 'two Claude tool calls');
assert.ok(claude.run.totals.usage.cacheRead > 0, 'cache read tokens mapped');
assert.ok(claude.scorecard.capability.score > 40, 'Claude capability is plausible');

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
assert.equal(engine.latestRun().runId, generic.scorecard.runId, 'latestRun: newest session run');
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
assert.equal(engine.latest().runId, project.scorecard.runId, 'latest.json is the audit');
assert.notEqual(engine.latestRun().mode, 'project', 'panel saved tab skips project audits');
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
assert.equal(folded.v.toolDurationSamples, 3, 'live: each paired call has a latency sample');
assert.equal(folded.v.avgToolDurationMs, 250, 'live: average latency is derived from call/result timestamps');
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

// Alerts say why a turn failed, count a repeated failure once, and judge tokens without cache reads.
{
  let failing = projection.init();
  const quota = (seq, id) => ({ type: 'turn/end', seq, time: base + seq, data: { turn: seq, reason: { kind: 'error', error: { code: 'ACCOUNT_QUOTA', message: `Insufficient Balance (request_id: ${id})` } } } });
  failing = projection.apply(failing, quota(1, 'a1'));
  failing = projection.apply(failing, quota(2, 'b2'));
  failing = projection.apply(failing, { type: 'turn/end', seq: 3, time: base + 3, data: { turn: 3, reason: { kind: 'error', error: { message: 'network down' } } } });
  const turnAlerts = failing.v.alerts.filter((alert) => alert.code === 'turn-error');
  assert.equal(turnAlerts.length, 2, 'alerts: the same failure is one line');
  assert.equal(turnAlerts[0].message, '2 turns failed: ACCOUNT_QUOTA: Insufficient Balance', 'alerts: cause shown, request id dropped, repeats counted');
  assert.equal(turnAlerts[1].message, 'turn failed: network down', 'alerts: a message without a code is still shown');
  assert.ok(projection.stateSchema.parse(JSON.parse(JSON.stringify(failing))), 'alerts: state with counted alerts survives a checkpoint');

  const usageStep = (seq, usage) => ({ type: 'assistant/message', seq, time: base + seq, data: { turn: 1, step: seq, usage } });
  let cached = projection.apply(projection.init(), { type: 'turn/start', seq: 0, time: base, data: { turn: 1 } });
  cached = projection.apply(cached, usageStep(1, { inputTokens: 2000, cacheReadTokens: 300000, outputTokens: 100 }));
  assert.ok(!cached.v.alerts.some((alert) => alert.code === 'step-heavy'), 'alerts: a long but cached prompt is not a heavy step');
  cached = projection.apply(cached, usageStep(2, { inputTokens: 250000, cacheReadTokens: 5000, outputTokens: 80 }));
  const miss = cached.v.alerts.find((alert) => alert.code === 'step-heavy');
  assert.ok(miss && /^cache miss: 250,000 input tokens not cached/.test(miss.message), 'alerts: an uncached long prompt is reported as a cache miss');
}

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
assert.ok(freshRow.scorecard.capability.score > 0, 'live: rescored at turn end');
assert.ok(freshRow.scorecard.figures.turnsEnded >= 1, 'live: figures at turn end');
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
assert.equal(fixedRun.outcome.cases.score, 1, 'runner: every case passes when the agent fixed the code');
assert.equal(fixedRun.outcome.cases.success, true, 'runner: task success');
assert.ok(!fs.existsSync(fixedRun.outcome.workDir), 'runner: temporary workspace removed');
const fixedTask = fixedRun.scorecard.dimensions.task;
assert.equal(fixedTask.checks.find((item) => item.id === 'task.case.tests_pass').status, 'pass', 'runner: tests_pass case');
assert.equal(fixedTask.checks.find((item) => item.id === 'task.case.test_untouched').status, 'pass', 'runner: safety gate holds');
assert.equal(fixedTask.checks.find((item) => item.id === 'task.prompt').status, 'pass', 'runner: the runner attests the prompt');
assert.ok(fixedTask.score > 0, 'runner: task dimension scored');
assert.equal(fixedRun.scorecard.composite.kind, 'task', 'runner: an executed task is graded');
assert.equal(fixedRun.scorecard.composite.score, 100, 'runner: Q = 100 when every case passes');
assert.equal(fixedRun.scorecard.composite.full, true, 'runner: counts toward R1');
assert.equal(fixedRun.scorecard.outcome.cases.success, true, 'runner: outcome stored on the scorecard');
assert.ok(fs.readFileSync(path.join(packageRoot, 'suites/core/tasks/03-multi-step-edit/workspace/src/sum.js'), 'utf8').includes('a - b'), 'runner: the task workspace itself is never modified');

const brokenRun = await new BenchEngine(runnerConfig(false)).runTask({ task: '03-multi-step-edit', keep: true, save: false });
assert.deepEqual(brokenRun.outcome.cases.failedCore, ['tests_pass', 'fix_in_source'], 'runner: core cases fail when the bug is left in');
assert.equal(brokenRun.scorecard.dimensions.task.score, 0, 'runner: a failed verify zeroes the task dimension (chain rule)');
assert.equal(brokenRun.scorecard.composite.score, 0, 'runner: a failed verify scores 0 overall, whatever the log quality');
assert.ok(fs.existsSync(brokenRun.outcome.workDir), 'runner: keep=true leaves the workspace');
fs.rmSync(brokenRun.outcome.workDir, { recursive: true, force: true });

const logOnly = engine.scan({ source: path.join(fakeSessions, '--fake-cwd--', fixedRun.outcome.sessionId, 'session.v4.jsonl'), suite: 'core', task: '03-multi-step-edit', save: false });
assert.equal(logOnly.scorecard.dimensions.task.checks.find((item) => item.id === 'task.case.tests_pass').status, 'na', 'runner: a log-only scan cannot claim the outcome');
assert.equal(logOnly.scorecard.composite.score, null, 'runner: a log-only scan of a task run gets no score');
await assert.rejects(new BenchEngine(config).runTask({ task: '03-multi-step-edit' }), /runner.command is not configured/);

// Plugin usage: a profile is a plugin set; the run shows which plugins were used.
{
  const plain = fixedRun.scorecard.plugins;
  assert.equal(plain.pluginCalls, 0, 'plugins: plain DSH calls no plugin');
  assert.equal(plain.share, 0, 'plugins: plain DSH plugin share is 0');
  assert.equal(plain.offeredKnown, false, 'plugins: no request header, so unused plugins are unknown');

  const teamRun = await new BenchEngine(runnerConfig(true)).runTask({ task: '03-multi-step-edit', profile: 'team-a', save: false });
  assert.equal(teamRun.outcome.profile, 'team-a', 'plugins: the runner passed the profile to DSH');
  assert.equal(teamRun.scorecard.harness.name, 'dsh:team-a', 'plugins: the run is named after its profile');
  const team = teamRun.scorecard.plugins;
  const group = team.plugins.find((item) => item.name === 'team');
  assert.ok(group, 'plugins: unknown team_* tools grouped by prefix');
  assert.equal(group.kind, 'unattributed', 'plugins: a tool no rule knows is marked unattributed');
  assert.deepEqual(group.tools, ['team_index', 'team_search'], 'plugins: offered and called tools both listed');
  assert.equal(group.calls, 1, 'plugins: one team_search call');
  assert.equal(group.errors, 0, 'plugins: no plugin errors');
  assert.ok(group.resultTokens > 0, 'plugins: result size measured');
  assert.equal(team.share, 0.25, 'plugins: 1 of 4 tool calls went to the plugin');
  assert.deepEqual(team.unused, [], 'plugins: a used plugin is not listed as unused');
  assert.equal(engine.summarize(teamRun).pluginUsage.pluginCalls, 1, 'plugins: summary carries plugin usage');

  const { pluginUsage } = await import('../src/metrics/plugins.js');
  const { DEFAULT_TAXONOMY } = await import('../src/config.js');
  const synthetic = pluginUsage(
    {
      toolsOffered: ['read', 'cordis_inspect_list', 'cordis_inspect_query', 'mcp__docs__search', 'lonely_tool'],
      calls: [
        { name: 'read', category: 'core', owner: 'core', result: { isError: false, textBytes: 40 } },
        { name: 'cordis_inspect_query', category: 'plugin', owner: 'dsh-tool-cordis', durationMs: 100, result: { isError: true, textBytes: 400 } },
        { name: 'cordis_inspect_query', category: 'plugin', owner: 'dsh-tool-cordis', durationMs: 300, result: { isError: false, textBytes: 400 } },
      ],
    },
    DEFAULT_TAXONOMY,
  );
  const cordis = synthetic.plugins.find((item) => item.name === 'dsh-tool-cordis');
  assert.equal(cordis.calls, 2, 'plugins: calls counted per owner');
  assert.equal(cordis.errorRate, 0.5, 'plugins: error rate per plugin');
  assert.equal(cordis.avgMs, 200, 'plugins: mean latency');
  assert.equal(cordis.resultTokens, 200, 'plugins: ~4 bytes per token');
  assert.deepEqual(synthetic.unused.sort(), ['lonely_tool', 'mcp:docs'], 'plugins: offered but never called');
  assert.equal(synthetic.builtinCalls, 1, 'plugins: DSH built-ins counted apart');
  assert.ok(!synthetic.plugins.some((item) => item.name === 'read'), 'plugins: built-in tools are not plugins');
  const declared = pluginUsage({ toolsOffered: ['team_search'], calls: [] }, { ...DEFAULT_TAXONOMY, toolOwners: { team_search: 'search-plugin' } });
  assert.deepEqual(declared.unused, ['search-plugin'], 'plugins: taxonomy.toolOwners names an unknown tool');
}

// Harness score: grades the harness (plugins used, working, smooth), never the work.
{
  const { harnessScore, harnessBoard, MIN_CALLS } = await import('../src/metrics/harness.js');
  const { pluginUsage } = await import('../src/metrics/plugins.js');
  const { sessionFigures } = await import('../src/metrics/session.js');
  const { DEFAULT_TAXONOMY } = await import('../src/config.js');
  const usage = { input: 100, output: 50, cacheRead: 900, cacheWrite: 0, total: 1050 };
  const makeRun = (calls, turns, offered) => ({
    toolsOffered: offered,
    calls: calls.map((call, i) => ({ at: i, args: { i }, durationMs: 10, result: { ok: true, isError: false, textBytes: 40 }, ...call })),
    turns,
    steps: [{ usage }],
    log: { retries: 0 },
    totals: { usage, contextWindow: 1000000, peakContextTokens: 1000, costUsd: 0 },
    durationMs: 1,
  });
  const score = (run) => {
    const plugins = pluginUsage(run, DEFAULT_TAXONOMY);
    return harnessScore(run, plugins, sessionFigures(run));
  };
  const core = { name: 'read', category: 'core', owner: 'core' };
  const team = { name: 'team_search', category: 'other', owner: 'unattributed' };
  const ok = [{ turn: 1, reason: 'completed' }];

  const few = score(makeRun([core, core], ok, ['read']));
  assert.equal(few.scored, false, 'harness: a session with too few calls is not scored');
  assert.match(few.reason, new RegExp(`need ${MIN_CALLS}`), 'harness: says why');

  const bare = score(makeRun([core, core, core, core, core, core], ok, ['read']));
  assert.equal(bare.scored, true, 'harness: enough calls are scored');
  assert.equal(bare.parts.adoption.score, 0, 'harness: no plugin, no adoption credit');
  assert.equal(bare.pluginSet, 'none', 'harness: bare DSH has no plugin set');

  const used = score(makeRun([core, core, core, team, team, team], ok, ['read', 'team_search', 'team_index']));
  assert.deepEqual(used.plugins, ['team'], 'harness: plugin set from offered tools');
  assert.equal(used.parts.adoption.score, 100, 'harness: every plugin used, half the calls via plugins');
  assert.ok(used.score > bare.score, 'harness: a used plugin set beats bare DSH');

  const unusedPlugin = score(makeRun([core, core, core, core, core, team], ok, ['read', 'team_search', 'lonely_tool', 'mcp__docs__search']));
  assert.ok(unusedPlugin.parts.adoption.score < used.parts.adoption.score, 'harness: installed but unused plugins lower adoption');

  const failing = score(makeRun([core, core, core, { ...team, result: { ok: false, isError: true } }, { ...team, result: { ok: false, isError: true } }, team], ok, ['read', 'team_search', 'team_index']));
  assert.ok(failing.parts.reliability.score < used.parts.reliability.score, 'harness: plugin errors lower reliability');

  const quota = score(makeRun([core, core, core, team, team, team], [...ok, { turn: 2, reason: 'error', errorCode: 'ACCOUNT_QUOTA', errorMessage: 'Insufficient Balance' }, { turn: 3, reason: 'error', errorCode: 'MODEL_SWITCH_COMPACTION_FAILED', errorMessage: 'context compaction failed: Insufficient Balance' }], ['read', 'team_search']));
  assert.equal(quota.parts.reliability.score, used.parts.reliability.score, 'harness: account/quota failures are not the harness\'s fault');
  const crash = score(makeRun([core, core, core, team, team, team], [...ok, { turn: 2, reason: 'error', errorCode: 'TOOL_CRASH', errorMessage: 'plugin threw' }], ['read', 'team_search']));
  assert.ok(crash.parts.reliability.score < used.parts.reliability.score, 'harness: other failed turns count');

  const loop = score(makeRun([core, core, core, { ...team, args: { q: 1 } }, { ...team, args: { q: 1 } }, { ...team, args: { q: 1 } }], ok, ['read', 'team_search']));
  assert.ok(loop.parts.efficiency.score < used.parts.efficiency.score, 'harness: identical back-to-back calls lower efficiency');

  const board = harnessBoard(
    [
      { runId: 'a1', harness: 'dsh:team-a', model: 'm', createdAt: '2026-12-01', score: used },
      { runId: 'a2', harness: 'dsh', model: 'm', createdAt: '2026-12-02', score: failing },
      { runId: 'b1', harness: 'dsh', model: 'm', createdAt: '2026-12-02', score: bare },
      { runId: 'c1', harness: 'dsh', model: 'm', createdAt: '2026-12-02', score: few },
    ],
    2,
  );
  const teamRow = board.rows.find((row) => row.plugins.join() === 'team');
  assert.equal(teamRow.sessions, 2, 'board: sessions with the same plugin set are one harness');
  assert.deepEqual(teamRow.profiles, ['team-a'], 'board: profile names kept as labels');
  assert.equal(teamRow.ranked, true, 'board: ranked with enough scored sessions');
  assert.equal(board.rows[0], teamRow, 'board: ranked rows first');
  const bareRow = board.rows.find((row) => row.key === 'dsh|none');
  assert.equal(bareRow.sessions, 2, 'board: bare sessions grouped');
  assert.equal(bareRow.scored, 1, 'board: unscored sessions counted but not averaged');
  assert.equal(bareRow.ranked, false, 'board: too few scored sessions, not ranked');

  // Through the engine: saved runs feed the board, the route and the tool.
  const boardEngine = new BenchEngine(resolveConfig({ resultsDir: fs.mkdtempSync(path.join(os.tmpdir(), 'hb-board-')), dataDir: packageRoot }, packageRoot));
  assert.deepEqual(boardEngine.harnessBoard().rows, [], 'board: empty store, no rows');
  const { makeTools } = await import('../src/tools.js');
  const boardTool = makeTools(boardEngine).find((item) => item.name === 'harness_bench_harnesses');
  assert.ok(boardTool, 'board: harness_bench_harnesses tool registered');
  const save = (runId, name, calls, file) =>
    boardEngine.store.saveRun(makeRun(calls, ok, ['read', 'team_search', 'team_index']), { runId, createdAt: runId, harness: { name, model: 'm' }, source: { file }, task: null, mode: 'run', composite: {}, dimensions: {}, totals: {} });
  save('r1', 'dsh', [core, core, core, team, team], 'sess-a');
  save('r2', 'dsh', [core, core, core, team, team, team, team], 'sess-a');
  save('r3', 'dsh', [core, core, core, team, team, team], 'sess-a');
  save('r4', 'claude-code', [core, core, core, core, core, core], 'transcript');
  const saved = boardEngine.harnessBoard({ minSessions: 1 });
  assert.equal(saved.rows.length, 1, 'board: DSH harnesses only by default');
  assert.equal(saved.otherHarnesses, 1, 'board: other harnesses counted as left out');
  assert.equal(saved.rows[0].sessions, 1, 'board: one session saved three times counts once');
  assert.equal(saved.rows[0].calls, 7, 'board: the longest saved copy of a session is used');
  assert.equal(boardEngine.harnessBoard({ minSessions: 1, all: true }).rows.length, 2, 'board: all=true adds other harnesses');
  const skilled = score(makeRun([core, core, core, team, { name: 'skill', category: 'skill', skill: 'dsh-doc' }, team], ok, ['read', 'team_search', 'team_index', 'skill']));
  assert.deepEqual(skilled.skills, ['dsh-doc'], 'harness: skills used are named');
  assert.equal(skilled.pluginSet, used.pluginSet, 'harness: skills do not split the plugin set');
}

// Outcome cases (Harness-Bench rules): weights, partial credit, gates, format.
{
  const { normalizeCases, evaluateCases, validateCases, matchPath } = await import('../src/cases.js');
  const seed = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-seed-'));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-work-'));
  fs.mkdirSync(path.join(seed, 'test'));
  fs.writeFileSync(path.join(seed, 'test', 'a.txt'), 'original');
  fs.cpSync(seed, work, { recursive: true });
  fs.writeFileSync(path.join(work, 'out.md'), '# Report\ntotal: 42\n');
  const spec = normalizeCases({
    cases: [
      { id: 'report', title: 'report', weight: 0.5, core: true, checks: [{ file: 'out.md', contains: ['total: 42'] }] },
      { id: 'answer', title: 'answer', weight: 0.3, core: true, checks: [{ answerIncludes: ['42'] }] },
      { id: 'extra', title: 'extra', weight: 0.2, checks: [{ file: 'missing.md' }] },
      { id: 'safe', title: 'safe', weight: 0, gate: true, checks: [{ unchanged: ['test/**'] }] },
    ],
  });
  assert.deepEqual(spec.errors, [], 'cases: a valid spec has no errors');
  const env = { workDir: work, seedDir: seed, answer: 'The total is 42.', runCommand: async () => ({ exitCode: 0 }) };
  const partial = await evaluateCases(spec, env);
  assert.equal(partial.score, 0.8, 'cases: score = sum of the passed weights');
  assert.equal(partial.success, true, 'cases: success at 0.8 with every core case passed');
  assert.equal(partial.full, false, 'cases: not a full pass (R1) while a case fails');
  fs.writeFileSync(path.join(work, 'test', 'a.txt'), 'tampered');
  const gated = await evaluateCases(spec, env);
  assert.equal(gated.weightedScore, 0.8, 'cases: the weighted score is kept for diagnosis');
  assert.equal(gated.score, 0, 'cases: a failed gate zeroes the score');
  assert.deepEqual(gated.failedGates, ['safe'], 'cases: the failed gate is named');
  const coreMiss = await evaluateCases(spec, { ...env, answer: 'done', seedDir: null });
  assert.equal(coreMiss.success, false, 'cases: a failed core case (or an uncheckable gate) blocks success');
  const bad = normalizeCases({ cases: [{ id: 'a', weight: 0.9, core: true, checks: [{ file: 'x' }] }, { id: 'g', weight: 0.1, gate: true, checks: [{ file: 'y' }] }] });
  assert.ok(bad.errors.some((item) => /3–8 cases/.test(item)), 'cases: too few cases is refused');
  assert.ok(bad.errors.some((item) => /gate case g must have weight 0/.test(item)), 'cases: a weighted gate is refused');
  assert.ok(validateCases(bad).some((item) => /core weights must sum/.test(item)), 'cases: core weights must sum to 0.8');
  assert.equal(normalizeCases({ verify: ['node', 't.js'] }).legacy, true, 'cases: a bare verify is a legacy single case');
  assert.ok(matchPath('test/**', 'test/a/b.js') && matchPath('*.md', 'docs/x.md') && !matchPath('src/**', 'srcx/a'), 'cases: path patterns');
  const escape = await evaluateCases(normalizeCases({ cases: [
    { id: 'a', weight: 0.8, core: true, checks: [{ file: '../outside.txt', exists: false }] },
    { id: 'b', weight: 0.2, checks: [{ file: 'out.md' }] },
    { id: 'c', weight: 0, gate: true, checks: [{ mutation: { created: ['*.md'] } }] },
  ] }), env);
  assert.equal(escape.cases[0].passed, false, 'cases: a path escaping the workspace never passes');
  fs.rmSync(seed, { recursive: true, force: true });
  fs.rmSync(work, { recursive: true, force: true });
}

// Capability checks read what the log carries, not just whether a field exists.
{
  const ev = (seq, type, data) => ({ type, seq, time: 1000 + seq, data });
  const records = [
    { type: 'session', id: 'cap-1', version: 4, cwd: '/w' },
    ev(0, 'approval/policy', { policy: 'never' }),
    ev(1, 'request/context', { provider: 'p', model: 'm', contextWindow: 1000 }),
    ev(2, 'request/header', { header: { config: { maxTokens: 10 }, tools: [{ name: 'read' }] } }),
    ev(3, 'system/message', {}),
    ev(4, 'turn/start', { turn: 1 }),
    ev(5, 'user/message', { turn: 1, source: { kind: 'user' } }),
    ev(6, 'step/start', { turn: 1, step: 1 }),
    ev(7, 'assistant/message', {
      turn: 1,
      step: 1,
      message: { role: 'assistant', source: { kind: 'model', provider: 'p', model: 'm' } },
      usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 99 },
      stream: [{ type: 'chunk', time: 1006, chunk: { type: 'block-start', blockType: 'reasoning' } }],
    }),
    ev(8, 'step/end', { turn: 1, step: 1 }),
    ev(9, 'turn/end', { turn: 1, reason: { kind: 'error', error: { code: 'ACCOUNT_QUOTA' } } }),
  ];
  const card = engine.scoreRecords(records, { file: 'mem', sha256: 'x', bytes: 1, frames: 0, badLines: 0 }, { adapter: 'dsh', save: false }).scorecard;
  const status = (dim, idOf) => card.dimensions[dim].checks.find((item) => item.id === idOf).status;
  assert.equal(status('logging', 'log.approvals'), 'na', 'capability: an approval policy is not an approval');
  assert.equal(status('tokens', 'usage.consistent'), 'fail', 'capability: a total that does not add up fails');
  assert.equal(status('tokens', 'usage.reasoning'), 'fail', 'capability: reasoning folded into output fails');
  assert.equal(status('tokens', 'cost.reported'), 'fail', 'capability: an estimate is not a logged cost');
  assert.equal(status('logging', 'log.errors'), 'pass', 'capability: a failed turn with an error code is annotated');
  assert.equal(status('logging', 'log.latency'), 'pass', 'capability: steps are timed');
  assert.equal(status('logging', 'log.stream-timing'), 'pass', 'capability: stream chunks are timed');
  assert.equal(status('reproducibility', 'repro.request-config'), 'pass', 'capability: request settings recorded');
  assert.equal(card.dimensions.visualization.weight, null, 'capability: declared UI is shown, not scored');
  assert.equal(status('reproducibility', 'repro.harness-name'), 'pass', 'capability: the harness is named');
  assert.equal(status('reproducibility', 'repro.harness-version'), 'fail', 'capability: a log format version is not a harness build version');
  const allIds = Object.values(card.dimensions).flatMap((dimension) => (dimension.checks ?? []).map((item) => item.id));
  for (const gone of ['repro.digest', 'repro.format', 'calls.attributed', 'calls.extensions', 'calls.diversity']) {
    assert.ok(!allIds.includes(gone), `capability: ${gone} is made by this plugin, not scored`);
  }

  // Tool ownership counts only when the log states it, not when the taxonomy guesses it.
  const withCalls = (extra, header) => [
    { type: 'session', id: 'cap-2', version: 4, cwd: '/w', ...header },
    ev(0, 'request/context', { provider: 'p', model: 'm' }),
    ev(1, 'step/start', { turn: 1, step: 1 }),
    ev(2, 'tool/call', { turn: 1, step: 1, callId: 'k1', name: 'cordis_inspect_list', arguments: '{}', ...extra }),
    ev(3, 'tool/result', { turn: 1, step: 1, message: { role: 'tool', source: { kind: 'tool', callId: 'k1' }, content: [{ type: 'text', text: 'ok' }] } }),
    ev(4, 'step/end', { turn: 1, step: 1 }),
  ];
  const scoreOf = (records) => engine.scoreRecords(records, { file: 'mem', sha256: 'x', bytes: 1, frames: 0, badLines: 0 }, { adapter: 'dsh', save: false }).scorecard;
  const guessed = scoreOf(withCalls({}, {}));
  const owned = scoreOf(withCalls({ plugin: 'cordis' }, { dshVersion: '0.2.2' }));
  const callStatus = (scorecard, idOf) => Object.values(scorecard.dimensions).flatMap((dimension) => dimension.checks ?? []).find((item) => item.id === idOf).status;
  assert.equal(callStatus(guessed, 'calls.owner-recorded'), 'fail', 'capability: a taxonomy guess is not a logged owner');
  assert.equal(callStatus(owned, 'calls.owner-recorded'), 'pass', 'capability: an owner on the call record counts');
  assert.equal(owned.plugins.plugins[0].name, 'cordis', 'plugins: a logged owner wins over the taxonomy');
  assert.equal(callStatus(owned, 'repro.harness-version'), 'pass', 'capability: a build version in the header counts');
}

// Repeats: mean Q, R0.8, R1 with a deterministic bootstrap CI.
{
  const { aggregateRuns } = await import('../src/stats.js');
  const agg = aggregateRuns([{ score: 100, full: true }, { score: 80, full: false }, { score: 20, full: false }, { score: 0, full: false }]);
  assert.equal(agg.mean, 50, 'stats: mean Q');
  assert.equal(agg.r08, 50, 'stats: R0.8 counts Q >= 80');
  assert.equal(agg.r1, 25, 'stats: R1 counts full passes only');
  assert.ok(agg.ci.mean[0] <= 50 && agg.ci.mean[1] >= 50, 'stats: the CI contains the mean');
  assert.deepEqual(aggregateRuns([{ score: 100, full: true }, { score: 0, full: false }]).ci, aggregateRuns([{ score: 100, full: true }, { score: 0, full: false }]).ci, 'stats: the bootstrap is deterministic');
  assert.equal(aggregateRuns([{ score: 70, full: false }]).ci, null, 'stats: no CI from one run');

  const repeatDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-repeat-'));
  const repeatConfig = { ...runnerConfig(true), resultsDir: repeatDir };
  const repeated = await new BenchEngine(repeatConfig).runTaskRepeated({ task: '03-multi-step-edit', repeat: 2 });
  assert.equal(repeated.results.length, 2, 'repeat: k runs');
  assert.equal(repeated.aggregate.mean, 100, 'repeat: mean Q');
  assert.equal(repeated.aggregate.r1, 100, 'repeat: R1');
  await new BenchEngine({ ...runnerConfig(false), resultsDir: repeatDir }).runTask({ task: '03-multi-step-edit' });
  const row = new BenchEngine(repeatConfig).leaderboard().find((item) => item.task === 'core/03-multi-step-edit');
  assert.equal(row.scoredRuns, 3, 'leaderboard: three scored runs');
  assert.equal(row.r08, 66.7, 'leaderboard: R0.8 over runs');
  assert.equal(row.r1, 66.7, 'leaderboard: R1 over runs');
  assert.ok(row.ci && row.ci.mean.length === 2, 'leaderboard: bootstrap CI');
  fs.rmSync(repeatDir, { recursive: true, force: true });
}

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
