/**
 * Plugin usage: which extensions a session actually used, and how well.
 *
 * A DSH harness is DSH plus a set of plugins (and skills / MCP servers), so
 * the question a team asks is "did the model use my plugin, and did it help
 * or hurt?". This module answers the first half from the log alone:
 *
 *  - per plugin: calls, errors, mean latency, result size (~tokens);
 *  - installed but unused: a plugin whose tools were offered to the model
 *    (request headers) but never called;
 *  - share: the fraction of all tool calls that went to plugins.
 *
 * DSH logs do not record which plugin owns a tool, so ownership comes from the
 * taxonomy (`taxonomy.rules` / `taxonomy.toolOwners` in the plugin config).
 * A tool no rule knows is grouped with its siblings by name prefix
 * (`team_search`, `team_index` → `team`) and marked unattributed, so a team's
 * own plugin still shows up without any configuration.
 *
 * Raw figures only: nothing here is folded into a score.
 */
import { classify } from '../taxonomy.js';
import { round } from '../util.js';

const EXTENSION = new Set(['plugin', 'mcp', 'bench', 'skill']);

/** ~4 bytes per token: a size hint for result text, not a token count. */
const BYTES_PER_TOKEN = 4;

/**
 * @param {object} run - an enriched run (calls carry category/owner).
 * @param {object} [taxonomy] - resolved taxonomy, to classify offered tools.
 */
export function pluginUsage(run, taxonomy) {
  const offered = Array.isArray(run.toolsOffered) ? run.toolsOffered : [];
  const calls = Array.isArray(run.calls) ? run.calls : [];

  // Unknown tool names, offered or called, so prefix groups see every sibling.
  const unknown = new Set();
  const kindOf = new Map();
  const note = (name, category) => {
    if (!kindOf.has(name)) kindOf.set(name, category);
    if (category === 'other') unknown.add(name);
  };
  for (const call of calls) note(call.name, call.category ?? classify(call.name, taxonomy).category);
  for (const name of offered) note(name, classify(name, taxonomy).category);
  const prefixCount = new Map();
  for (const name of unknown) {
    const prefix = prefixOf(name);
    if (prefix) prefixCount.set(prefix, (prefixCount.get(prefix) ?? 0) + 1);
  }

  /** Owner group for one tool name, or null for a DSH built-in. */
  const groupOf = (name, call) => {
    if (call?.loggedOwner) return { id: call.loggedOwner, kind: call.category === 'mcp' ? 'mcp' : 'plugin' };
    const category = call?.category ?? kindOf.get(name) ?? classify(name, taxonomy).category;
    if (category === 'skill') return call?.skill ? { id: `skill:${call.skill}`, kind: 'skill' } : null;
    if (EXTENSION.has(category)) {
      const owner = call?.owner ?? classify(name, taxonomy).owner;
      return { id: owner && owner !== 'unattributed' ? owner : name, kind: category };
    }
    if (category === 'other') {
      // A declared owner wins over the prefix guess.
      const declared = taxonomy?.toolOwners?.[name];
      if (typeof declared === 'string' && declared) return { id: declared, kind: 'plugin' };
      const prefix = prefixOf(name);
      return { id: prefix && prefixCount.get(prefix) > 1 ? prefix : name, kind: 'unattributed' };
    }
    return null; // core / subagent: DSH itself
  };

  const groups = new Map();
  const entry = (group) => {
    if (!groups.has(group.id)) {
      groups.set(group.id, { name: group.id, kind: group.kind, tools: new Set(), offered: 0, calls: 0, errors: 0, durations: [], resultBytes: 0 });
    }
    return groups.get(group.id);
  };

  for (const name of offered) {
    const group = groupOf(name, null);
    if (!group) continue;
    const item = entry(group);
    item.tools.add(name);
    item.offered += 1;
  }

  let builtinCalls = 0;
  let builtinErrors = 0;
  for (const call of calls) {
    const group = groupOf(call.name, call);
    const isError = call.result?.isError === true;
    if (!group) {
      builtinCalls += 1;
      if (isError) builtinErrors += 1;
      continue;
    }
    const item = entry(group);
    item.tools.add(call.name);
    item.calls += 1;
    if (isError) item.errors += 1;
    if (Number.isFinite(call.durationMs)) item.durations.push(call.durationMs);
    item.resultBytes += Number(call.result?.textBytes || call.result?.bytes || 0);
  }

  const plugins = [...groups.values()]
    .map((item) => ({
      name: item.name,
      kind: item.kind,
      tools: [...item.tools].sort(),
      offered: item.offered > 0,
      calls: item.calls,
      errors: item.errors,
      errorRate: item.calls > 0 ? round(item.errors / item.calls, 4) : null,
      avgMs: item.durations.length > 0 ? Math.round(item.durations.reduce((sum, value) => sum + value, 0) / item.durations.length) : null,
      resultTokens: Math.round(item.resultBytes / BYTES_PER_TOKEN),
    }))
    .sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name));

  const pluginCalls = plugins.reduce((sum, item) => sum + item.calls, 0);
  const total = pluginCalls + builtinCalls;
  return {
    plugins,
    // Offered to the model, never called. Only knowable when the log lists tools.
    unused: plugins.filter((item) => item.offered && item.calls === 0).map((item) => item.name),
    offeredKnown: offered.length > 0,
    pluginCalls,
    pluginErrors: plugins.reduce((sum, item) => sum + item.errors, 0),
    builtinCalls,
    builtinErrors,
    share: total > 0 ? round(pluginCalls / total, 4) : null,
  };
}

function prefixOf(name) {
  const match = /^([A-Za-z0-9]+)[_\-.:]/.exec(String(name ?? ''));
  return match ? match[1] : null;
}
