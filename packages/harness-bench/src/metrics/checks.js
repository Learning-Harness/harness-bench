/**
 * Rubric primitives. A dimension is a list of weighted checks; a mandatory
 * check that fails zeroes the dimension (JobBench-style chain rule, documented
 * in docs/DETAIL.md).
 */

export function check(id, label, status, options = {}) {
  return {
    id,
    label,
    status,
    weight: Number.isFinite(options.weight) ? options.weight : 1,
    mandatory: options.mandatory === true,
    detail: typeof options.detail === 'string' ? options.detail : '',
    source: options.source ?? 'log',
  };
}

const CREDIT = { pass: 1, warn: 0.5, fail: 0 };

export function scoreChecks(checks) {
  let earned = 0;
  let available = 0;
  let mandatoryFailure = false;
  for (const item of checks) {
    if (item.status === 'na') continue;
    const credit = CREDIT[item.status] ?? 0;
    available += item.weight;
    earned += item.weight * credit;
    if (item.mandatory && item.status === 'fail') mandatoryFailure = true;
  }
  const raw = available > 0 ? Math.round((earned / available) * 1000) / 10 : null;
  return {
    score: mandatoryFailure ? 0 : raw,
    eligible: available > 0,
    mandatoryFailure,
    passed: checks.filter((item) => item.status === 'pass').length,
    failed: checks.filter((item) => item.status === 'fail').length,
    notApplicable: checks.filter((item) => item.status === 'na').length,
  };
}

export function countBy(list, pick) {
  const out = {};
  for (const item of list) {
    const key = pick(item);
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
}

export function topEntries(counts, limit = 5) {
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}
