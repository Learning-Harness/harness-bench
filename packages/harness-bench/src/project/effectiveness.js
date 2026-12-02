/**
 * Harness Effectiveness: does the harness change how the project is built?
 *
 * Five groups:
 *   Consistency, Error prevention, Repeatability, Automation — static proxies
 *   that only earn credit when a gate is *executed* by CI or a hook (comments
 *   and `echo` lines do not count; `npm run x` is expanded to script x).
 *   Evolution — tier-3 evidence from git history (history.js): when the
 *   harness arrived, whether it was maintained, by whom, and how commits
 *   changed afterwards.
 *
 * Checks are tagged `kind: 'harness'` or `kind: 'hygiene'`. Hygiene checks
 * (lockfile, toolchain pin, setup docs, dependency bots, release automation)
 * are good engineering any project has with or without an agent harness, so
 * they carry half weight. This is an auditable proxy, not a controlled
 * experiment.
 */
import { check, scoreChecks } from '../metrics/checks.js';
import { auditHistory } from './history.js';
import { extractCommandRefs } from './integrity.js';
import { isCodeFile, readProjectFile } from './walk.js';

const HYGIENE = 0.5;

export const GROUPS = {
  consistency: ['eff.consistency.lint', 'eff.consistency.conventions'],
  errorPrevention: ['eff.error.tests', 'eff.error.tests-ci', 'eff.error.typecheck', 'eff.error.pre-commit'],
  repeatability: ['eff.repeat.script', 'eff.repeat.lockfile', 'eff.repeat.toolchain', 'eff.repeat.setup'],
  automation: ['eff.auto.ci-trigger', 'eff.auto.maintenance', 'eff.auto.release'],
  evolution: [
    'eff.evolution.adoption',
    'eff.evolution.maintained',
    'eff.evolution.team',
    'eff.evolution.agent-commits',
    'eff.evolution.fix-rate',
    'eff.evolution.test-cochange',
  ],
};

const LINT_RUN = /\b(eslint|prettier|biome|stylelint|ruff|black|flake8|pylint|gofmt|golangci-lint|clippy|cargo\s+fmt|dotnet\s+format|lint-staged)\b|\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:lint|format)\b/i;
const TEST_RUN = /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|\bnpm\s+t\b|\b(vitest|jest|mocha|ava|pytest|unittest|go\s+test|cargo\s+test|dotnet\s+test|mvn\s+(?:test|verify)|gradlew?\s+(?:test|check)|node\s+--test|playwright\s+test|phpunit|rspec)\b/i;
const TYPE_RUN = /\b(tsc|vue-tsc|mypy|pyright|go\s+vet|cargo\s+(?:check|clippy)|typecheck|type-check)\b/i;

/**
 * @param {string} root
 * @param {Array<{rel:string}>} files
 * @param {object} evidence - auditEvidence() result
 * @param {object} history - readHistory() result
 */
export function auditEffectiveness(root, files, evidence, history) {
  const read = (rel, max = 300_000) => readProjectFile(root, rel, max);
  const find = (regex) => files.filter((file) => regex.test(file.rel)).map((file) => file.rel);
  const hasCode = files.some((file) => isCodeFile(file.rel));
  const packageJson = parseJson(read('package.json', 200_000));
  const scripts = packageJson?.scripts && typeof packageJson.scripts === 'object' ? packageJson.scripts : {};
  const integrity = evidence.integrity ?? {};
  const ciFiles = evidence.items.ci ?? [];

  // What CI and hooks actually execute, with `npm run x` expanded (two levels).
  const ciGate = expandScripts(integrity.ciCommands ?? [], scripts);
  const hookGate = expandScripts(integrity.hookCommands ?? [], scripts);
  const ciText = ciFiles.slice(0, 30).map((rel) => read(rel, 300_000) ?? '').join('\n');
  const readmeText = ['README.md', 'CONTRIBUTING.md']
    .flatMap((rel) => (files.some((file) => file.rel.toLowerCase() === rel.toLowerCase()) ? [read(rel, 400_000) ?? ''] : []))
    .join('\n');

  const tests = unique([
    ...find(/(^|\/)(tests?|__tests__|spec)\//i),
    ...find(/\.(test|spec)\.[a-z0-9]+$/i),
    ...find(/(^|\/)test_[^/]+\.py$/i),
    ...find(/_test\.(go|py|rs)$/i),
    ...find(/(^|\/)[A-Za-z0-9]+Test\.(java|kt|cs)$/),
  ]);
  const lintConfigs = unique([
    ...find(/^\.editorconfig$/i),
    ...find(/^\.prettierrc(\.|$)/i),
    ...find(/^prettier\.config\./i),
    ...find(/^(eslint\.config\.|\.eslintrc)/i),
    ...find(/^(biome\.jsonc?|\.stylelintrc)/i),
    ...find(/^(ruff\.toml|\.ruff\.toml|\.flake8|\.pylintrc)$/i),
    ...find(/^(\.golangci\.ya?ml|rustfmt\.toml)$/i),
  ]);
  const realLinters = lintConfigs.filter((rel) => !/(^|\/)\.editorconfig$/i.test(rel));
  const lintInScripts = Object.values(scripts).some((body) => LINT_RUN.test(String(body)));
  const enforcedLint = [...ciGate, ...hookGate].some((line) => LINT_RUN.test(line));
  const lintChoice = realLinters[0] ?? lintConfigs[0] ?? null;
  const lintStatus =
    realLinters.length === 0 && !lintInScripts ? (lintConfigs.length === 0 ? 'fail' : 'warn') : enforcedLint ? 'pass' : 'warn';
  const enforcedTests = ciGate.some((line) => TEST_RUN.test(line));
  const ciTriggered = /(^|\n)\s*["']?on["']?\s*:/i.test(ciText) || /\b(pull_request|merge_request|workflow_dispatch|rules:|only:)/i.test(ciText) || /(^|\n)\s*push\s*:/i.test(ciText);
  const hasCron = /schedule\s*:/i.test(ciText);
  const typeConfigured =
    files.some((file) => /(^|\/)(tsconfig(\.[^/]+)?\.json|mypy\.ini|pyrightconfig\.json)$/i.test(file.rel)) ||
    Object.values(scripts).some((body) => TYPE_RUN.test(String(body)));
  const typeEnforced = [...ciGate, ...hookGate].some((line) => TYPE_RUN.test(line));
  const hasPreCommit = evidence.counts.hooks > 0 && integrity.hookRunsCheck === true;
  const lockfiles = unique([
    ...find(/^(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/i),
    ...find(/^(poetry\.lock|uv\.lock|Pipfile\.lock|pdm\.lock)$/i),
    ...find(/^(go\.sum|Cargo\.lock|composer\.lock|Gemfile\.lock|pubspec\.lock)$/i),
  ]);
  const toolchain = unique([
    ...find(/^(\.nvmrc|\.node-version|\.python-version|\.tool-versions|global\.json|rust-toolchain(\.toml)?)$/i),
    ...(packageJson?.engines ? ['package.json#engines'] : []),
    ...(packageJson?.packageManager ? ['package.json#packageManager'] : []),
  ]);
  const hasSetupDocs =
    /(npm (install|ci)|pnpm (install|i)\b|yarn( install)?\b|pip install|poetry install|uv sync|go mod download|cargo build|make (setup|install|bootstrap)|quick ?start|getting started|installation)/i.test(readmeText) ||
    files.some((file) => /(^|\/)devcontainer\.json$/i.test(file.rel));
  const maintenance =
    unique([...find(/^\.github\/dependabot\.ya?ml$/i), ...find(/^(renovate\.json5?|\.renovaterc(\.json)?)$/i)]).length > 0 || hasCron;
  const release =
    find(/^\.github\/workflows\/.*(release|publish|deploy).*\.ya?ml$/i).length > 0 ||
    files.some((file) => /(^|\/)(\.releaserc|release-please|\.changeset)/i.test(file.rel)) ||
    Boolean(scripts.release || scripts.publish);
  const oneCommand = Object.keys(scripts).filter((name) => /^(test|check|verify|lint|ci)$/i.test(name));

  const checks = [];
  const add = (id, label, status, options) => checks.push({ ...check(id, label, status, options), kind: options.kind ?? 'harness' });

  add('eff.consistency.lint', 'Formatting/lint rules are configured and enforced', lintStatus, {
    weight: 1.5,
    detail:
      lintStatus === 'fail'
        ? 'no formatter/linter config'
        : realLinters.length === 0 && !lintInScripts
          ? 'only .editorconfig; no linter'
          : enforcedLint
            ? `${lintChoice ?? 'linter'} runs in CI or a hook`
            : `${lintChoice ?? 'linter'} is configured but no CI step or hook runs it`,
    source: 'content',
  });
  add('eff.consistency.conventions', 'Coding conventions are written down', evidence.counts.rules > 0 ? 'pass' : 'warn', {
    weight: 1,
    detail: evidence.counts.rules > 0 ? `${evidence.counts.rules} rules file(s)` : 'conventions live only in reviewers’ heads',
    source: 'files',
  });
  add('eff.error.tests', 'Automated tests exist', !hasCode ? 'na' : tests.length > 0 ? 'pass' : 'fail', {
    weight: 2,
    mandatory: hasCode,
    detail: !hasCode ? 'no application code' : tests.length > 0 ? `${tests.length} test path(s)` : 'no test files or test directory',
    source: 'files',
  });
  add('eff.error.tests-ci', 'CI runs the test suite', ciFiles.length === 0 ? 'na' : enforcedTests ? 'pass' : 'fail', {
    weight: 1.5,
    detail: ciFiles.length === 0 ? 'no CI configured' : enforcedTests ? 'a CI step executes the tests' : 'CI exists but no step executes tests',
    source: 'content',
  });
  add('eff.error.typecheck', 'Static type or vet checks run', typeEnforced ? 'pass' : typeConfigured ? 'warn' : 'fail', {
    weight: 1,
    detail: typeEnforced ? 'type check runs in CI or a hook' : typeConfigured ? 'configured (tsconfig/mypy/script) but never run by CI or a hook' : 'no type or vet check',
    source: 'content',
  });
  add('eff.error.pre-commit', 'A pre-commit guard blocks bad changes', hasPreCommit ? 'pass' : evidence.counts.hooks > 0 ? 'warn' : 'fail', {
    weight: 1.5,
    detail: hasPreCommit ? 'hook runs lint/test/format' : evidence.counts.hooks > 0 ? 'hook exists but executes no check' : 'no hook guard',
    source: 'content',
  });
  add('eff.repeat.script', 'One command runs the checks', oneCommand.length > 0 ? 'pass' : 'warn', {
    weight: 1,
    detail: oneCommand.join(', ') || 'no test/check script',
    source: 'files',
  });
  add('eff.repeat.lockfile', 'Dependencies are locked', lockfiles.length > 0 ? 'pass' : 'fail', {
    weight: HYGIENE,
    kind: 'hygiene',
    detail: lockfiles[0] ?? 'no lockfile',
    source: 'files',
  });
  add('eff.repeat.toolchain', 'The toolchain version is pinned', toolchain.length > 0 ? 'pass' : 'warn', {
    weight: HYGIENE,
    kind: 'hygiene',
    detail: toolchain.slice(0, 2).join(', ') || 'no .nvmrc / engines / tool-versions',
    source: 'files',
  });
  add('eff.repeat.setup', 'A fresh checkout is documented or scripted', hasSetupDocs ? 'pass' : 'fail', {
    weight: HYGIENE,
    kind: 'hygiene',
    detail: hasSetupDocs ? 'setup instructions or devcontainer found' : 'no install/setup guidance',
    source: 'content',
  });
  add('eff.auto.ci-trigger', 'CI runs automatically', ciFiles.length === 0 ? 'na' : ciTriggered ? 'pass' : 'warn', {
    weight: 1.5,
    detail: ciFiles.length === 0 ? 'no CI' : ciTriggered ? 'push/PR trigger found' : 'CI has no recognizable trigger',
    source: 'content',
  });
  add('eff.auto.maintenance', 'Dependency and scheduled maintenance is automated', maintenance ? 'pass' : 'warn', {
    weight: HYGIENE,
    kind: 'hygiene',
    detail: maintenance ? 'dependabot/renovate/cron found' : 'no dependency automation',
    source: 'files',
  });
  add('eff.auto.release', 'Release or deploy is automated', release ? 'pass' : 'na', {
    weight: HYGIENE,
    kind: 'hygiene',
    detail: release ? 'release/publish automation found' : 'no release automation (not every project needs it)',
    source: 'files',
  });

  const evolution = auditHistory(history ?? { available: false, reason: 'history not read', commits: [] });
  for (const item of evolution.checks) checks.push({ ...item, kind: 'harness' });

  const summary = scoreChecks(checks);
  const groupScores = {};
  for (const [name, ids] of Object.entries(GROUPS)) {
    groupScores[name] = scoreChecks(checks.filter((item) => ids.includes(item.id))).score;
  }

  return {
    score: summary.score ?? 0,
    checks,
    summary,
    groupScores,
    history: { available: evolution.available, reason: evolution.reason ?? null, facts: evolution.facts },
    flags: evolution.flags ?? [],
    facts: {
      hasCode,
      tests: tests.length,
      lintConfigs: lintConfigs.length,
      enforcedLint,
      enforcedTests,
      typeEnforced,
      ciTriggered,
      lockfiles: lockfiles.length,
      toolchain: toolchain.length,
      hasSetupDocs,
      maintenance,
      release,
      hooks: evidence.counts.hooks,
    },
  };
}

/** Commands plus the bodies of package scripts they invoke (two levels deep). */
function expandScripts(lines, scripts) {
  const out = [...lines];
  let frontier = lines;
  for (let depth = 0; depth < 2; depth += 1) {
    const next = [];
    for (const ref of extractCommandRefs(frontier.join('\n'))) {
      if (ref.kind !== 'script') continue;
      const body = scripts[ref.name];
      if (typeof body === 'string') next.push(...body.split(/\s*&&\s*|\s*;\s*/));
    }
    out.push(...next);
    frontier = next;
    if (next.length === 0) break;
  }
  return out;
}

function unique(list) {
  return [...new Set(list.filter(Boolean))].sort();
}

function parseJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
