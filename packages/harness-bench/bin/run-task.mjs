#!/usr/bin/env node
/**
 * Run one benchmark task outside DSH:
 *   node bin/run-task.mjs <task> [--suite core] [--repeat k] [--keep] [--no-save] [--config config.json]
 * The config file holds the same keys as the plugin row's `config`
 * (at least `runner.command`). Prints the run summary and exits 0 only
 * when the harness completed and the task verified.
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
const configFile = flag('--config');
const suite = flag('--suite');
const keep = has('--keep');
const repeat = Number(flag('--repeat') ?? 1);
const save = !has('--no-save');
const task = argv[0];
if (!task) {
  console.error('usage: node bin/run-task.mjs <task> [--suite core] [--repeat k] [--keep] [--no-save] [--config config.json]');
  process.exit(2);
}
const raw = configFile ? JSON.parse(fs.readFileSync(configFile, 'utf8')) : {};
const engine = new BenchEngine(resolveConfig(raw, here));
try {
  const { results, aggregate } = await engine.runTaskRepeated({ task, suite, keep, save, repeat });
  const runs = results.map((result) => ({ ...engine.summarize(result), outcome: { ...result.outcome, answer: undefined }, logFile: result.logFile }));
  console.log(JSON.stringify(runs.length === 1 ? runs[0] : { aggregate, runs }, null, 2));
  process.exit(results.every((result) => result.scorecard.composite.success === true) ? 0 : 1);
} catch (error) {
  console.error(`harness-bench: ${error.message}`);
  process.exit(1);
}
