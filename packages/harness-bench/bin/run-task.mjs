#!/usr/bin/env node
/**
 * Run one benchmark task outside DSH:
 *   node bin/run-task.mjs <task> [--suite core] [--profile p] [--repeat k] [--keep] [--no-save] [--config config.json]
 *   node bin/run-task.mjs <task> --compare headless,team-a [--repeat k] [--json] ...
 *
 * A DSH harness is a profile (its plugin set). --profile runs one profile;
 * --compare runs the same task on each listed profile, one after another,
 * and prints them side by side (Q, turns, tokens, cost, plugins used).
 *
 * The config file holds the same keys as the plugin row's `config`
 * (at least `runner.command`). Exits 0 only when every run succeeded.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveConfig } from '../src/config.js';
import { BenchEngine } from '../src/engine.js';

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const flag = (name) => {
  const index = argv.indexOf(name);
  if (index < 0) return undefined;
  const [, value] = argv.splice(index, 2);
  return value;
};
const has = (name) => {
  const index = argv.indexOf(name);
  if (index < 0) return false;
  argv.splice(index, 1);
  return true;
};
const usage = 'usage: node bin/run-task.mjs <task> [--suite core] [--profile p | --compare p1,p2] [--repeat k] [--json] [--keep] [--no-save] [--config config.json]';
const configFile = flag('--config');
const suite = flag('--suite');
const profile = flag('--profile');
const compare = flag('--compare');
const keep = has('--keep');
const json = has('--json');
const repeat = Number(flag('--repeat') ?? 1);
const save = !has('--no-save');
const task = argv[0];
if (!task) {
  console.error(usage);
  process.exit(2);
}
const raw = configFile ? JSON.parse(fs.readFileSync(configFile, 'utf8')) : {};
const engine = new BenchEngine(resolveConfig(raw, here));

const runProfile = async (name) => {
  const { results, aggregate } = await engine.runTaskRepeated({ task, suite, keep, save, repeat, profile: name });
  const runs = results.map((result) => ({ ...engine.summarize(result), outcome: { ...result.outcome, answer: undefined }, logFile: result.logFile }));
  return { profile: name ?? null, aggregate, runs, ok: results.every((result) => result.scorecard.composite.success === true) };
};

try {
  if (compare) {
    const profiles = compare.split(',').map((item) => item.trim()).filter(Boolean);
    if (profiles.length < 2) throw new Error('--compare needs at least two profiles, e.g. --compare headless,team-a');
    const rows = [];
    for (const name of profiles) {
      console.error(`harness-bench: running ${task} on profile ${name}${repeat > 1 ? ` ×${repeat}` : ''}…`);
      rows.push(await runProfile(name));
    }
    console.log(json ? JSON.stringify(rows, null, 2) : compareTable(task, rows));
    process.exit(rows.every((row) => row.ok) ? 0 : 1);
  }
  const row = await runProfile(profile);
  console.log(JSON.stringify(row.runs.length === 1 ? row.runs[0] : { aggregate: row.aggregate, runs: row.runs }, null, 2));
  process.exit(row.ok ? 0 : 1);
} catch (error) {
  console.error(`harness-bench: ${error.message}`);
  process.exit(1);
}

/** Side-by-side table; numbers are means over the repeats. */
function compareTable(taskId, rows) {
  const mean = (values) => {
    const list = values.filter((value) => Number.isFinite(value));
    return list.length > 0 ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
  };
  const num = (value, digits = 0) => (value === null ? '—' : value.toLocaleString('en-US', { maximumFractionDigits: digits }));
  const lines = [
    `Task ${taskId}${repeat > 1 ? ` · ${repeat} runs per profile (means)` : ''}`,
    '',
    '| Profile | Q | Success | Turns | Tool calls | Tool errors | Plugin share | Fresh tokens | Cost | Plugins used |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const row of rows) {
    const runs = row.runs;
    const figures = runs.map((run) => run.figures ?? {});
    const usage = runs.map((run) => run.pluginUsage).filter(Boolean);
    const used = new Map();
    for (const item of usage.flatMap((entry) => entry.plugins)) if (item.calls > 0) used.set(item.name, (used.get(item.name) ?? 0) + item.calls);
    const share = mean(usage.map((entry) => entry.share));
    const cost = mean(figures.map((item) => item.costUsd));
    lines.push(
      `| ${row.profile} | ${num(mean(runs.map((run) => run.composite)), 1)} | ${runs.filter((run) => run.success).length}/${runs.length} | ${num(mean(figures.map((item) => item.turnsCompleted + item.turnsFailed)), 1)} | ${num(mean(figures.map((item) => item.toolCalls)), 1)} | ${num(mean(figures.map((item) => item.toolErrors)), 1)} | ${share === null ? '—' : `${Math.round(share * 1000) / 10}%`} | ${num(mean(figures.map((item) => item.freshTokens)))} | ${cost === null ? '—' : `$${cost.toFixed(4)}`} | ${[...used].map(([name, calls]) => `${name} ×${calls}`).join(', ') || '—'} |`,
    );
  }
  const unused = rows.map((row) => [row.profile, [...new Set(row.runs.flatMap((run) => run.pluginUsage?.unused ?? []))]]).filter(([, list]) => list.length > 0);
  if (unused.length > 0) lines.push('', ...unused.map(([name, list]) => `Installed but never used on ${name}: ${list.join(', ')}`));
  return lines.join('\n');
}
