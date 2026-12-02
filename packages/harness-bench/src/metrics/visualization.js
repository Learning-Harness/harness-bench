/**
 * Dimension: does the harness surface what it did?
 *
 * UI cannot be scraped from a log, so this dimension combines two kinds of
 * evidence: capabilities inferred from the log (a usage record, a diff payload,
 * a sequence number) and capabilities the user declares per harness in
 * `harnessUi`. Every check names its source so a declared score is never
 * mistaken for an observed one.
 */
import { check, scoreChecks } from './checks.js';

export const id = 'visualization';
export const label = 'Visualization';

const SURFACES = [
  { key: 'usagePanel', label: 'Token and cost panel', weight: 2 },
  { key: 'toolCards', label: 'Per-call tool cards', weight: 2 },
  { key: 'diffView', label: 'Diff / change view', weight: 1 },
  { key: 'timeline', label: 'Ordered timeline or trace', weight: 1 },
  { key: 'contextMeter', label: 'Context pressure meter', weight: 1 },
  { key: 'compactionView', label: 'Compaction summary view', weight: 1 },
];

export function evaluate(run, ctx) {
  const declared = ctx.config.harnessUi?.[run.harness.name] ?? {};
  const inferred = run.ui.inferred ?? {};
  const checks = [];
  const surfaces = [];
  for (const surface of SURFACES) {
    const isDeclared = typeof declared[surface.key] === 'boolean';
    const value = isDeclared ? declared[surface.key] : Boolean(inferred[surface.key]);
    surfaces.push({ key: surface.key, label: surface.label, present: value, source: isDeclared ? 'declared' : 'inferred' });
    checks.push(
      check(
        `ui.${surface.key}`,
        surface.label,
        value ? 'pass' : 'fail',
        { weight: surface.weight, source: isDeclared ? 'declared' : 'inferred', detail: isDeclared ? 'declared for this harness' : 'inferred from log evidence' },
      ),
    );
  }

  const scored = scoreChecks(checks);
  const inferredOnly = surfaces.every((surface) => surface.source === 'inferred') && !declared;
  const declaredCount = surfaces.filter((surface) => surface.source === 'declared').length;
  const flags = [];
  if (inferredOnly) flags.push('No UI capability declaration for this harness; the score is inferred from the log');
  else if (declaredCount > 0) flags.push(`${declaredCount}/${surfaces.length} UI surfaces are declared, not observed`);
  return {
    id,
    label,
    score: scored.score,
    checks,
    summary: scored,
    evidence: {
      surfaces,
      present: surfaces.filter((surface) => surface.present).map((surface) => surface.key),
      missing: surfaces.filter((surface) => !surface.present).map((surface) => surface.key),
      declared: Object.keys(declared).length > 0,
      declaredCount,
      observedCount: surfaces.length - declaredCount,
    },
    flags,
  };
}
