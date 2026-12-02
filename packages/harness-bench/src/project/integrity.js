/**
 * Tier-2 integrity: are the harness artifacts real, and do they point at
 * things that exist in this repository?
 *
 * - Substance: a rules/skill/agent file earns depth credit only when its body
 *   (frontmatter, headings and blank lines stripped) carries real text, and
 *   copy-pasted duplicates count once.
 * - Grounding: commands (`npm run x`, `make x`, …) and repository paths that a
 *   rules file, hook, or CI pipeline mentions must resolve to a real script,
 *   target, or file. Generic boilerplate references nothing and is reported as
 *   such.
 */
import { createHash } from 'node:crypto';

/** Split YAML-ish frontmatter from a Markdown body. */
export function parseArtifact(text) {
  const source = typeof text === 'string' ? text.replace(/^﻿/, '') : '';
  let body = source;
  const meta = {};
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (match) {
    body = source.slice(match[0].length);
    for (const line of match[1].split(/\r?\n/)) {
      const pair = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
      if (pair) meta[pair[1].toLowerCase()] = pair[2].trim().replace(/^['"]|['"]$/g, '');
    }
  }
  const content = body
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '' && !/^\s*#{1,6}\s/.test(line))
    .join('\n')
    .trim();
  return { meta, hasFrontmatter: Boolean(match), content, chars: content.length };
}

/**
 * Classify artifacts as substantive, stub, or duplicate.
 * @param {string[]} rels
 * @param {(rel:string)=>string|null} read
 * @param {{minChars:number, needsMeta?:string[]}} options
 */
export function substance(rels, read, options) {
  const substantive = [];
  const stubs = [];
  const duplicates = [];
  const seen = new Map();
  for (const rel of rels.slice(0, 200)) {
    const parsed = parseArtifact(read(rel) ?? '');
    const missingMeta = (options.needsMeta ?? []).filter((key) => !parsed.meta[key]);
    if (parsed.chars < options.minChars || missingMeta.length > 0) {
      stubs.push(rel);
      continue;
    }
    const digest = createHash('sha1').update(parsed.content.replace(/\s+/g, ' ').toLowerCase()).digest('hex');
    if (seen.has(digest)) {
      duplicates.push(rel);
      continue;
    }
    seen.set(digest, rel);
    substantive.push(rel);
  }
  return { substantive, stubs, duplicates };
}

/** Every runnable entry point the repository defines. */
export function commandIndex(files, read) {
  const scripts = new Set();
  const make = new Set();
  const just = new Set();
  const task = new Set();
  for (const file of files) {
    const depth = file.rel.split('/').length;
    if (depth > 3) continue;
    if (/(^|\/)package\.json$/.test(file.rel)) {
      try {
        const parsed = JSON.parse(read(file.rel) ?? '');
        for (const name of Object.keys(parsed?.scripts ?? {})) scripts.add(name);
      } catch {
        /* unparsable package.json contributes nothing */
      }
    } else if (/(^|\/)(GNU)?Makefile$/.test(file.rel)) {
      for (const match of (read(file.rel) ?? '').matchAll(/^([A-Za-z0-9_.-]+)\s*:(?!=)/gm)) make.add(match[1]);
    } else if (/(^|\/)justfile$/i.test(file.rel)) {
      for (const match of (read(file.rel) ?? '').matchAll(/^@?([A-Za-z0-9_-]+)[^:\n]*:(?!=)/gm)) just.add(match[1]);
    } else if (/(^|\/)Taskfile\.ya?ml$/i.test(file.rel)) {
      const text = read(file.rel) ?? '';
      const block = /^tasks:\s*\n([\s\S]*)/m.exec(text)?.[1] ?? '';
      for (const match of block.matchAll(/^ {2}([A-Za-z0-9_:-]+):/gm)) task.add(match[1]);
    }
  }
  return { scripts, make, just, task };
}

const NPM_BUILTINS = new Set([
  'install', 'i', 'ci', 'add', 'remove', 'rm', 'uninstall', 'update', 'up', 'upgrade', 'exec', 'dlx', 'x', 'npx',
  'init', 'create', 'publish', 'pack', 'link', 'unlink', 'config', 'set', 'cache', 'audit', 'outdated', 'why',
  'list', 'ls', 'info', 'view', 'version', 'login', 'logout', 'whoami', 'help', 'import', 'store', 'workspace',
  'workspaces', 'run', 'install-test', 'prune', 'dedupe', 'rebuild', 'env', 'global', 'patch', 'fetch', 'setup',
]);
const NPM_LIFECYCLE = new Set(['test', 't', 'start', 'stop', 'restart']);

/**
 * Command references found in free text, shell scripts, or CI YAML.
 * With `prose: true`, the ambiguous runners (`make`, `just`, `task`) are only
 * read from code spans and fenced blocks, so "make sure" is not a command.
 */
export function extractCommandRefs(text, { prose = false } = {}) {
  const refs = [];
  const full = typeof text === 'string' ? text : '';
  const code = prose
    ? [...full.matchAll(/```[^\n]*\n([\s\S]*?)```|`([^`\n]+)`/g)].map((match) => match[1] ?? match[2]).join('\n')
    : full;
  const source = full;
  const add = (kind, name, raw) => {
    const clean = name.replace(/[`'",;)]+$/g, '');
    if (!clean || clean.startsWith('-') || clean.includes('$') || clean.includes('<')) return;
    refs.push({ kind, name: clean, raw: raw.trim() });
  };
  for (const match of source.matchAll(/\b(npm|pnpm|yarn|bun)\s+run\s+([A-Za-z0-9:_.\-]+)/g)) add('script', match[2], match[0]);
  for (const match of source.matchAll(/\bnpm\s+(test|t|start|stop|restart)\b/g)) add('script', match[1] === 't' ? 'test' : match[1], match[0]);
  for (const match of source.matchAll(/\b(pnpm|yarn|bun)\s+(?!run\b)([A-Za-z][A-Za-z0-9:_.\-]*)/g)) {
    const name = match[2];
    if (NPM_BUILTINS.has(name)) continue;
    if (match[1] === 'bun' && !NPM_LIFECYCLE.has(name)) continue;
    add('script', name === 't' ? 'test' : name, match[0]);
  }
  for (const match of code.matchAll(/(?:^|[\s`'"(;&|])make\s+([A-Za-z0-9_.-]+)/gm)) add('make', match[1], match[0]);
  for (const match of code.matchAll(/(?:^|[\s`'"(;&|])just\s+([A-Za-z0-9_-]+)/gm)) add('just', match[1], match[0]);
  for (const match of code.matchAll(/(?:^|[\s`'"(;&|])task\s+([A-Za-z0-9_:-]+)/gm)) {
    if (/^(is|was|the|to|of|for|list|in)$/i.test(match[1])) continue;
    add('task', match[1], match[0]);
  }
  return dedupe(refs, (ref) => `${ref.kind}:${ref.name}`);
}

/** Repository paths a document mentions inside backticks. */
export function extractPathRefs(text) {
  const refs = [];
  const source = typeof text === 'string' ? text : '';
  for (const match of source.matchAll(/`([^`\s]{2,160})`/g)) {
    let candidate = match[1].replace(/^\.\//, '').replace(/[),.:;]+$/, '');
    if (/^(https?:|mailto:|~|\/|[A-Za-z]:[\\/]|\$|-|@)/.test(candidate)) continue;
    if (/[*?<>{}|=]/.test(candidate)) continue;
    if (/^[A-Za-z]+\(/.test(candidate)) continue;
    const looksLikePath = candidate.includes('/') || /\.(md|mdc|js|mjs|cjs|ts|tsx|jsx|py|go|rs|java|json|ya?ml|toml|sh|ps1|css|html|sql)$/i.test(candidate);
    if (!looksLikePath) continue;
    candidate = candidate.replace(/\/+$/, '');
    refs.push(candidate);
  }
  return [...new Set(refs)];
}

/** Resolve command references against the command index. */
export function resolveCommands(refs, index) {
  const resolved = [];
  const missing = [];
  for (const ref of refs) {
    const pool = ref.kind === 'script' ? index.scripts : ref.kind === 'make' ? index.make : ref.kind === 'just' ? index.just : index.task;
    // "task x" is ordinary English unless the repo actually uses go-task.
    if (ref.kind === 'task' && index.task.size === 0) continue;
    if (pool.has(ref.name)) resolved.push(ref);
    else missing.push(ref);
  }
  return { resolved, missing };
}

/** Resolve path references against the walked file list (file or directory). */
export function resolvePaths(refs, files) {
  const fileSet = new Set(files.map((file) => file.rel.toLowerCase()));
  const dirs = new Set();
  for (const file of files) {
    const parts = file.rel.toLowerCase().split('/');
    for (let index = 1; index < parts.length; index += 1) dirs.add(parts.slice(0, index).join('/'));
  }
  const resolved = [];
  const missing = [];
  for (const ref of refs) {
    const key = ref.toLowerCase();
    if (fileSet.has(key) || dirs.has(key)) resolved.push(ref);
    else if (!key.includes('/') && [...fileSet].some((rel) => rel.endsWith(`/${key}`))) resolved.push(ref);
    else missing.push(ref);
  }
  return { resolved, missing };
}

/**
 * Grounding status for a body of harness text.
 * @returns {{status:'pass'|'warn'|'fail'|'na', detail:string, total:number, resolved:number, missing:string[]}}
 */
export function grounding(text, files, index, { allowEmpty = false, prose = true } = {}) {
  const commands = resolveCommands(extractCommandRefs(text, { prose }), index);
  const paths = resolvePaths(extractPathRefs(text), files);
  const total = commands.resolved.length + commands.missing.length + paths.resolved.length + paths.missing.length;
  const resolved = commands.resolved.length + paths.resolved.length;
  const missing = [...commands.missing.map((ref) => ref.raw), ...paths.missing];
  if (total === 0) {
    return {
      status: allowEmpty ? 'na' : 'warn',
      detail: 'references no command or path in this repo (generic text)',
      total,
      resolved,
      missing,
    };
  }
  const ratio = resolved / total;
  const status = ratio >= 0.8 ? 'pass' : ratio >= 0.5 ? 'warn' : 'fail';
  const detail =
    missing.length === 0
      ? `${resolved}/${total} command/path references resolve`
      : `${resolved}/${total} resolve; missing: ${missing.slice(0, 4).map((item) => `\`${item}\``).join(', ')}`;
  return { status, detail, total, resolved, missing };
}

/** Lines of a hook or script that actually execute (comments and echo removed). */
export function executableLines(text) {
  return (typeof text === 'string' ? text : '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && !line.startsWith('//') && !/^(echo|printf|exit|set\s|\.\s|source\s|#!)/.test(line));
}

/** A real quality gate: test runner, linter, formatter, or type checker. */
export const CHECK_COMMAND =
  /\b(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|lint|format|typecheck|type-check|check|verify|ci)\b|npx\s+[\w@/.-]+|eslint|prettier|biome|stylelint|lint-staged|ruff|black|flake8|pylint|mypy|pyright|pytest|tsc|vue-tsc|vitest|jest|mocha|gofmt|golangci-lint|go\s+(?:test|vet)|cargo\s+(?:test|clippy|fmt|check)|dotnet\s+(?:test|format)|mvn\s+(?:test|verify)|gradle\w*\s+(?:test|check)|make\s+(?:test|lint|check)|pre-commit\s+run)/i;

function dedupe(list, key) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const id = key(item);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}
