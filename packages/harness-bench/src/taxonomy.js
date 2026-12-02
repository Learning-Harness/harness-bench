/**
 * Tool taxonomy: turns a tool name into a stable category and owner label.
 *
 * This is the main extension point for "which plugin / skill / MCP server was
 * called". Users override `taxonomy.rules` in their profile patch; the first
 * matching rule wins, so put specific rules before general ones.
 */
import { isObject } from './util.js';

const CATEGORIES = new Set(['core', 'skill', 'plugin', 'mcp', 'subagent', 'bench', 'other']);

function matches(rule, name) {
  if (Array.isArray(rule.tools) && rule.tools.includes(name)) return true;
  if (typeof rule.match === 'string' && rule.match) {
    try {
      return new RegExp(rule.match).test(name);
    } catch {
      return false;
    }
  }
  if (Array.isArray(rule.patterns) && rule.patterns.some((pattern) => globMatch(pattern, name))) return true;
  return false;
}

function globMatch(pattern, name) {
  if (typeof pattern !== 'string') return false;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  try {
    return new RegExp(`^${escaped}$`).test(name);
  } catch {
    return false;
  }
}

function ownerFrom(name, rule, tax) {
  const explicit = tax.toolOwners?.[name];
  if (typeof explicit === 'string' && explicit) return explicit;
  const mcp = /^mcp__(.+?)__[^_].*$/.exec(name) ?? /^mcp[:_]([^:_]+)[:_].*$/.exec(name);
  if (mcp?.[1]) return `mcp:${mcp[1]}`;
  if (typeof rule.owner === 'string' && rule.owner) return rule.owner;
  // An extension tool with no registered owner is still best identified by its
  // own name; returning the bare category would look like a missing attribution.
  if (rule.category === 'plugin' || rule.category === 'subagent') return name;
  return rule.category;
}

/**
 * @param {string} name - model-facing tool name.
 * @param {object} tax - resolved taxonomy.
 * @returns {{category: string, owner: string}}
 */
export function classify(name, tax) {
  const toolName = typeof name === 'string' ? name : 'unknown';
  for (const rule of tax?.rules ?? []) {
    if (!isObject(rule)) continue;
    if (!matches(rule, toolName)) continue;
    const category = CATEGORIES.has(rule.category) ? rule.category : 'other';
    return { category, owner: ownerFrom(toolName, { ...rule, category }, tax ?? {}) };
  }
  return { category: 'other', owner: 'unattributed' };
}

/** Skill name from a `skill` tool call's raw arguments, when present. */
export function skillNameFrom(args) {
  if (!isObject(args)) return null;
  for (const key of ['name', 'skill', 'command', 'id']) {
    if (typeof args[key] === 'string' && args[key].trim()) return args[key].trim();
  }
  return null;
}

/** Plugin name from a `plugin:...`-style tool or event name, when derivable. */
export function pluginNameFromCall(name, owner) {
  if (typeof owner === 'string' && owner && owner !== 'unattributed') return owner;
  return typeof name === 'string' ? name : 'unknown';
}
