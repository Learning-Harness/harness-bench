/**
 * Bounded child-process execution for benchmark runs.
 *
 * argv only (no shell), streamed lines are redacted before they reach a log or
 * a run record, output retention is capped, and cancellation kills the process
 * tree so a cancelled Harbor job does not leave containers behind.
 */
import { spawn } from 'node:child_process';
import { redact } from './redact.js';

const MAX_TAIL = 512 * 1024;

function killTree(child) {
  if (!child || child.killed) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
      setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          /* already gone */
        }
      }, 5000).unref?.();
    }
  } catch {
    try {
      child.kill();
    } catch {
      /* already gone */
    }
  }
}

/**
 * @param {object} options
 * @param {string} options.command
 * @param {string[]} options.args
 * @param {string} [options.cwd]
 * @param {object} [options.env]
 * @param {number} [options.timeoutMs]
 * @param {AbortSignal} [options.signal]
 * @param {(line:string)=>void} [options.onLine]
 * @param {string[]} [options.secrets]
 */
export function runProcess(options) {
  const { command, args = [], cwd, env, timeoutMs = 60 * 60 * 1000, signal, onLine, secrets = [] } = options;
  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let aborted = false;
    let child;
    const emit = (line) => {
      if (!line || !onLine) return;
      try {
        onLine(redact(line, secrets));
      } catch {
        /* a log sink must never abort a run */
      }
    };
    try {
      child = spawn(command, args, {
        cwd,
        env: { ...process.env, ...(env ?? {}) },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      resolve({ ok: false, code: -1, timedOut: false, aborted: false, stdout: '', stderr: String(error?.message ?? error), durationMs: 0 });
      return;
    }

    const timer = setTimeout(() => {
      timedOut = true;
      emit(`[harness-bench] command timed out after ${Math.round(timeoutMs / 1000)}s`);
      killTree(child);
    }, Math.max(1000, Number(timeoutMs) || 60000));

    const onAbort = () => {
      aborted = true;
      emit('[harness-bench] cancellation requested');
      killTree(child);
    };
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }

    const collect = (chunk, stream) => {
      const text = redact(chunk.toString('utf8'), secrets);
      if (stream === 'stdout') stdout = (stdout + text).slice(-MAX_TAIL);
      else stderr = (stderr + text).slice(-MAX_TAIL);
      for (const line of text.split(/\r?\n/)) if (line.trim()) emit(line);
    };
    child.stdout?.on('data', (chunk) => collect(chunk, 'stdout'));
    child.stderr?.on('data', (chunk) => collect(chunk, 'stderr'));
    child.on('error', (error) => {
      stderr = `${stderr}\n${String(error?.message ?? error)}`.slice(-MAX_TAIL);
    });
    child.on('close', (code, sig) => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve({
        ok: code === 0 && !timedOut && !aborted,
        code: code ?? -1,
        signal: sig ?? null,
        timedOut,
        aborted,
        stdout,
        stderr,
        durationMs: Date.now() - started,
      });
    });
  });
}

/** Split a Windows/POSIX search-path value into entries. */
export function pathEntries(value) {
  return String(value ?? '')
    .split(process.platform === 'win32' ? ';' : ':')
    .map((item) => item.trim())
    .filter(Boolean);
}
