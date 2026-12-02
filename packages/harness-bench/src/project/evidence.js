/**
 * Harness Evidence: does the project actually contain a harness?
 *
 * Six categories, mirroring the review table:
 *   Rules, Skills, Agents, Hooks, Workflows, Context.
 * Each category asks whether the artifact is present and whether it is real:
 * substantive rather than a stub or a copy, and (for rules, hooks and CI)
 * pointing at commands and paths that exist in this repository. See
 * integrity.js for the substance and grounding rules.
 */
import { check, scoreChecks } from '../metrics/checks.js';
import { CHECK_COMMAND, commandIndex, executableLines, extractCommandRefs, grounding, parseArtifact, resolveCommands, substance } from './integrity.js';
import { readProjectFile } from './walk.js';

const CATEGORY_WEIGHTS = {
  rules: 1,
  skills: 1.2,
  agents: 1,
  hooks: 1.2,
  workflows: 1.2,
  context: 1,
};

export function auditEvidence(root, files) {
  const read = (rel, max = 400_000) => readProjectFile(root, rel, max);
  const find = (regex) => files.filter((file) => regex.test(file.rel)).map((file) => file.rel);

  const rules = unique([
    ...find(/(^|\/)AGENTS\.md$/i),
    ...find(/^CLAUDE\.md$/i),
    ...find(/^GEMINI\.md$/i),
    ...find(/^\.cursorrules$/i),
    ...find(/^\.windsurfrules$/i),
    ...find(/^\.clinerules$/i),
    ...find(/^\.github\/copilot-instructions\.md$/i),
    ...find(/^\.cursor\/rules\/.*\.(md|mdc)$/i),
    ...find(/^\.claude\/rules\//i),
    ...find(/^\.codex\/.*\.md$/i),
  ]);

  const skills = unique([
    ...find(/(^|\/)SKILL\.md$/i),
    ...find(/(^|\/)skills\/[^/]+\/skill\.(md|ya?ml)$/i),
  ]);

  const agents = unique([
    ...find(/^\.claude\/agents\/.*\.md$/i),
    ...find(/^\.cursor\/agents\//i),
    ...find(/(^|\/)(agents|subagents|agent-presets)\/[^/]+\.(md|ya?ml|json)$/i),
    ...find(/^\.agents\/agents\//i),
    ...find(/^\.dsh\/agents\//i),
  ]);

  const hookFiles = unique([
    ...find(/^\.husky\/(?!_\/)/i),
    ...find(/^\.githooks\//i),
    ...find(/^(\.pre-commit-config\.ya?ml)$/i),
    ...find(/^(lefthook|\.lefthook)\.ya?ml$/i),
    ...find(/(^|\/)pre-commit$/i),
  ]);
  const settingsHooks = find(/^\.claude\/settings(\.local)?\.json$/i).filter((rel) =>
    /["']hooks["']\s*:/.test(read(rel, 200_000) ?? ''),
  );
  const hooks = unique([...hookFiles, ...settingsHooks]);

  const ciFiles = unique([
    ...find(/^\.github\/workflows\/.*\.ya?ml$/i),
    ...find(/^\.gitlab-ci\.ya?ml$/i),
    ...find(/^Jenkinsfile$/i),
    ...find(/^\.circleci\/config\.ya?ml$/i),
    ...find(/^\.drone\.ya?ml$/i),
    ...find(/^bitbucket-pipelines\.yml$/i),
    ...find(/^azure-pipelines\.ya?ml$/i),
  ]);
  const localWorkflows = unique([
    ...find(/(^|\/)Makefile$/),
    ...find(/(^|\/)justfile$/i),
    ...find(/(^|\/)Taskfile\.ya?ml$/i),
    ...find(/^\.agents\/workflows\//i),
  ]);
  const workflows = unique([...ciFiles, ...localWorkflows]);

  const readme = find(/^README\.md$/i)[0] ?? null;
  const readmeText = readme ? read(readme, 400_000) ?? '' : '';
  const docs = unique([
    ...find(/^docs\/.*\.md$/i),
    ...find(/(^|\/)(ARCHITECTURE|CONTEXT|DESIGN|CONTRIBUTING|DEVELOPMENT)\.md$/i),
    ...find(/(^|\/)docs\/(adr|rfcs|decisions)\//i),
    ...find(/^\.agents\/notes\//i),
    ...find(/^memory-bank\//i),
  ]);
  const contextItems = unique([...(readme ? [readme] : []), ...docs]);

  const index = commandIndex(files, read);

  // Rules: real guidance (body text, not headings) that points at this repo.
  const ruleText = rules.slice(0, 15).map((rel) => read(rel, 200_000) ?? '').join('\n\n');
  const ruleChars = rules.slice(0, 15).reduce((sum, rel) => sum + parseArtifact(read(rel, 200_000) ?? '').chars, 0);
  const ruleGrounding = grounding(ruleText, files, index);

  // Skills / agents: substantive, non-duplicated definitions only.
  const skillDocs = skills.filter((rel) => /\.md$/i.test(rel));
  const skillOther = skills.filter((rel) => !/\.md$/i.test(rel));
  const skillDocSubstance = substance(skillDocs, read, { minChars: 200, needsMeta: ['description'] });
  const skillOtherSubstance = substance(skillOther, read, { minChars: 200 });
  const realSkills = [...skillDocSubstance.substantive, ...skillOtherSubstance.substantive];
  const skillStubs = [...skillDocSubstance.stubs, ...skillOtherSubstance.stubs];
  const skillDupes = [...skillDocSubstance.duplicates, ...skillOtherSubstance.duplicates];
  const agentSubstance = substance(agents, read, { minChars: 150 });

  // Hooks: executable lines that run a real gate, calling scripts that exist.
  let hookExec = hookFiles
    .filter((rel) => !/\.pre-commit-config\.ya?ml$/i.test(rel))
    .slice(0, 20)
    .flatMap((rel) => (/\.ya?ml$/i.test(rel) ? yamlRunCommands(read(rel, 200_000)) : executableLines(read(rel, 200_000) ?? '')));
  const preCommitIds = hookFiles
    .filter((rel) => /\.pre-commit-config\.ya?ml$/i.test(rel))
    .flatMap((rel) => [...(read(rel, 200_000) ?? '').matchAll(/-\s*id:\s*([\w.-]+)/g)].map((match) => match[1]));
  for (const rel of settingsHooks) hookExec = hookExec.concat(settingsHookCommands(read(rel, 200_000)));
  const hookRunsCheck = preCommitIds.length > 0 || hookExec.some((line) => CHECK_COMMAND.test(line));
  const hookRefs = resolveCommands(extractCommandRefs(hookExec.join('\n')), index);

  // CI: pipelines that execute a real gate, calling scripts that exist.
  const ciText = ciFiles.slice(0, 30).map((rel) => read(rel, 300_000) ?? '').join('\n');
  const ciRunLines = yamlRunCommands(ciText);
  const ciRunsCheck = ciRunLines.some((line) => CHECK_COMMAND.test(line));
  const ciRefs = resolveCommands(extractCommandRefs(ciRunLines.join('\n')), index);
  const hasTestScript = [...index.scripts].some((name) => /^(test|check|lint|typecheck|build|verify)/i.test(name));

  const categories = [];
  categories.push(
    category('rules', 'Rules', rules, [
      check('evidence.rules.present', 'Project rules file is present', rules.length > 0 ? 'pass' : 'fail', {
        weight: 1,
        detail: rules.length > 0 ? `${rules.length} rule file(s)` : 'no AGENTS.md / CLAUDE.md / Cursor rules',
      }),
      check(
        'evidence.rules.depth',
        'Rules carry real guidance, not a stub',
        rules.length === 0 ? 'na' : ruleChars >= 400 ? 'pass' : ruleChars >= 120 ? 'warn' : 'fail',
        { weight: 1, detail: `${ruleChars} chars of body text across ${rules.length} file(s) (headings and blank lines excluded)`, source: 'content' },
      ),
      check('evidence.rules.grounded', 'Rules point at real commands and paths in this repo', rules.length === 0 ? 'na' : ruleGrounding.status, {
        weight: 1,
        detail: ruleGrounding.detail,
        source: 'content',
      }),
    ]),
  );
  categories.push(
    category('skills', 'Skills', skills, [
      check('evidence.skills.present', 'At least one reusable skill is defined', skills.length > 0 ? 'pass' : 'fail', {
        weight: 1,
        detail: skills.length > 0 ? `${skills.length} skill path(s)` : 'no SKILL.md / skills directory',
      }),
      check(
        'evidence.skills.depth',
        'Skills are substantive (description + real instructions), not stubs or copies',
        skills.length === 0 ? 'na' : realSkills.length >= 3 ? 'pass' : realSkills.length >= 1 ? 'warn' : 'fail',
        {
          weight: 1.5,
          detail: `${realSkills.length} substantive, ${skillStubs.length} stub(s), ${skillDupes.length} duplicate(s)${skillStubs.length ? `; stubs: ${skillStubs.slice(0, 3).join(', ')}` : ''}`,
          source: 'content',
        },
      ),
    ]),
  );
  categories.push(
    category('agents', 'Agents', agents, [
      check('evidence.agents.present', 'A subagent or agent definition exists', agents.length > 0 ? 'pass' : 'fail', {
        weight: 1,
        detail: agents.length > 0 ? `${agents.length} agent file(s)` : 'no agents/ or .claude/agents/',
      }),
      check(
        'evidence.agents.depth',
        'Agent roles are substantive and distinct',
        agents.length === 0 ? 'na' : agentSubstance.substantive.length >= 2 ? 'pass' : agentSubstance.substantive.length === 1 ? 'warn' : 'fail',
        {
          weight: 1.5,
          detail: `${agentSubstance.substantive.length} substantive, ${agentSubstance.stubs.length} stub(s), ${agentSubstance.duplicates.length} duplicate(s)`,
          source: 'content',
        },
      ),
    ]),
  );
  categories.push(
    category('hooks', 'Hooks', hooks, [
      check('evidence.hooks.present', 'A hook or git-side guard is configured', hooks.length > 0 ? 'pass' : 'fail', {
        weight: 1,
        detail: hooks.length > 0 ? hooks.slice(0, 3).join(', ') : 'no husky / pre-commit / settings hooks',
      }),
      check(
        'evidence.hooks.wired',
        'The hook runs a real check that exists',
        hooks.length === 0 ? 'na' : !hookRunsCheck ? 'fail' : hookRefs.missing.length > 0 ? 'warn' : 'pass',
        {
          weight: 1.5,
          detail:
            hooks.length === 0
              ? 'no hook to inspect'
              : !hookRunsCheck
                ? 'hook executes no lint/test/format/typecheck command'
                : hookRefs.missing.length > 0
                  ? `hook calls missing script(s): ${hookRefs.missing.map((ref) => ref.raw).join(', ')}`
                  : 'hook invokes a real gate',
          source: 'content',
        },
      ),
    ]),
  );
  categories.push(
    category('workflows', 'Workflows', workflows, [
      check('evidence.workflows.present', 'CI or a task runner is defined', workflows.length > 0 ? 'pass' : 'fail', {
        weight: 1,
        detail: workflows.length > 0 ? workflows.slice(0, 3).join(', ') : 'no CI, Makefile, justfile, or Taskfile',
      }),
      check(
        'evidence.workflows.wired',
        'CI executes a real gate with scripts that exist',
        workflows.length === 0
          ? 'na'
          : ciFiles.length === 0
            ? hasTestScript
              ? 'warn'
              : 'fail'
            : !ciRunsCheck
              ? 'fail'
              : ciRefs.missing.length > 0
                ? 'warn'
                : 'pass',
        {
          weight: 1.5,
          detail:
            ciFiles.length === 0
              ? hasTestScript
                ? 'local scripts only, no CI'
                : 'no CI and no check scripts'
              : !ciRunsCheck
                ? `${ciFiles.length} pipeline(s) but none runs lint/test/typecheck`
                : ciRefs.missing.length > 0
                  ? `CI calls missing script(s): ${ciRefs.missing.map((ref) => ref.raw).join(', ')}`
                  : `${ciFiles.length} CI pipeline(s) run a real gate`,
          source: 'content',
        },
      ),
    ]),
  );
  categories.push(
    category('context', 'Context', contextItems, [
      check('evidence.context.present', 'Project context is documented', contextItems.length > 0 ? 'pass' : 'fail', {
        weight: 1,
        detail: contextItems.length > 0 ? `${contextItems.length} context file(s)` : 'no README and no docs',
      }),
      check(
        'evidence.context.depth',
        'Context covers architecture or decisions',
        contextItems.length === 0 ? 'na' : docs.length >= 3 || /(^|\/)(ARCHITECTURE|CONTEXT|adr|decisions)/i.test(docs.join('\n')) || readmeText.length >= 1500 ? 'pass' : docs.length >= 1 || readmeText.length >= 600 ? 'warn' : 'fail',
        { weight: 1, detail: `${docs.length} doc(s), README ${readmeText.length} chars` },
      ),
    ]),
  );

  for (const entry of categories) {
    entry.score = scoreChecks(entry.checks).score;
    entry.weight = CATEGORY_WEIGHTS[entry.id] ?? 1;
  }

  let weightSum = 0;
  let scoreSum = 0;
  for (const entry of categories) {
    const score = entry.score ?? 0;
    weightSum += entry.weight;
    scoreSum += score * entry.weight;
  }
  const score = weightSum > 0 ? Math.round((scoreSum / weightSum) * 10) / 10 : 0;

  return {
    score,
    categories,
    checks: categories.flatMap((entry) => entry.checks),
    counts: {
      rules: rules.length,
      skills: new Set(skills.map(skillName)).size,
      agents: agents.length,
      hooks: hooks.length,
      workflows: workflows.length,
      ci: ciFiles.length,
      context: contextItems.length,
      docs: docs.length,
      substantiveSkills: realSkills.length,
      substantiveAgents: agentSubstance.substantive.length,
    },
    integrity: {
      ruleChars,
      ruleGrounding: { total: ruleGrounding.total, resolved: ruleGrounding.resolved, missing: ruleGrounding.missing.slice(0, 20) },
      skillStubs: skillStubs.slice(0, 20),
      skillDuplicates: skillDupes.slice(0, 20),
      agentStubs: agentSubstance.stubs.slice(0, 20),
      hookRunsCheck,
      hookCommands: hookExec.slice(0, 20),
      hookMissing: hookRefs.missing.map((ref) => ref.raw),
      ciRunsCheck,
      ciCommands: ciRunLines.slice(0, 30),
      ciMissing: ciRefs.missing.map((ref) => ref.raw),
      scripts: [...index.scripts],
    },
    items: { rules, skills, agents, hooks, workflows, context: contextItems, ci: ciFiles },
  };
}

/**
 * Shell commands from YAML `run:` / `script:` / `commands:` steps, single-line,
 * block-scalar, or list form (GitHub Actions, GitLab CI, lefthook, …).
 */
export function yamlRunCommands(text) {
  const lines = (text ?? '').split(/\r?\n/);
  const out = [];
  for (let index = 0; index < lines.length; index += 1) {
    const match = /^(\s*)(?:-\s*)?(run|script|before_script|after_script|sh|command|commands)\s*:\s*(.*)$/.exec(lines[index]);
    if (!match) continue;
    const indent = match[1].length;
    const rest = match[3].trim();
    if (rest.startsWith('[')) {
      const items = rest.replace(/^\[|\]$/g, '').split(',').map((part) => part.trim().replace(/^['"]|['"]$/g, ''));
      out.push(...executableLines(items.join('\n')));
      continue;
    }
    if (rest && !/^[|>][-+]?$/.test(rest)) {
      out.push(...executableLines(rest.replace(/^['"]|['"]$/g, '')));
      continue;
    }
    const block = [];
    for (let next = index + 1; next < lines.length; next += 1) {
      const line = lines[next];
      if (line.trim() === '') continue;
      if (line.search(/\S/) <= indent) break;
      block.push(line.trim().replace(/^-\s+/, '').replace(/^['"]|['"]$/g, ''));
    }
    out.push(...executableLines(block.join('\n')));
  }
  return out;
}

/** `command` strings inside a Claude-style settings.json hooks block. */
function settingsHookCommands(text) {
  const parsed = parseJson(text);
  const out = [];
  const visit = (node) => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === 'object') {
      if (typeof node.command === 'string') out.push(node.command);
      Object.values(node).forEach(visit);
    }
  };
  visit(parsed?.hooks);
  return out;
}

function category(id, label, items, checks) {
  const ordered = [...items].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  return {
    id,
    label,
    items: ordered.slice(0, 40),
    examples: ordered.slice(0, 4),
    count: items.length,
    checks,
    score: null,
  };
}

function skillName(rel) {
  const parts = rel.split('/');
  const index = parts.findIndex((part) => part.toLowerCase() === 'skills');
  if (index >= 0 && parts[index + 1]) return parts[index + 1];
  return parts[0] ?? rel;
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
