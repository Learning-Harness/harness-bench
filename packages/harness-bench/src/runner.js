/**
 * Task runner: executes one benchmark task end to end, the way
 * WorkBuddy-Bench runs a harness on a task directory.
 *
 *   1. copy the task's `workspace/` into a fresh temporary directory;
 *   2. run DSH headless there (`--profile headless --json -`, prompt on stdin);
 *   3. run the task's `verify` command in that directory (outcome: did the
 *      agent actually do the task?);
 *   4. score the session log the run produced with the normal pipeline, with
 *      the verify outcome and the attested prompt attached.
 *
 * The harness command comes from config (`runner.command` / `runner.args`),
 * never from model input. The prompt reaches the harness on stdin, so no task
 * text is ever interpreted by a shell. The verify command is an argv array
 * from the task directory and runs without a shell.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadTask } from './dataset.js';
import { findSessionById } from './session-file.js';
import { evaluateCases } from './cases.js';

const TAIL = 4000;

/**
 * @param {import('./engine.js').BenchEngine} engine
 * @param {{suite?:string, task:string, harness?:string, keep?:boolean, save?:boolean}} input
 */
export async function runTask(engine, input) {
  const config = engine.config.runner;
  const suiteId = input.suite ?? 'core';
  const task = loadTask(engine.config.dataDir, suiteId, input.task);
  const comparison = comparisonTag(input);
  if (!task.prompt) throw new Error(`task "${task.id}" has no prompt`);
  if (!Array.isArray(config.command) || config.command.length === 0) {
    throw new Error('runner.command is not configured: set it to the dsh launcher argv, e.g. ["dsh"] or ["node","--import","tsx/esm","<repo>/apps/cli/src/bin.ts"]');
  }

  const workDir = fs.mkdtempSync(path.join(config.workRoot || os.tmpdir(), `hb-${slugPart(task.id)}-`));
  if (task.workspace && fs.existsSync(task.workspace)) fs.cpSync(task.workspace, workDir, { recursive: true });

  const [command, ...prefix] = config.command;
  // A team's harness is a DSH profile (its plugin set); input.profile overrides the configured one.
  const profile = typeof input.profile === 'string' && input.profile.trim() ? input.profile.trim() : config.profile;
  const args = [...prefix, '--profile', profile, '--json'];
  if (config.permissionMode) args.push('--permission-mode', config.permissionMode);
  if (config.approvalPolicy) args.push('--approval-policy', config.approvalPolicy);
  args.push('-');

  const started = Date.now();
  const harness = await run(command, args, { cwd: workDir, stdin: task.prompt, timeoutMs: config.timeoutMs, env: config.env });
  const stream = parseStream(harness.stdout);
  const sessionId = stream.sessionId;

  // Score the final artifacts only (Harness-Bench): every case's checks run
  // against the finished workspace, compared with the untouched seed.
  const cases = task.cases
    ? await evaluateCases(task.cases, { workDir, seedDir: task.workspace && fs.existsSync(task.workspace) ? task.workspace : null, answer: stream.answer ?? null, runCommand: run })
    : null;
  let verify = null;
  if (cases?.legacy) {
    const only = cases.cases[0];
    const command = only.checks[0];
    verify = { command: task.verify.command.join(' '), exitCode: Number(/exit (-?d+)/.exec(command.detail)?.[1] ?? NaN), timedOut: /timed out/.test(command.detail), passed: only.passed, output: command.output ?? '' };
  }

  const outcome = {
    runner: 'dsh-headless',
    profile,
    workDir,
    sessionId,
    exitCode: harness.exitCode,
    timedOut: harness.timedOut,
    completed: harness.exitCode === 0 && stream.finalReason === 'completed',
    finalReason: stream.finalReason,
    error: stream.error ?? (harness.exitCode !== 0 ? tail(harness.stderr) : null),
    durationMs: Date.now() - started,
    answer: stream.answer,
    verify,
    cases,
  };

  const logFile = sessionId ? findSessionById(sessionId, engine.config.sessionsDir) : null;
  if (!logFile) {
    cleanup(workDir, input.keep);
    const reason = sessionId ? `no session log found for ${sessionId}` : `the harness reported no session (exit ${harness.exitCode})`;
    throw new Error(`${reason}; stderr: ${tail(harness.stderr, 600) || '(empty)'}`);
  }

  const result = engine.scan({
    source: logFile,
    adapter: 'dsh',
    suite: suiteId,
    task: task.id,
    // Name the harness after its profile so the leaderboard keeps profiles apart.
    harness: input.harness ?? (profile !== config.profile || input.profile ? `dsh:${profile}` : undefined),
    save: input.save,
    outcome,
    comparison,
    promptHash: task.promptHash,
    notes: [`Run by harness-bench runner in ${workDir} (exit ${harness.exitCode}${harness.timedOut ? ', timed out' : ''})`],
  });
  cleanup(workDir, input.keep);
  return { ...result, outcome, logFile };
}

function comparisonTag(input) {
  const id = typeof input.comparisonId === 'string' ? input.comparisonId.trim() : '';
  const condition = typeof input.condition === 'string' ? input.condition.trim() : '';
  if (!id && !condition) return null;
  if (!id || !['control', 'harness'].includes(condition)) {
    throw new Error('comparison runs need comparisonId and condition "control" or "harness"');
  }
  if (id.length > 80) throw new Error('comparisonId must be 80 characters or fewer');
  return { id, condition };
}

/** Read the `--json` NDJSON stream: session id, final reason, answer, error. */
export function parseStream(stdout) {
  const out = { sessionId: null, finalReason: null, answer: null, error: null };
  for (const line of String(stdout).split(/\r?\n/)) {
    if (!line.trim()) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.type === 'session') out.sessionId = event.sessionId ?? out.sessionId;
    else if (event.type === 'final') {
      out.sessionId = event.sessionId ?? out.sessionId;
      out.finalReason = event.reason?.kind ?? null;
      out.answer = typeof event.text === 'string' ? tail(event.text) : typeof event.answer === 'string' ? tail(event.answer) : null;
    } else if (event.type === 'error') out.error = String(event.message ?? event.code ?? 'error');
  }
  return out;
}

function run(command, args, { cwd, stdin, timeoutMs, env }) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let child;
    try {
      child = spawn(command, args, { cwd, env: { ...process.env, ...(env ?? {}) }, windowsHide: true });
    } catch (error) {
      resolve({ exitCode: -1, stdout: '', stderr: String(error?.message ?? error), timedOut: false });
      return;
    }
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, Math.max(1000, Number(timeoutMs) || 600000));
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      stderr += String(error?.message ?? error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ exitCode: code ?? -1, stdout, stderr, timedOut });
    });
    child.stdin.on('error', () => {});
    child.stdin.end(stdin ?? '');
  });
}

function cleanup(dir, keep) {
  if (keep) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* left for the OS temp cleaner */
  }
}

function tail(text, max = TAIL) {
  const value = String(text ?? '');
  return value.length > max ? `…${value.slice(-max)}` : value;
}

function slugPart(value) {
  return String(value).replace(/[^a-z0-9-]+/gi, '-').slice(0, 40);
}
