/**
 * Project audit: score a finished project on two axes.
 *
 *   Harness Evidence      — does the group actually build a harness?
 *                           Rules, Skills, Agents, Hooks, Workflows, Context.
 *   Harness Effectiveness — does that harness improve the work?
 *                           Consistency, Error prevention, Repeatability, Automation.
 *
 * Effectiveness is an evidence-based proxy derived from enforcement wiring
 * (CI, hooks, scripts). It is not a controlled A/B measurement.
 */
import { auditEffectiveness } from './effectiveness.js';
import { auditEvidence } from './evidence.js';
import { readHistory } from './history.js';
import { gradeOf } from '../rubric.js';
import { walkProject } from './walk.js';
import { basename } from 'node:path';

export function auditProject(config, input, runId) {
  const root = input.path;
  const walk = walkProject(root);
  const evidence = auditEvidence(walk.root, walk.files);
  const history = readHistory(walk.root);
  const effectiveness = auditEffectiveness(walk.root, walk.files, evidence, history);

  const weights = config.projectWeights ?? { evidence: 0.45, effectiveness: 0.55 };
  const weightSum = (weights.evidence ?? 0) + (weights.effectiveness ?? 0);
  const compositeScore =
    weightSum > 0
      ? Math.round(((evidence.score * (weights.evidence ?? 0) + effectiveness.score * (weights.effectiveness ?? 0)) / weightSum) * 10) / 10
      : 0;

  const codeFiles = walk.files.filter((file) => /\.(js|mjs|cjs|ts|tsx|jsx|vue|svelte|py|go|rs|java|kt|cs|rb|php|swift|c|cc|cpp|h|hpp|scala|ex|exs|dart)$/i.test(file.rel)).length;
  const projectName = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : basename(walk.root);

  const flags = [];
  for (const category of evidence.categories) {
    if ((category.score ?? 0) === 0) flags.push({ dimension: 'evidence', message: `No ${category.label.toLowerCase()} evidence found` });
  }
  const effectivenessChecks = effectiveness.checks;
  for (const item of effectivenessChecks) {
    if (item.status === 'fail') flags.push({ dimension: 'effectiveness', message: `${item.label}: ${item.detail}` });
  }
  for (const message of effectiveness.flags) flags.push({ dimension: 'effectiveness', message });
  if (walk.truncated) flags.push({ dimension: 'evidence', message: `File walk truncated at ${walk.files.length} files` });
  flags.push({
    dimension: 'effectiveness',
    message: 'Effectiveness is an audited proxy (executed gates + git history), not a controlled before/after experiment',
  });

  const dimensions = {
    evidence: {
      id: 'evidence',
      label: 'Harness evidence',
      score: evidence.score,
      grade: gradeOf(evidence.score),
      weight: weights.evidence ?? 0,
      checks: evidence.checks,
      summary: summarizeChecks(evidence.checks, evidence.score),
      evidence: {
        counts: evidence.counts,
        categories: evidence.categories.map((category) => ({
          id: category.id,
          label: category.label,
          score: category.score,
          count: category.count,
          examples: category.examples,
        })),
        items: boundItems(evidence.items),
        integrity: evidence.integrity,
      },
      flags: flags.filter((flag) => flag.dimension === 'evidence').map((flag) => flag.message),
    },
    effectiveness: {
      id: 'effectiveness',
      label: 'Harness effectiveness',
      score: effectiveness.score,
      grade: gradeOf(effectiveness.score),
      weight: weights.effectiveness ?? 0,
      checks: effectiveness.checks,
      summary: effectiveness.summary,
      evidence: {
        groups: effectiveness.groupScores,
        facts: effectiveness.facts,
        history: effectiveness.history,
      },
      flags: flags.filter((flag) => flag.dimension === 'effectiveness').map((flag) => flag.message),
    },
  };

  const scorecard = {
    schemaVersion: 1,
    mode: 'project',
    runId,
    createdAt: new Date().toISOString(),
    harness: { name: projectName, version: null, model: null, provider: null },
    task: null,
    subject: {
      name: projectName,
      path: walk.root,
      files: walk.files.length,
      codeFiles,
      truncated: walk.truncated,
    },
    totals: {
      projectFiles: walk.files.length,
      codeFiles,
      rules: evidence.counts.rules,
      skills: evidence.counts.skills,
      agents: evidence.counts.agents,
      hooks: evidence.counts.hooks,
      workflows: evidence.counts.workflows,
      contextDocs: evidence.counts.context,
      toolCalls: 0,
      events: 0,
      errorCount: 0,
      durationMs: 0,
    },
    dimensions,
    composite: {
      score: compositeScore,
      grade: gradeOf(compositeScore),
      weights: { evidence: weights.evidence ?? 0, effectiveness: weights.effectiveness ?? 0 },
      renormalized: false,
    },
    flags,
    notes: [
      `Audited ${walk.files.length} files (${codeFiles} code) under ${walk.root}`,
      'Rules/Skills/Agents/Hooks/Workflows/Context are detected from repository artifacts',
      'Effectiveness requires wiring: a config file counts only when CI or a hook executes it',
      history.available
        ? `Git history: ${history.commits.length} commit(s) read${history.shallow ? ' (shallow clone)' : ''}`
        : `Git history unavailable: ${history.reason}`,
    ],
    source: { file: walk.root, adapter: 'project-audit', bytes: 0, sha256: null },
  };

  return {
    scorecard,
    audit: {
      root: walk.root,
      files: walk.files.length,
      truncated: walk.truncated,
      evidence: { ...evidence, items: boundItems(evidence.items) },
      effectiveness,
    },
  };
}

function summarizeChecks(checks, score) {
  const passed = checks.filter((item) => item.status === 'pass').length;
  const failed = checks.filter((item) => item.status === 'fail').length;
  const notApplicable = checks.filter((item) => item.status === 'na').length;
  return {
    score: score ?? null,
    eligible: true,
    mandatoryFailure: false,
    passed,
    failed,
    notApplicable,
  };
}

function boundItems(items) {
  const out = {};
  for (const [key, value] of Object.entries(items ?? {})) {
    out[key] = Array.isArray(value) ? value.slice(0, 50) : value;
  }
  return out;
}
