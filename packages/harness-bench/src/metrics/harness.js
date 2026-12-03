/**
 * Harness score: how well a DSH harness (DSH + a team's plugins) runs in real
 * sessions. It grades the harness, never the work: nothing here checks
 * whether the answer or the code was right.
 *
 * Three parts, each 0..100, from one session's log:
 *
 *  - adoption    — do the installed plugins get used? Share of installed
 *                  plugins the model called, and share of tool calls that
 *                  went to plugins or skills.
 *  - reliability — do they work? Plugin error rate, tool error rate, and the
 *                  share of turns that completed. Turns that failed for an
 *                  account or network reason (quota, auth, rate limit…) are
 *                  left out: they say nothing about the harness.
 *  - efficiency  — does the session run smoothly? Cache hit rate, identical
 *                  calls repeated back to back, and the longest error streak.
 *
 * A session with fewer than MIN_CALLS tool calls is not scored. Scores are
 * observational: a harder job can fail more without the harness being worse,
 * so a harness is ranked only on several sessions (see `harnessBoard`).
 */
import { round } from '../util.js';

export const MIN_CALLS = 5;
export const HARNESS_WEIGHTS = { adoption: 0.4, reliability: 0.35, efficiency: 0.25 };

/** Plugin share of tool calls that earns full adoption credit. */
const SHARE_TARGET = 0.25;
/** Cache hit rate that earns full credit. */
const CACHE_TARGET = 0.6;
/** Back-to-back repeat rate that scores zero. */
const REPEAT_LIMIT = 0.2;
/** Error streak (beyond the first error) that scores zero. */
const STREAK_LIMIT = 4;

/** Kinds that make up a team's harness (bench is this plugin itself). */
const OWN_KINDS = new Set(['plugin', 'mcp', 'unattributed']);

/** Turn failures that come from the account, the network or the user, not the harness. */
const OUTSIDE_CAUSE = /QUOTA|BALANCE|INSUFFICIENT|BILLING|AUTH|UNAUTHORI[SZ]ED|FORBIDDEN|RATE.?LIMIT|NETWORK|ECONN|TIMEOUT|OVERLOAD|UNAVAILABLE|CANCEL|ABORT/i;

/**
 * @param {object} run - enriched run (calls carry category/owner, turns carry reason).
 * @param {object} plugins - `pluginUsage(run)` output.
 * @param {object} figures - `sessionFigures(run)` output.
 */
export function harnessScore(run, plugins, figures) {
  const set = pluginSet(plugins);
  const skills = (plugins?.plugins ?? []).filter((item) => item.kind === 'skill' && item.calls > 0).map((item) => item.name.replace(/^skill:/, '')).sort();
  const base = { pluginSet: set.key, plugins: set.names, skills };
  const own = (plugins?.plugins ?? []).filter((item) => item.kind !== 'bench');
  const benchCalls = (plugins?.plugins ?? []).filter((item) => item.kind === 'bench').reduce((sum, item) => sum + item.calls, 0);
  const calls = (figures?.toolCalls ?? 0) - benchCalls;
  if (calls < MIN_CALLS) {
    return { ...base, scored: false, reason: `too little activity: ${Math.max(0, calls)} tool call(s), need ${MIN_CALLS}`, score: null, grade: '—', parts: null };
  }

  // Adoption.
  const installed = own.filter((item) => OWN_KINDS.has(item.kind) && (item.offered || item.calls > 0));
  const used = installed.filter((item) => item.calls > 0);
  const extCalls = own.reduce((sum, item) => sum + item.calls, 0);
  const share = calls > 0 ? extCalls / calls : 0;
  const usedRatio = installed.length > 0 ? used.length / installed.length : null;
  const shareScore = Math.min(1, share / SHARE_TARGET);
  let adoption;
  let adoptionDetail;
  if (installed.length === 0 && extCalls === 0) {
    adoption = 0;
    adoptionDetail = plugins?.offeredKnown ? 'no plugin in this harness' : 'no plugin called (installed tools not in the log)';
  } else {
    adoption = 100 * (usedRatio === null ? shareScore : 0.6 * usedRatio + 0.4 * shareScore);
    adoptionDetail = `${used.length}/${installed.length} plugin(s) used; ${round(share * 100, 1)}% of calls via plugins/skills`;
  }

  // Reliability.
  const extErrors = own.reduce((sum, item) => sum + item.errors, 0);
  const turns = Array.isArray(run?.turns) ? run.turns : [];
  const ended = turns.filter((turn) => turn.reason === 'completed' || (turn.reason === 'error' && !outsideCause(turn)));
  const outside = turns.filter((turn) => turn.reason === 'error' && outsideCause(turn)).length;
  const completed = ended.filter((turn) => turn.reason === 'completed').length;
  const reliability = weighted([
    [extCalls > 0 ? 1 - extErrors / extCalls : null, 0.4],
    [Number.isFinite(figures?.toolErrorRate) ? 1 - figures.toolErrorRate : null, 0.3],
    [ended.length > 0 ? completed / ended.length : null, 0.3],
  ]);
  const reliabilityDetail = [
    extCalls > 0 ? `plugin errors ${extErrors}/${extCalls}` : 'no plugin call',
    `tool errors ${figures?.toolErrors ?? 0}/${figures?.toolCalls ?? 0}`,
    `turns completed ${completed}/${ended.length}` + (outside > 0 ? ` (${outside} account/network failure(s) left out)` : ''),
  ].join('; ');

  // Efficiency.
  const repeats = backToBackRepeats(run?.calls ?? []);
  const repeatRate = calls > 0 ? repeats / calls : 0;
  const streak = figures?.maxErrorStreak ?? 0;
  const efficiency = weighted([
    [Number.isFinite(figures?.cacheHitRate) ? Math.min(1, figures.cacheHitRate / CACHE_TARGET) : null, 0.5],
    [1 - Math.min(1, repeatRate / REPEAT_LIMIT), 0.3],
    [1 - Math.min(1, Math.max(0, streak - 1) / STREAK_LIMIT), 0.2],
  ]);
  const efficiencyDetail = [
    Number.isFinite(figures?.cacheHitRate) ? `cache hit ${round(figures.cacheHitRate * 100, 1)}%` : 'cache hit unknown',
    `${repeats} repeated call(s)`,
    `longest error streak ${streak}`,
  ].join('; ');

  const parts = {
    adoption: { score: round(adoption, 1), detail: adoptionDetail },
    reliability: { score: reliability === null ? null : round(reliability * 100, 1), detail: reliabilityDetail },
    efficiency: { score: efficiency === null ? null : round(efficiency * 100, 1), detail: efficiencyDetail },
  };
  const score = combine(Object.fromEntries(Object.entries(parts).map(([id, part]) => [id, part.score])));
  return { ...base, scored: true, reason: null, score, grade: gradeOf(score), parts, calls };
}

/** Weighted mean of the parts that exist, 0..100. */
export function combine(scores) {
  let sum = 0;
  let weight = 0;
  for (const [id, w] of Object.entries(HARNESS_WEIGHTS)) {
    if (!Number.isFinite(scores[id])) continue;
    sum += scores[id] * w;
    weight += w;
  }
  return weight > 0 ? round(sum / weight, 1) : null;
}

/** The plugins that make up a harness: installed ones, else the ones called. */
export function pluginSet(plugins) {
  const items = (plugins?.plugins ?? []).filter((item) => OWN_KINDS.has(item.kind));
  const chosen = plugins?.offeredKnown ? items.filter((item) => item.offered || item.calls > 0) : items.filter((item) => item.calls > 0);
  const names = [...new Set(chosen.map((item) => item.name))].sort();
  return { key: names.length > 0 ? names.join('+') : 'none', names };
}

export function gradeOf(score) {
  if (!Number.isFinite(score)) return '—';
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  if (score >= 50) return 'E';
  return 'F';
}

function outsideCause(turn) {
  return OUTSIDE_CAUSE.test(`${turn.errorCode ?? ''} ${turn.errorMessage ?? ''}`);
}

function weighted(pairs) {
  let sum = 0;
  let weight = 0;
  for (const [value, w] of pairs) {
    if (!Number.isFinite(value)) continue;
    sum += Math.max(0, Math.min(1, value)) * w;
    weight += w;
  }
  return weight > 0 ? sum / weight : null;
}

function backToBackRepeats(calls) {
  const sorted = [...calls].sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  let repeats = 0;
  let previous = null;
  for (const call of sorted) {
    const key = `${call.name}\u0000${stableArgs(call.args)}`;
    if (key === previous) repeats += 1;
    previous = key;
  }
  return repeats;
}

function stableArgs(args) {
  try {
    return JSON.stringify(args ?? null, (key, value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, value[k]]))
        : value,
    );
  } catch {
    return '';
  }
}

/**
 * Group scored sessions by harness (the plugin set; profile names are kept as
 * labels) and average them. A harness is ranked only on `minSessions` scored
 * sessions, because one session says more about the job than the harness.
 *
 * @param {Array<{runId, createdAt, harness, model, score}>} sessions
 */
export function harnessBoard(sessions, minSessions = 3) {
  const groups = new Map();
  for (const session of sessions) {
    const hs = session.score;
    if (!hs) continue;
    const family = String(session.harness ?? 'dsh').split(':')[0];
    const key = `${family}|${hs.pluginSet}`;
    const group = groups.get(key) ?? {
      key,
      harness: family,
      plugins: hs.plugins,
      skills: new Set(),
      profiles: new Set(),
      models: new Set(),
      sessions: 0,
      scored: 0,
      parts: { adoption: [], reliability: [], efficiency: [] },
      calls: 0,
      first: null,
      last: null,
    };
    group.sessions += 1;
    for (const skill of hs.skills ?? []) group.skills.add(skill);
    if (String(session.harness ?? '').includes(':')) group.profiles.add(String(session.harness).split(':').slice(1).join(':'));
    if (session.model) group.models.add(session.model);
    const at = session.createdAt ?? null;
    if (at && (!group.first || at < group.first)) group.first = at;
    if (at && (!group.last || at > group.last)) group.last = at;
    if (hs.scored) {
      group.scored += 1;
      group.calls += hs.calls ?? 0;
      for (const id of Object.keys(group.parts)) {
        const value = hs.parts?.[id]?.score;
        if (Number.isFinite(value)) group.parts[id].push(value);
      }
    }
    groups.set(key, group);
  }
  const rows = [...groups.values()].map((group) => {
    const parts = {};
    for (const [id, values] of Object.entries(group.parts)) {
      parts[id] = values.length > 0 ? round(values.reduce((a, b) => a + b, 0) / values.length, 1) : null;
    }
    const score = group.scored > 0 ? combine(parts) : null;
    return {
      key: group.key,
      harness: group.harness,
      plugins: group.plugins,
      skills: [...group.skills].sort(),
      profiles: [...group.profiles].sort(),
      models: [...group.models].sort(),
      sessions: group.sessions,
      scored: group.scored,
      ranked: group.scored >= minSessions,
      score,
      grade: gradeOf(score),
      parts,
      calls: group.calls,
      first: group.first,
      last: group.last,
    };
  });
  rows.sort((a, b) => Number(b.ranked) - Number(a.ranked) || (b.score ?? -1) - (a.score ?? -1) || b.scored - a.scored);
  return { minSessions, rows };
}

/** Short display name for a board row. */
export function harnessLabel(row) {
  const plugins = row.plugins.length > 0 ? row.plugins.join(', ') : 'no plugin';
  const skills = row.skills?.length > 0 ? ` + ${row.skills.length} skill(s)` : '';
  const profiles = row.profiles.length > 0 ? ` (${row.profiles.join(', ')})` : '';
  return `${row.harness}${profiles}: ${plugins}${skills}`;
}
