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
import path from 'node:path';
import { readJson, writeJson } from './util.js';

export class Store {
  constructor(resultsDir) {
    this.resultsDir = resultsDir;
    this.runsDir = path.join(resultsDir, 'runs');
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
        dimensions: {},
        dimensionCounts: {},
        lastAt: entry.at,
        best: null,
      };
      group.runs += 1;
      group.compositeSum += entry.composite ?? 0;
      for (const [id, score] of Object.entries(entry.dimensions ?? {})) {
        if (!Number.isFinite(score)) continue;
        group.dimensions[id] = (group.dimensions[id] ?? 0) + score;
        group.dimensionCounts[id] = (group.dimensionCounts[id] ?? 0) + 1;
      }
      if (!group.best || (entry.composite ?? 0) > group.best.composite) {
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
          composite: Math.round((group.compositeSum / group.runs) * 10) / 10,
          dimensions,
          best: group.best,
          lastAt: group.lastAt,
        };
      })
      .sort((a, b) => a.mode.localeCompare(b.mode) || String(a.task ?? '~').localeCompare(String(b.task ?? '~')) || b.composite - a.composite);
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
    task: scorecard.task ? `${scorecard.task.suite}/${scorecard.task.id}` : null,
    composite: scorecard.composite?.score ?? 0,
    grade: scorecard.composite?.grade ?? 'F',
    dimensions,
  };
}
