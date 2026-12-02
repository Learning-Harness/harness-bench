/**
 * Outcome cases: how a run task is scored, on its final artifacts only.
 *
 * Mirrors the case format of Harness-Bench (arXiv:2605.27922, its
 * tests/cases.yaml), re-expressed as JSON with declarative checks instead of a
 * per-task Python grader. No code is taken from that repository (it carries no
 * licence); only the scoring rules are followed:
 *
 *   - a task has 3–8 cases; a case passes only when ALL of its checks pass;
 *   - non-gate weights sum to 1; score = sum of the weights of passed cases;
 *   - a gate case (weight 0) that fails zeroes the score;
 *   - core cases' weights sum to the pass threshold (0.8); the task succeeds
 *     only when score >= threshold, every core case passed and no gate failed.
 *
 * A task that only declares the older single `verify` command is read as one
 * core case of weight 1 (a legacy task, exempt from the 3–8 / 0.8 rules).
 */
import fs from 'node:fs';
import path from 'node:path';

export const PASS_THRESHOLD = 0.8;
const EPSILON = 1e-6;
const CHECK_KINDS = ['command', 'file', 'unchanged', 'mutation', 'answerIncludes'];

/**
 * @param {object} raw - the task.json object.
 * @returns {{passThreshold:number, legacy:boolean, cases:object[], errors:string[]}|null}
 */
export function normalizeCases(raw) {
  if (Array.isArray(raw.cases)) {
    const cases = raw.cases.map((item, index) => normalizeCase(item, index));
    const out = { passThreshold: Number.isFinite(raw.passThreshold) ? raw.passThreshold : PASS_THRESHOLD, legacy: false, cases, errors: [] };
    out.errors = validateCases(out);
    return out;
  }
  const verify = normalizeCommand(raw.verify);
  if (!verify) return null;
  return {
    passThreshold: PASS_THRESHOLD,
    legacy: true,
    cases: [{ id: 'verify', title: `Task test passes: ${verify.command.join(' ')}`, weight: 1, core: true, gate: false, checks: [{ kind: 'command', ...verify }] }],
    errors: [],
  };
}

function normalizeCase(item, index) {
  const raw = item && typeof item === 'object' ? item : {};
  const checks = (Array.isArray(raw.checks) ? raw.checks : raw.check ? [raw.check] : []).map(normalizeCheck);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `case_${index + 1}`,
    title: typeof raw.title === 'string' ? raw.title : raw.id ?? `case ${index + 1}`,
    weight: Number.isFinite(raw.weight) ? raw.weight : 0,
    core: raw.core === true,
    gate: raw.gate === true,
    checks,
  };
}

function normalizeCheck(raw) {
  if (!raw || typeof raw !== 'object') return { kind: 'invalid', reason: 'check is not an object' };
  if (Array.isArray(raw.command)) {
    const command = normalizeCommand(raw);
    return command ? { kind: 'command', ...command } : { kind: 'invalid', reason: 'command must be a non-empty argv array' };
  }
  if (typeof raw.file === 'string') {
    return {
      kind: 'file',
      file: raw.file,
      exists: raw.exists !== false,
      contains: toList(raw.contains),
      matches: typeof raw.matches === 'string' ? raw.matches : null,
    };
  }
  if (raw.unchanged !== undefined) return { kind: 'unchanged', paths: toList(raw.unchanged) };
  if (raw.mutation && typeof raw.mutation === 'object') {
    return { kind: 'mutation', created: toList(raw.mutation.created), modified: toList(raw.mutation.modified), deleted: toList(raw.mutation.deleted) };
  }
  if (raw.answerIncludes !== undefined) return { kind: 'answerIncludes', needles: toList(raw.answerIncludes) };
  return { kind: 'invalid', reason: `unknown check; use one of ${CHECK_KINDS.join(', ')}` };
}

function normalizeCommand(raw) {
  const spec = Array.isArray(raw) ? { command: raw } : raw && typeof raw === 'object' ? raw : null;
  if (!spec || !Array.isArray(spec.command) || spec.command.length === 0 || !spec.command.every((part) => typeof part === 'string' && part)) return null;
  return { command: spec.command, timeoutMs: Number.isFinite(spec.timeoutMs) ? spec.timeoutMs : 120000 };
}

/** The format rules; a task that breaks them is refused at load time. */
export function validateCases(spec) {
  const errors = [];
  const { cases } = spec;
  if (cases.length < 3 || cases.length > 8) errors.push(`a task needs 3–8 cases, found ${cases.length}`);
  if (Math.abs(spec.passThreshold - PASS_THRESHOLD) > EPSILON) errors.push(`passThreshold must be ${PASS_THRESHOLD}`);
  const ids = new Set();
  for (const item of cases) {
    if (ids.has(item.id)) errors.push(`duplicate case id ${item.id}`);
    ids.add(item.id);
    if (item.checks.length === 0) errors.push(`case ${item.id} has no check`);
    for (const check of item.checks) if (check.kind === 'invalid') errors.push(`case ${item.id}: ${check.reason}`);
    if (item.gate) {
      if (item.weight !== 0) errors.push(`gate case ${item.id} must have weight 0; gates constrain the score`);
      if (item.core) errors.push(`gate case ${item.id} cannot also be core`);
    } else if (!(item.weight > 0 && item.weight <= 1)) {
      errors.push(`case ${item.id} weight must be in (0, 1]`);
    }
  }
  const scored = cases.filter((item) => !item.gate).reduce((sum, item) => sum + item.weight, 0);
  if (Math.abs(scored - 1) > EPSILON) errors.push(`non-gate weights must sum to 1, got ${round4(scored)}`);
  const core = cases.filter((item) => item.core).reduce((sum, item) => sum + item.weight, 0);
  if (Math.abs(core - spec.passThreshold) > EPSILON) errors.push(`core weights must sum to the pass threshold ${spec.passThreshold}, got ${round4(core)}`);
  return errors;
}

/**
 * Evaluate every case against the finished workspace.
 * @param {object} spec - normalizeCases() result.
 * @param {{workDir:string, seedDir:string|null, answer:string|null, runCommand:Function}} env
 */
export async function evaluateCases(spec, env) {
  const results = [];
  let weighted = 0;
  const failedCore = [];
  const failedGates = [];
  const changes = env.seedDir ? diffTrees(env.seedDir, env.workDir) : null;
  for (const item of spec.cases) {
    const checks = [];
    for (const check of item.checks) checks.push(await evaluateCheck(check, env, changes));
    const passed = checks.length > 0 && checks.every((entry) => entry.passed);
    if (passed) weighted += item.weight;
    else if (item.core) failedCore.push(item.id);
    if (item.gate && !passed) failedGates.push(item.id);
    results.push({ id: item.id, title: item.title, weight: item.weight, core: item.core, gate: item.gate, passed, checks });
  }
  const weightedScore = round4(weighted);
  const score = failedGates.length > 0 ? 0 : weightedScore;
  return {
    score,
    weightedScore,
    passThreshold: spec.passThreshold,
    success: score >= spec.passThreshold - EPSILON && failedCore.length === 0 && failedGates.length === 0,
    full: failedGates.length === 0 && results.every((entry) => entry.passed),
    failedCore,
    failedGates,
    legacy: spec.legacy,
    cases: results,
  };
}

async function evaluateCheck(check, env, changes) {
  switch (check.kind) {
    case 'command': {
      const result = await env.runCommand(check.command[0], check.command.slice(1), { cwd: env.workDir, timeoutMs: check.timeoutMs });
      const passed = result.exitCode === 0 && !result.timedOut;
      return { kind: 'command', passed, detail: `${check.command.join(' ')} → exit ${result.exitCode}${result.timedOut ? ' (timed out)' : ''}`, output: tail(`${result.stdout ?? ''}${result.stderr ?? ''}`) };
    }
    case 'file': {
      const target = insideOrNull(env.workDir, check.file);
      if (!target) return { kind: 'file', passed: false, detail: `${check.file} escapes the workspace` };
      const exists = fs.existsSync(target) && fs.statSync(target).isFile();
      if (!check.exists) return { kind: 'file', passed: !exists, detail: exists ? `${check.file} should not exist` : `${check.file} absent` };
      if (!exists) return { kind: 'file', passed: false, detail: `${check.file} missing` };
      const text = fs.readFileSync(target, 'utf8');
      const missing = check.contains.filter((needle) => !text.includes(needle));
      if (missing.length > 0) return { kind: 'file', passed: false, detail: `${check.file} lacks ${missing.map((item) => JSON.stringify(item)).join(', ')}` };
      if (check.matches && !new RegExp(check.matches, 'm').test(text)) return { kind: 'file', passed: false, detail: `${check.file} does not match /${check.matches}/` };
      return { kind: 'file', passed: true, detail: `${check.file} ok` };
    }
    case 'unchanged': {
      if (!changes) return { kind: 'unchanged', passed: false, detail: 'no seed workspace to compare against' };
      const touched = [...changes.modified, ...changes.deleted].filter((file) => check.paths.length === 0 || check.paths.some((pattern) => matchPath(pattern, file)));
      return { kind: 'unchanged', passed: touched.length === 0, detail: touched.length === 0 ? 'inputs untouched' : `changed: ${touched.slice(0, 5).join(', ')}` };
    }
    case 'mutation': {
      if (!changes) return { kind: 'mutation', passed: false, detail: 'no seed workspace to compare against' };
      const violations = [
        ...changes.created.filter((file) => !check.created.some((pattern) => matchPath(pattern, file))).map((file) => `created ${file}`),
        ...changes.modified.filter((file) => !check.modified.some((pattern) => matchPath(pattern, file))).map((file) => `modified ${file}`),
        ...changes.deleted.filter((file) => !check.deleted.some((pattern) => matchPath(pattern, file))).map((file) => `deleted ${file}`),
      ];
      return { kind: 'mutation', passed: violations.length === 0, detail: violations.length === 0 ? 'only allowed changes' : `outside the contract: ${violations.slice(0, 5).join(', ')}` };
    }
    case 'answerIncludes': {
      if (typeof env.answer !== 'string') return { kind: 'answerIncludes', passed: false, detail: 'no final answer captured' };
      const lower = env.answer.toLowerCase();
      const missing = check.needles.filter((needle) => !lower.includes(needle.toLowerCase()));
      return { kind: 'answerIncludes', passed: missing.length === 0, detail: missing.length === 0 ? 'answer mentions every item' : `answer lacks ${missing.join(', ')}` };
    }
    default:
      return { kind: check.kind, passed: false, detail: check.reason ?? 'invalid check' };
  }
}

/** Files created / modified / deleted between the seed workspace and the finished one. */
export function diffTrees(seedDir, workDir) {
  const before = listFiles(seedDir);
  const after = listFiles(workDir);
  const created = [];
  const modified = [];
  const deleted = [];
  for (const [file, full] of after) {
    if (!before.has(file)) created.push(file);
    else if (!fs.readFileSync(full).equals(fs.readFileSync(before.get(file)))) modified.push(file);
  }
  for (const file of before.keys()) if (!after.has(file)) deleted.push(file);
  return { created: created.sort(), modified: modified.sort(), deleted: deleted.sort() };
}

const SKIP_DIRS = new Set(['.git', 'node_modules', '.dsh']);

function listFiles(root) {
  const out = new Map();
  if (!root || !fs.existsSync(root)) return out;
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop();
    for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) stack.push(childRel);
      } else if (entry.isFile()) {
        out.set(childRel, path.join(root, childRel));
      }
    }
  }
  return out;
}

/** "a/b.txt" exact, "dir/**" anything below dir, "*.md" a basename glob at any depth. */
export function matchPath(pattern, file) {
  if (pattern === file) return true;
  if (pattern.endsWith('/**')) return file.startsWith(pattern.slice(0, -2));
  if (pattern.includes('*')) {
    const regex = new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')}$`);
    return regex.test(file) || regex.test(file.split('/').pop());
  }
  return false;
}

function insideOrNull(root, relative) {
  const target = path.resolve(root, relative);
  const rel = path.relative(root, target);
  return rel.startsWith('..') || path.isAbsolute(rel) ? null : target;
}

function toList(value) {
  if (value === undefined || value === null) return [];
  return (Array.isArray(value) ? value : [value]).filter((item) => typeof item === 'string' && item);
}

function tail(text, max = 2000) {
  return text.length > max ? `…${text.slice(-max)}` : text;
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}
