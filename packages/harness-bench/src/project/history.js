/**
 * Tier-3 history: read the project's git log to see *when* the harness
 * appeared, whether it kept evolving, who maintained it, and whether the way
 * code was committed changed after it landed.
 *
 * Everything here is observational. A before/after difference is a
 * quasi-experiment on one repository, not proof of causation; the report says
 * so. When the harness is adopted at the very start there is no "before" side,
 * and the comparison checks fall back to absolute thresholds instead of
 * penalising the team for adopting early.
 */
import { execFileSync } from 'node:child_process';
import { check } from '../metrics/checks.js';
import { isCodeFile } from './walk.js';

const MAX_COMMITS = 5000;
const MIN_COMMITS = 10;
const MIN_SIDE = 8;

const AI_HARNESS = [
  /(^|\/)AGENTS\.md$/i,
  /(^|\/)CLAUDE\.md$/i,
  /(^|\/)GEMINI\.md$/i,
  /^\.(cursorrules|windsurfrules|clinerules)$/i,
  /^\.github\/copilot-instructions\.md$/i,
  /^\.(claude|cursor|codex|agents|dsh)\//i,
  /(^|\/)SKILL\.md$/i,
  /(^|\/)(agents|subagents|agent-presets)\/[^/]+\.(md|ya?ml|json)$/i,
];
const GUARDS = [
  /^\.husky\//i,
  /^\.githooks\//i,
  /^\.pre-commit-config\.ya?ml$/i,
  /^\.?lefthook\.ya?ml$/i,
  /^\.github\/workflows\//i,
  /^\.gitlab-ci\.ya?ml$/i,
  /^Jenkinsfile$/i,
  /^\.circleci\//i,
];
const TEST_PATH = /(^|\/)(tests?|__tests__|spec|e2e)\/|\.(test|spec)\.[a-z0-9]+$|(^|\/)test_[^/]+\.py$|_test\.(go|py|rs)$|Test\.(java|kt|cs)$/i;
const FIX_SUBJECT = /^(fix|hotfix|revert|bugfix)\b|^revert\s|\b(fix(es|ed)?|bug|hotfix|revert(s|ed)?|oops|typo)\b/i;
const AGENT_TRAILER = /co-authored-by:[^\n]*(claude|anthropic|copilot|cursor|codex|openai|gemini|devin|aider|codebuddy|deepseek|openhands|windsurf|cline)|generated with \[?(claude|codex|cursor|copilot|aider)/i;

export const isAiHarnessPath = (rel) => AI_HARNESS.some((pattern) => pattern.test(rel));
export const isGuardPath = (rel) => GUARDS.some((pattern) => pattern.test(rel));
export const isTestPath = (rel) => TEST_PATH.test(rel);
const isCodePath = (rel) => isCodeFile(rel) && !isTestPath(rel) && !isAiHarnessPath(rel) && !isGuardPath(rel);

function git(root, args, maxBuffer = 64 * 1024 * 1024) {
  return execFileSync('git', ['-C', root, '-c', 'core.quotepath=off', ...args], {
    encoding: 'utf8',
    maxBuffer,
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
  });
}

/**
 * Read commit history limited to the project directory.
 * @returns {{available:boolean, reason?:string, shallow?:boolean, truncated?:boolean, commits:Array}}
 */
export function readHistory(root) {
  try {
    if (git(root, ['rev-parse', '--is-inside-work-tree']).trim() !== 'true') {
      return { available: false, reason: 'not a git work tree', commits: [] };
    }
  } catch {
    return { available: false, reason: 'no git repository (or git is not installed)', commits: [] };
  }
  let shallow = false;
  try {
    shallow = git(root, ['rev-parse', '--is-shallow-repository']).trim() === 'true';
  } catch {
    /* old git: assume complete */
  }
  let raw;
  try {
    raw = git(root, [
      'log',
      '--no-merges',
      '--relative',
      `--max-count=${MAX_COMMITS + 1}`,
      '--name-only',
      '--format=%x1e%H%x1f%at%x1f%aN%x1f%aE%x1f%s%x1f%b%x1d',
      '--',
      '.',
    ]);
  } catch (error) {
    return { available: false, reason: `git log failed: ${error.message.split('\n')[0]}`, commits: [] };
  }
  const commits = [];
  for (const chunk of raw.split('\x1e')) {
    if (!chunk.trim()) continue;
    const end = chunk.indexOf('\x1d');
    if (end < 0) continue;
    const [hash, at, author, email, subject, body] = chunk.slice(0, end).split('\x1f');
    const files = chunk
      .slice(end + 1)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    commits.push({
      hash,
      at: Number(at) * 1000,
      author: author ?? '',
      who: (email || author || '').toLowerCase(),
      subject: subject ?? '',
      body: body ?? '',
      files,
    });
  }
  const truncated = commits.length > MAX_COMMITS;
  if (truncated) commits.length = MAX_COMMITS;
  commits.reverse();
  return { available: true, shallow, truncated, commits };
}

function side(commits) {
  const codeCommits = commits.filter((commit) => commit.files.some(isCodePath));
  const withTests = codeCommits.filter((commit) => commit.files.some(isTestPath));
  const fixes = commits.filter((commit) => FIX_SUBJECT.test(commit.subject));
  return {
    commits: commits.length,
    codeCommits: codeCommits.length,
    fixRatio: commits.length > 0 ? round(fixes.length / commits.length) : null,
    testCoChange: codeCommits.length > 0 ? round(withTests.length / codeCommits.length) : null,
  };
}

const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const round = (value) => Math.round(value * 1000) / 1000;
const pct = (value) => (value === null ? '—' : `${Math.round(value * 100)}%`);

/**
 * Score the history. Returns checks in the `eff.evolution.*` group plus facts.
 */
export function auditHistory(history) {
  const ids = {
    adoption: 'eff.evolution.adoption',
    maintained: 'eff.evolution.maintained',
    team: 'eff.evolution.team',
    agents: 'eff.evolution.agent-commits',
    fixes: 'eff.evolution.fix-rate',
    tests: 'eff.evolution.test-cochange',
  };
  const labels = {
    adoption: 'Agent harness was in place while the code was written',
    maintained: 'Harness kept evolving after it was added',
    team: 'More than one member maintains the harness',
    agents: 'Commits record agent-assisted work',
    fixes: 'Fix/revert rate did not rise after adoption',
    tests: 'Code changes carry tests once the harness exists',
  };
  const weights = { adoption: 2, maintained: 1.5, team: 1, agents: 0.5, fixes: 1, tests: 1.5 };
  const naAll = (reason) =>
    Object.keys(ids).map((key) => check(ids[key], labels[key], 'na', { weight: weights[key], detail: reason, source: 'git' }));

  if (!history.available) {
    return { available: false, reason: history.reason, checks: naAll(history.reason), facts: null, flags: [`No git history: ${history.reason}; effectiveness falls back to static artifacts only`] };
  }
  const commits = history.commits;
  const flags = [];
  if (history.shallow) flags.push('Shallow clone: history is incomplete, so adoption timing may be wrong');
  if (history.truncated) flags.push(`History capped at the newest ${MAX_COMMITS} commits`);
  if (commits.length < MIN_COMMITS) {
    const reason = `only ${commits.length} commit(s); need ${MIN_COMMITS}+ to read a trend`;
    flags.push(`Too little git history to judge evolution (${reason})`);
    return { available: true, reason, checks: naAll(reason), facts: { commits: commits.length }, flags };
  }

  const authors = new Set(commits.map((commit) => commit.who));
  const adoptionIndex = commits.findIndex((commit) => commit.files.some(isAiHarnessPath));
  const harnessCommits = commits.filter((commit) => commit.files.some((rel) => isAiHarnessPath(rel) || isGuardPath(rel)));
  const harnessAuthors = new Set(harnessCommits.map((commit) => commit.who));
  const agentCommits = commits.filter((commit) => AGENT_TRAILER.test(`${commit.subject}\n${commit.body}`));
  const firstAdded = {};
  for (const commit of commits) {
    for (const rel of commit.files) {
      if ((isAiHarnessPath(rel) || isGuardPath(rel)) && !(rel in firstAdded)) firstAdded[rel] = commit.at;
    }
  }

  const checks = [];
  const codeCommitsAll = commits.filter((commit) => commit.files.some(isCodePath));

  // 1. Adoption timing: share of code commits made with the harness present.
  let shareAfter = null;
  if (adoptionIndex < 0) {
    checks.push(check(ids.adoption, labels.adoption, 'fail', { weight: weights.adoption, detail: 'no rules/skills/agents file ever committed', source: 'git' }));
  } else {
    const adoptedAt = commits[adoptionIndex].at;
    const codeAfter = codeCommitsAll.filter((commit) => commit.at >= adoptedAt).length;
    shareAfter = codeCommitsAll.length > 0 ? codeAfter / codeCommitsAll.length : 0;
    const status = shareAfter >= 0.5 ? 'pass' : shareAfter >= 0.2 ? 'warn' : 'fail';
    checks.push(
      check(ids.adoption, labels.adoption, status, {
        weight: weights.adoption,
        detail: `added ${day(adoptedAt)} (commit ${adoptionIndex + 1}/${commits.length}); ${pct(shareAfter)} of code commits came after${status === 'fail' ? ' — bolted on at the end' : ''}`,
        source: 'git',
      }),
    );
  }

  // 2. Maintenance: follow-up commits to harness files on more than one day.
  const followUps = harnessCommits.slice(1);
  const followDays = new Set(followUps.map((commit) => day(commit.at)));
  const maintainedStatus = followUps.length >= 3 && followDays.size >= 2 ? 'pass' : followUps.length >= 1 ? 'warn' : 'fail';
  checks.push(
    check(ids.maintained, labels.maintained, harnessCommits.length === 0 ? 'fail' : maintainedStatus, {
      weight: weights.maintained,
      detail:
        harnessCommits.length === 0
          ? 'no harness file in history'
          : `${harnessCommits.length} commit(s) touch harness files; ${followUps.length} follow-up(s) on ${followDays.size} day(s)`,
      source: 'git',
    }),
  );

  // 3. Team ownership.
  checks.push(
    check(ids.team, labels.team, authors.size < 2 ? 'na' : harnessAuthors.size >= 2 ? 'pass' : harnessAuthors.size === 1 ? 'warn' : 'fail', {
      weight: weights.team,
      detail: authors.size < 2 ? 'single-author repository' : `${harnessAuthors.size} of ${authors.size} author(s) changed harness files`,
      source: 'git',
    }),
  );

  // 4. Agent-assisted commits (optional signal; absence is only a warning).
  const agentShare = agentCommits.length / commits.length;
  checks.push(
    check(ids.agents, labels.agents, agentShare >= 0.05 ? 'pass' : 'warn', {
      weight: weights.agents,
      detail: `${agentCommits.length}/${commits.length} commit(s) carry an agent co-author trailer`,
      source: 'git',
    }),
  );

  // 5–6. Before/after comparison around the adoption commit.
  const adoptedAt = adoptionIndex >= 0 ? commits[adoptionIndex].at : null;
  const before = side(adoptedAt === null ? commits : commits.filter((commit) => commit.at < adoptedAt));
  const after = side(adoptedAt === null ? [] : commits.filter((commit) => commit.at >= adoptedAt));
  const comparable = before.commits >= MIN_SIDE && after.commits >= MIN_SIDE;

  if (adoptedAt === null) {
    checks.push(check(ids.fixes, labels.fixes, 'na', { weight: weights.fixes, detail: 'no adoption point', source: 'git' }));
  } else if (!comparable) {
    checks.push(
      check(ids.fixes, labels.fixes, 'na', {
        weight: weights.fixes,
        detail: `not comparable: ${before.commits} commit(s) before, ${after.commits} after (need ${MIN_SIDE}+ each)`,
        source: 'git',
      }),
    );
  } else {
    const delta = after.fixRatio - before.fixRatio;
    checks.push(
      check(ids.fixes, labels.fixes, delta <= 0.02 ? 'pass' : delta <= 0.1 ? 'warn' : 'fail', {
        weight: weights.fixes,
        detail: `fix/revert commits ${pct(before.fixRatio)} before → ${pct(after.fixRatio)} after`,
        source: 'git',
      }),
    );
  }

  if (adoptedAt === null || after.codeCommits === 0) {
    checks.push(check(ids.tests, labels.tests, adoptedAt === null ? 'fail' : 'na', { weight: weights.tests, detail: adoptedAt === null ? 'no harness, nothing to compare' : 'no code commits after adoption', source: 'git' }));
  } else if (before.codeCommits >= MIN_SIDE && after.codeCommits >= MIN_SIDE) {
    const ok = after.testCoChange >= before.testCoChange && after.testCoChange >= 0.2;
    const near = after.testCoChange >= before.testCoChange * 0.8;
    checks.push(
      check(ids.tests, labels.tests, ok ? 'pass' : near ? 'warn' : 'fail', {
        weight: weights.tests,
        detail: `code commits with tests ${pct(before.testCoChange)} before → ${pct(after.testCoChange)} after`,
        source: 'git',
      }),
    );
  } else {
    const ratio = after.testCoChange;
    checks.push(
      check(ids.tests, labels.tests, ratio >= 0.3 ? 'pass' : ratio >= 0.1 ? 'warn' : 'fail', {
        weight: weights.tests,
        detail: `${pct(ratio)} of ${after.codeCommits} code commit(s) since adoption also touch tests (no comparable before side)`,
        source: 'git',
      }),
    );
  }

  return {
    available: true,
    checks,
    flags,
    facts: {
      commits: commits.length,
      authors: authors.size,
      firstCommit: day(commits[0].at),
      lastCommit: day(commits[commits.length - 1].at),
      adoptedAt: adoptedAt === null ? null : day(adoptedAt),
      adoptionIndex: adoptionIndex < 0 ? null : adoptionIndex + 1,
      codeShareAfterAdoption: shareAfter === null ? null : round(shareAfter),
      harnessCommits: harnessCommits.length,
      harnessAuthors: harnessAuthors.size,
      agentCommits: agentCommits.length,
      before,
      after,
      shallow: Boolean(history.shallow),
      firstAdded: Object.fromEntries(
        Object.entries(firstAdded)
          .sort((a, b) => a[1] - b[1])
          .slice(0, 30)
          .map(([rel, at]) => [rel, day(at)]),
      ),
    },
  };
}
