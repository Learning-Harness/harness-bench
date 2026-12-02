/**
 * Task-directory dataset loader.
 *
 * The layout mirrors the open releases of WorkBuddy-Bench and JobBench: one
 * suite directory holding a `suite.json`, and one directory per task with a
 * `task.json`, an optional `workspace/`, and an optional `rubric.json`.
 *
 * suites/<suite>/suite.json
 * suites/<suite>/tasks/<task>/task.json
 * suites/<suite>/tasks/<task>/workspace/...
 * suites/<suite>/tasks/<task>/rubric.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { canonicalJson, readJson, sha256 } from './util.js';
import { normalizeCases } from './cases.js';

export function suitsDir(dataDir) {
  return path.join(dataDir, 'suites');
}

export function listSuites(dataDir) {
  const root = suitsDir(dataDir);
  let entries;
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const suites = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const suiteFile = path.join(root, entry.name, 'suite.json');
    const manifest = readJson(suiteFile);
    if (!manifest || typeof manifest.id !== 'string') continue;
    const tasks = loadTasks(path.join(root, entry.name), manifest);
    suites.push({
      id: manifest.id,
      title: manifest.title ?? manifest.id,
      description: manifest.description ?? '',
      version: manifest.version ?? '0.0.0',
      taskCount: tasks.length,
      path: path.join(root, entry.name),
    });
  }
  return suites.sort((a, b) => a.id.localeCompare(b.id));
}

/** Load and normalize one suite; throws when the suite is unknown. */
export function loadSuite(dataDir, suiteId) {
  const root = path.join(suitsDir(dataDir), suiteId);
  const manifest = readJson(path.join(root, 'suite.json'));
  if (!manifest) throw new Error(`suite "${suiteId}" not found under ${suitsDir(dataDir)}`);
  const tasks = loadTasks(root, manifest);
  return {
    id: manifest.id ?? suiteId,
    title: manifest.title ?? suiteId,
    description: manifest.description ?? '',
    version: manifest.version ?? '0.0.0',
    path: root,
    tasks,
  };
}

export function loadTask(dataDir, suiteId, taskId) {
  const suite = loadSuite(dataDir, suiteId);
  const task = suite.tasks.find((candidate) => candidate.id === taskId);
  if (!task) {
    throw new Error(`task "${taskId}" not found in suite "${suiteId}"; known tasks: ${suite.tasks.map((item) => item.id).join(', ')}`);
  }
  return task;
}

function loadTasks(suiteRoot, manifest) {
  const suiteId = manifest.id ?? path.basename(suiteRoot);
  const inline = Array.isArray(manifest.tasks) ? manifest.tasks : [];
  const inlineTasks = inline.map((task) => normalizeTask(suiteId, suiteRoot, task, null));
  const taskRoot = path.join(suiteRoot, 'tasks');
  const dirTasks = [];
  let entries = [];
  try {
    entries = fs.readdirSync(taskRoot, { withFileTypes: true });
  } catch {
    entries = [];
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const taskDir = path.join(taskRoot, entry.name);
    const taskFile = path.join(taskDir, 'task.json');
    const raw = readJson(taskFile);
    if (!raw || typeof raw.id !== 'string') continue;
    dirTasks.push(normalizeTask(suiteId, suiteRoot, raw, taskDir));
  }
  return [...inlineTasks, ...dirTasks].sort((a, b) => a.id.localeCompare(b.id));
}

/** `verify`: an argv array (or {command, timeoutMs}) run in the workspace after the harness; exit 0 = task done. */
function normalizeVerify(raw) {
  const spec = Array.isArray(raw) ? { command: raw } : raw && typeof raw === 'object' ? raw : null;
  if (!spec || !Array.isArray(spec.command) || spec.command.length === 0 || !spec.command.every((part) => typeof part === 'string' && part)) return null;
  return { command: spec.command, timeoutMs: Number.isFinite(spec.timeoutMs) ? spec.timeoutMs : 120000 };
}

function normalizeTask(suiteId, suiteRoot, raw, taskDir) {
  const prompt = typeof raw.prompt === 'string' ? raw.prompt : '';
  const cases = normalizeCases(raw);
  if (cases && cases.errors.length > 0) throw new Error(`task "${raw.id}" in suite "${suiteId}": ${cases.errors.join('; ')}`);
  return {
    suiteId,
    id: raw.id,
    title: raw.title ?? raw.id,
    prompt,
    promptHash: prompt ? sha256(canonicalJson(prompt)) : null,
    workspace: taskDir && typeof raw.workspace === 'string' ? path.join(taskDir, raw.workspace) : taskDir ? path.join(taskDir, 'workspace') : null,
    expect: raw.expect && typeof raw.expect === 'object' ? raw.expect : {},
    verify: normalizeVerify(raw.verify),
    cases,
    rubricFile: taskDir ? path.join(taskDir, 'rubric.json') : null,
    source: taskDir ?? path.join(suiteRoot, raw.id ?? 'inline'),
  };
}
