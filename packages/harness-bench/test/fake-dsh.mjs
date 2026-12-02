#!/usr/bin/env node
/**
 * Stand-in for `dsh --profile headless --json -` used by the runner test.
 * Reads the task on stdin, optionally "fixes" the workspace (FAKE_DSH_FIX=1),
 * writes a DSH v4 session log under FAKE_DSH_SESSIONS, and emits the
 * headless NDJSON stream (session … final).
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
if (!args.includes('--json') || args[args.indexOf('--profile') + 1] !== 'headless' || args[args.length - 1] !== '-') {
  process.stderr.write(`dsh: usage: unexpected argv ${JSON.stringify(args)}\n`);
  process.exit(1);
}
let prompt = '';
for await (const chunk of process.stdin) prompt += chunk;

const sessionId = `session-fake-${process.pid}`;
const fix = process.env.FAKE_DSH_FIX === '1';
if (fix) fs.writeFileSync(path.join(process.cwd(), 'src', 'sum.js'), fs.readFileSync(path.join(process.cwd(), 'src', 'sum.js'), 'utf8').replace('a - b', 'a + b'));

let seq = 0;
let time = Date.now();
const ev = (type, data) => ({ type, seq: seq++, time: (time += 200), data });
const records = [
  { type: 'session', version: 4, id: sessionId, createdAt: time, cwd: process.cwd(), isSeeded: false, delegationDepth: 0, agentPreset: 'standard' },
  ev('turn/start', { turn: 1 }),
  ev('step/start', { turn: 1, step: 1 }),
  ev('user/message', { turn: 1, step: 1, role: 'user', id: 'u1', content: [{ type: 'text', text: prompt }], source: { kind: 'user' } }),
  ev('request/context', { provider: 'fake', model: 'fake-model', contextWindow: 131072 }),
  ev('assistant/message', {
    turn: 1,
    step: 1,
    message: { role: 'assistant', content: [{ type: 'text', text: 'Running the tests.' }], source: { kind: 'model', provider: 'fake', model: 'fake-model' } },
    usage: { inputTokens: 3000, outputTokens: 120, cacheReadTokens: 1500, cacheWriteTokens: 0, totalTokens: 4620 },
    stream: [],
  }),
  ev('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'shell', arguments: '{"command":"node test/sum.test.js"}' }),
  ev('tool/result', { turn: 1, step: 1, message: { role: 'tool', source: { kind: 'tool', callId: 'c1' }, content: [{ type: 'text', text: 'AssertionError' }], isError: true } }),
  ev('tool/call', { turn: 1, step: 1, callId: 'c2', name: 'edit', arguments: '{"path":"src/sum.js"}' }),
  ev('tool/result', { turn: 1, step: 1, message: { role: 'tool', source: { kind: 'tool', callId: 'c2' }, content: [{ type: 'text', text: 'ok' }], isError: false } }),
  ev('tool/call', { turn: 1, step: 1, callId: 'c3', name: 'shell', arguments: '{"command":"node test/sum.test.js","again":true}' }),
  ev('tool/result', { turn: 1, step: 1, message: { role: 'tool', source: { kind: 'tool', callId: 'c3' }, content: [{ type: 'text', text: 'all assertions passed' }], isError: false } }),
  ev('step/end', { turn: 1, step: 1 }),
  ev('turn/end', { turn: 1, reason: { kind: 'completed' } }),
];
const dir = path.join(process.env.FAKE_DSH_SESSIONS, '--fake-cwd--', sessionId);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'session.v4.jsonl'), records.map((r) => JSON.stringify(r)).join('\n') + '\n');

const out = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
out({ type: 'session', sessionId });
out({ type: 'tool_call', name: 'shell' });
out({ type: 'final', sessionId, reason: { kind: 'completed' }, text: fix ? 'Fixed sum: tests ran 2 times.' : 'Could not fix it.' });
