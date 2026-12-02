/** Adapter registry: add a harness by exporting `{ id, detect, normalize }`. */
import * as dsh from './dsh.js';
import * as claudeCode from './claude-code.js';
import * as generic from './generic.js';

const ADAPTERS = [
  {
    id: dsh.id,
    label: 'DSH session log',
    description: 'A DSH session.v<N>.jsonl[.zstd] file (zstd frames are decoded).',
    module: dsh,
  },
  {
    id: claudeCode.id,
    label: 'Claude Code transcript',
    description: 'A Claude Code project transcript JSONL (type: user/assistant).',
    module: claudeCode,
  },
  {
    id: generic.id,
    label: 'Generic JSONL',
    description: 'The documented kind-based JSONL format; use it for Codex, CodeBuddy, or custom runners.',
    module: generic,
  },
];

export function adapterIds() {
  return ADAPTERS.map(({ id, label, description }) => ({ id, label, description }));
}

/**
 * @param {object[]} records
 * @param {string} requested - adapter id or "auto".
 * @returns {{id:string, label:string, module:object}}
 */
export function pickAdapter(records, requested = 'auto') {
  if (requested && requested !== 'auto') {
    const found = ADAPTERS.find((adapter) => adapter.id === requested);
    if (!found) {
      throw new Error(`unknown adapter "${requested}"; use one of: ${ADAPTERS.map((adapter) => adapter.id).join(', ')}`);
    }
    return found;
  }
  for (const adapter of ADAPTERS) {
    if (adapter.module.detect(records)) return adapter;
  }
  return ADAPTERS[ADAPTERS.length - 1];
}

export function normalize(records, file, badLines, requested) {
  const adapter = pickAdapter(records, requested);
  const run = adapter.module.normalize({ records, file, badLines });
  return { run, adapter };
}
