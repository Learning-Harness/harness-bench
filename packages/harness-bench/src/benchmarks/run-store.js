/**
 * Persistence for one-click benchmark runs.
 *
 * Layout under `resultsDir/benchmark-runs`:
 *   <runId>/manifest.json   immutable run identity, pins, status and per-benchmark outcome
 *   <runId>/preflight.json  the checks that were observed at start
 *   <runId>/logs/<id>.log   redacted runner output
 *   latest.json             pointer to the newest run
 *   index.json              newest-first summaries
 *
 * A benchmark's normalized native metrics still go through
 * `Store.saveBenchmarkResult`, so the panel keeps one shared criteria table.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readJson, writeJson } from '../util.js';

export class BenchmarkRunStore {
  constructor(resultsDir) {
    this.root = path.join(resultsDir, 'benchmark-runs');
  }

  dir(runId) {
    return path.join(this.root, runId);
  }

  ensure(runId) {
    const dir = this.dir(runId);
    fs.mkdirSync(path.join(dir, 'logs'), { recursive: true });
    return dir;
  }

  save(run) {
    const dir = this.ensure(run.runId);
    writeJson(path.join(dir, 'manifest.json'), run);
    writeJson(path.join(this.root, 'latest.json'), { runId: run.runId });
    const index = this.index().filter((item) => item.runId !== run.runId);
    index.unshift(summarizeRun(run));
    writeJson(path.join(this.root, 'index.json'), index.slice(0, 50));
    return { dir, manifest: path.join(dir, 'manifest.json') };
  }

  savePreflight(runId, preflight) {
    const dir = this.ensure(runId);
    writeJson(path.join(dir, 'preflight.json'), preflight);
    return path.join(dir, 'preflight.json');
  }

  appendLog(runId, benchmarkId, line) {
    const dir = this.ensure(runId);
    const file = path.join(dir, 'logs', `${sanitize(benchmarkId)}.log`);
    fs.appendFileSync(file, `${line}\n`, 'utf8');
    return file;
  }

  load(runId) {
    if (!runId) return null;
    return readJson(path.join(this.dir(runId), 'manifest.json'), null);
  }

  latest() {
    const pointer = readJson(path.join(this.root, 'latest.json'), null);
    if (!pointer?.runId) return null;
    return this.load(pointer.runId);
  }

  index() {
    const value = readJson(path.join(this.root, 'index.json'), []);
    return Array.isArray(value) ? value : [];
  }
}

export function summarizeRun(run) {
  const counts = { scored: 0, blocked: 0, failed: 0, skipped: 0, cancelled: 0, pending: 0 };
  for (const item of run.benchmarks ?? []) {
    if (counts[item.status] !== undefined) counts[item.status] += 1;
    else counts.pending += 1;
  }
  return {
    runId: run.runId,
    state: run.state,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    scope: run.scope,
    model: run.model,
    counts,
    benchmarks: (run.benchmarks ?? []).map((item) => ({ id: item.id, name: item.name, status: item.status, reason: item.reason ?? null })),
  };
}

function sanitize(value) {
  return String(value).replace(/[^a-z0-9._-]+/gi, '-').slice(0, 80) || 'run';
}
