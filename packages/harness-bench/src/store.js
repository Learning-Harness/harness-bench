/**
 * Result store: one directory per run plus a small index and a latest pointer.
 *
 * Layout under `resultsDir`:
 *   runs/index.json                 newest-first run summaries
 *   runs/latest.json                the most recent scorecard
 *   runs/<runId>/run.json           normalized ProbeRun
 *   runs/<runId>/scorecard.json     scorecard
 *   runs/<runId>/report.md          rendered report
 */
import fs from 'node:fs';
import { aggregateRuns } from './stats.js';
import path from 'node:path';
import { readJson, writeJson } from './util.js';

export class Store {
  constructor(resultsDir) {
    this.resultsDir = resultsDir;
    this.runsDir = path.join(resultsDir, 'runs');
    this.benchmarkResultsDir = path.join(resultsDir, 'benchmark-results');
  }

  saveBenchmarkResult(scorecard) {
    const dir = path.join(this.benchmarkResultsDir, scorecard.runId);
    writeJson(path.join(dir, 'scorecard.json'), scorecard);
    writeJson(path.join(this.benchmarkResultsDir, 'latest.json'), scorecard);
    const index = readJson(path.join(this.benchmarkResultsDir, 'index.json'), []);
    const rows = Array.isArray(index) ? index.filter((item) => item.runId !== scorecard.runId) : [];
    rows.unshift({
      runId: scorecard.runId,
      benchmarkId: scorecard.benchmarkId,
      benchmark: scorecard.benchmark,
      version: scorecard.version,
      split: scorecard.split,
      track: scorecard.track,
      complete: scorecard.coverage.complete,
      expectedTasks: scorecard.coverage.expectedTasks,
      scoredTasks: scorecard.coverage.scoredTasks,
      unscoredTasks: scorecard.coverage.unscoredTasks,
      importedAt: scorecard.importedAt,
    });
    writeJson(path.join(this.benchmarkResultsDir, 'index.json'), rows.slice(0, 100));
    return { dir, scorecardPath: path.join(dir, 'scorecard.json') };
  }

  latestBenchmarkResult() {
    return readJson(path.join(this.benchmarkResultsDir, 'latest.json'), null);
  }

  latestBenchmarkResults() {
    const seen = new Set();
    const results = [];
    for (const entry of this.benchmarkResults()) {
      // WorkBuddy tracks use separate task populations and must remain visible.
      const key = `${entry.benchmarkId}:${entry.track ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const scorecard = readJson(path.join(this.benchmarkResultsDir, entry.runId, 'scorecard.json'), null);
      if (scorecard) results.push(scorecard);
    }
    return results;
  }

  benchmarkResults() {
    const value = readJson(path.join(this.benchmarkResultsDir, 'index.json'), []);
    return Array.isArray(value) ? value : [];
  }

  runDir(runId) {
    return path.join(this.runsDir, runId);
  }

  saveRun(run, scorecard) {
    const dir = this.runDir(scorecard.runId);
    writeJson(path.join(dir, 'run.json'), run);
    writeJson(path.join(dir, 'scorecard.json'), scorecard);
    writeJson(path.join(this.runsDir, 'latest.json'), scorecard);
    const entry = summarize(scorecard);
    const index = this.index().filter((item) => item.runId !== entry.runId);
    index.unshift(entry);
    writeJson(path.join(this.runsDir, 'index.json'), index.slice(0, 200));
    return { dir, entry };
  }

  saveReport(runId, markdown) {
    const dir = this.runDir(runId);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'report.md');
    fs.writeFileSync(file, markdown, 'utf8');
    return file;
  }

  index() {
    const value = readJson(path.join(this.runsDir, 'index.json'), []);
    return Array.isArray(value) ? value : [];
  }

  latest() {
    return readJson(path.join(this.runsDir, 'latest.json'), null);
  }

  load(runId) {
    const dir = this.runDir(runId);
    const scorecard = readJson(path.join(dir, 'scorecard.json'), null);
    const run = readJson(path.join(dir, 'run.json'), null);
    if (!scorecard) throw new Error(`run "${runId}" not found under ${this.runsDir}`);
    return { run, scorecard, dir };
  }

  /** Aggregate stored runs into a task-matched per-harness leaderboard. */
  leaderboard() {
    const index = this.index();
    const groups = new Map();
    for (const entry of index) {
      // Comparability rule: only runs of the same mode and task (or the same
      // "adhoc" bucket) may be averaged together. Mirrors WorkBuddy-Bench's
      // refusal to average across instruments/subsets.
      const mode = entry.mode ?? 'run';
      const task = entry.task ?? 'adhoc';
      const key = `${mode}::${task}::${entry.harness}@${entry.version ?? '?'}`;
      const group = groups.get(key) ?? {
        mode,
        task: entry.task ?? null,
        harness: entry.harness,
        version: entry.version,
        model: entry.model,
        runs: 0,
        compositeSum: 0,
        scored: 0,
        samples: [],
        atLeast80: 0,
        full: 0,
        capabilitySum: 0,
        capabilityRuns: 0,
        dimensions: {},
        dimensionCounts: {},
        lastAt: entry.at,
        best: null,
      };
      group.runs += 1;
      if (Number.isFinite(entry.composite)) {
        group.scored += 1;
        group.compositeSum += entry.composite;
        group.samples.push({ score: entry.composite, full: entry.full === true });
        if (entry.composite >= 80) group.atLeast80 += 1;
        if (entry.full === true) group.full += 1;
      }
      if (Number.isFinite(entry.capability)) {
        group.capabilitySum += entry.capability;
        group.capabilityRuns += 1;
      }
      for (const [id, score] of Object.entries(entry.dimensions ?? {})) {
        if (!Number.isFinite(score)) continue;
        group.dimensions[id] = (group.dimensions[id] ?? 0) + score;
        group.dimensionCounts[id] = (group.dimensionCounts[id] ?? 0) + 1;
      }
      if (Number.isFinite(entry.composite) && (!group.best || entry.composite > group.best.composite)) {
        group.best = { runId: entry.runId, composite: entry.composite, grade: entry.grade };
      }
      if (entry.at > group.lastAt) group.lastAt = entry.at;
      groups.set(key, group);
    }
    return [...groups.values()]
      .map((group) => {
        const dimensions = {};
        for (const [id, sum] of Object.entries(group.dimensions)) {
          dimensions[id] = Math.round((sum / (group.dimensionCounts[id] || 1)) * 10) / 10;
        }
        return {
          mode: group.mode,
          task: group.task,
          harness: group.harness,
          version: group.version,
          model: group.model,
          runs: group.runs,
          // Harness-Bench aggregates: mean Q, R0.8 (share of runs >= 0.8), R1 (share fully passed).
          composite: group.scored > 0 ? Math.round((group.compositeSum / group.scored) * 10) / 10 : null,
          scoredRuns: group.scored,
          ci: aggregateRuns(group.samples).ci,
          r08: group.scored > 0 ? Math.round((group.atLeast80 / group.scored) * 1000) / 10 : null,
          r1: group.scored > 0 ? Math.round((group.full / group.scored) * 1000) / 10 : null,
          capability: group.capabilityRuns > 0 ? Math.round((group.capabilitySum / group.capabilityRuns) * 10) / 10 : null,
          dimensions,
          best: group.best,
          lastAt: group.lastAt,
        };
      })
      .sort((a, b) => a.mode.localeCompare(b.mode) || String(a.task ?? '~').localeCompare(String(b.task ?? '~')) || (b.composite ?? -1) - (a.composite ?? -1));
  }
}

export function summarize(scorecard) {
  const dimensions = {};
  for (const [id, dimension] of Object.entries(scorecard.dimensions ?? {})) {
    dimensions[id] = dimension.score;
  }
  return {
    runId: scorecard.runId,
    at: scorecard.createdAt,
    mode: scorecard.mode ?? 'run',
    harness: scorecard.harness?.name ?? 'unknown',
    version: scorecard.harness?.version ?? null,
    model: scorecard.harness?.model ?? null,
    costUsd: Number.isFinite(scorecard.totals?.costUsd) ? scorecard.totals.costUsd : null,
    task: scorecard.task ? `${scorecard.task.suite}/${scorecard.task.id}` : null,
    composite: Number.isFinite(scorecard.composite?.score) ? scorecard.composite.score : null,
    grade: scorecard.composite?.grade ?? null,
    capability: Number.isFinite(scorecard.capability?.score) ? scorecard.capability.score : null,
    full: scorecard.composite?.full === true,
    dimensions,
  };
}
