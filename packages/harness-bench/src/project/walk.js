/**
 * Bounded project inventory.
 *
 * Audits a finished project rather than a run log. The walker never follows
 * symlinks, skips dependency/build/output directories, and stops at a file
 * budget so a monorepo cannot hang the agent.
 */
import fs from 'node:fs';
import path from 'node:path';

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  '.dsh-build',
  '.dsh',
  '.run',
  'dist',
  'build',
  'out',
  'outputs',
  'coverage',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.cache',
  '.turbo',
  '.parcel-cache',
  '.venv',
  'venv',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  'vendor',
  'snapshots',
  'test-export-check',
  '.idea',
  '.vscode',
]);

const IGNORE_FILES = new Set(['.DS_Store', 'Thumbs.db']);

const MAX_DEPTH = 8;
const MAX_FILES = 60000;

/**
 * Breadth-first, so root-level harness artifacts (.github, .claude, docs,
 * AGENTS.md) are always visited before deep source trees can exhaust the file
 * budget.
 *
 * @param {string} root - absolute project directory.
 * @returns {{root:string, files:Array<{rel:string,size:number,ext:string}>, truncated:boolean, visitedDirs:number}}
 */
export function walkProject(root) {
  const resolved = path.resolve(root);
  const stat = fs.statSync(resolved);
  if (!stat.isDirectory()) throw new Error(`project path is not a directory: ${resolved}`);

  const files = [];
  let truncated = false;
  let visitedDirs = 0;
  const queue = [{ dir: resolved, rel: '', depth: 0 }];

  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    visitedDirs += 1;
    let entries;
    try {
      entries = fs.readdirSync(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const rel = current.rel ? `${current.rel}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (IGNORE_DIRS.has(entry.name)) continue;
        if (current.depth + 1 > MAX_DEPTH) continue;
        queue.push({ dir: path.join(current.dir, entry.name), rel, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isFile()) continue;
      if (IGNORE_FILES.has(entry.name)) continue;
      if (files.length >= MAX_FILES) {
        truncated = true;
        break;
      }
      files.push({ rel, size: 0, ext: path.extname(entry.name).toLowerCase() });
    }
    if (truncated) break;
  }

  files.sort((a, b) => a.rel.localeCompare(b.rel));
  return { root: resolved, files, truncated, visitedDirs };
}

/** Read one project file as UTF-8, bounded. */
export function readProjectFile(root, rel, maxBytes = 400_000) {
  try {
    const target = path.join(root, rel);
    const stat = fs.statSync(target);
    if (!stat.isFile() || stat.size > maxBytes) return null;
    return fs.readFileSync(target, 'utf8');
  } catch {
    return null;
  }
}

/** True when the relative path has one of the code extensions we count. */
export function isCodeFile(rel) {
  return /\.(js|mjs|cjs|ts|tsx|jsx|vue|svelte|py|go|rs|java|kt|kts|cs|rb|php|swift|c|cc|cpp|h|hpp|scala|ex|exs|dart|sh|ps1)$/i.test(rel);
}
