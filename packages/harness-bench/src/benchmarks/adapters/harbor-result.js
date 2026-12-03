/**
 * Read a Harbor job directory without importing Harbor.
 *
 * Harbor writes a `JobResult` JSON document (schema_version 1) that embeds one
 * `TrialResult` per attempt. The exact filename has changed across releases and
 * older jobs keep only per-trial `result.json` files, so this reader accepts
 * both shapes and never derives a score from a missing verifier result.
 */
import fs from 'node:fs';
import path from 'node:path';

const JOB_FILES = ['results.json', 'result.json', 'job.json'];
const TRIAL_FILES = ['result.json', 'trial.json'];

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function looksLikeJob(value) {
  return value && typeof value === 'object' && Array.isArray(value.trial_results);
}

function looksLikeTrial(value) {
  return value && typeof value === 'object' && typeof value.task_name === 'string' && (value.verifier_result !== undefined || value.exception_info !== undefined);
}

/** Find `result.json` files under a job directory, bounded. */
function findTrialFiles(dir, depth = 0, out = []) {
  if (depth > 3) return out;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'agent' || entry.name === 'verifier' || entry.name === 'artifacts') {
        findTrialFiles(full, depth + 1, out);
        continue;
      }
      findTrialFiles(full, depth + 1, out);
    } else if (TRIAL_FILES.includes(entry.name)) {
      const value = readJson(full);
      if (looksLikeTrial(value)) out.push({ file: full, trial: value });
    }
  }
  return out;
}

/**
 * @param {string} jobDir
 * @returns {{jobFile:string|null, job:object|null, trials:object[], config:object|null, lock:object|null}}
 */
export function readHarborJob(jobDir) {
  let job = null;
  let jobFile = null;
  for (const name of JOB_FILES) {
    const candidate = path.join(jobDir, name);
    const value = readJson(candidate);
    if (looksLikeJob(value)) {
      job = value;
      jobFile = candidate;
      break;
    }
  }
  let trials = [];
  if (job) trials = job.trial_results;
  else trials = findTrialFiles(jobDir).map((entry) => entry.trial);
  const config = readJson(path.join(jobDir, 'config.json')) ?? job?.config ?? null;
  const lock = readJson(path.join(jobDir, 'lock.json')) ?? readJson(path.join(jobDir, 'job.lock.json')) ?? null;
  return { jobFile, job, trials, config, lock };
}

const SUCCESS_KEYS = ['resolved', 'reward', 'accuracy', 'all_pass', 'success', 'score'];
const PRIMARY_KEYS = ['reward', 'resolved', 'accuracy', 'score', 'all_pass'];

export function rewardMap(trial) {
  const rewards = trial?.verifier_result?.rewards;
  return rewards && typeof rewards === 'object' ? rewards : null;
}

function numeric(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
}

/** A trial succeeded when any official success-shaped reward is truthy. */
export function trialSucceeded(trial) {
  const rewards = rewardMap(trial);
  if (!rewards) return false;
  for (const key of SUCCESS_KEYS) {
    if (!(key in rewards)) continue;
    const value = numeric(rewards[key]);
    if (value !== null) return value >= 1;
    if (rewards[key] === true) return true;
  }
  return false;
}

export function primaryReward(trial) {
  const rewards = rewardMap(trial);
  if (!rewards) return null;
  for (const key of PRIMARY_KEYS) {
    if (key in rewards) {
      const value = numeric(rewards[key]);
      if (value !== null) return value;
    }
  }
  const first = Object.values(rewards).map(numeric).find((value) => value !== null);
  return first ?? null;
}

export function trialError(trial) {
  if (!trial?.exception_info) return null;
  const type = trial.exception_info.exception_type ?? 'Exception';
  const message = trial.exception_info.exception_message ?? '';
  return `${type}${message ? `: ${message}` : ''}`.slice(0, 500);
}

/**
 * Group trial results by task, preserving independent trials.
 * A task is `scored` when at least one trial produced a verifier reward;
 * `failed` when trials ran but none produced a valid reward; `unscored` when
 * the task appears in the job only as a planned/unrun entry.
 */
export function groupTrials(trials) {
  const groups = new Map();
  for (const trial of trials) {
    const id = String(trial?.task_name ?? '').trim();
    if (!id) continue;
    const group = groups.get(id) ?? { id, trials: [], successes: 0, rewards: [], errors: [], scoredTrials: 0 };
    group.trials.push(trial);
    if (rewardMap(trial)) {
      group.scoredTrials += 1;
      if (trialSucceeded(trial)) group.successes += 1;
      const reward = primaryReward(trial);
      if (reward !== null) group.rewards.push(reward);
    }
    const error = trialError(trial);
    if (error) group.errors.push(error);
    groups.set(id, group);
  }
  return [...groups.values()].map((group) => {
    const status = group.scoredTrials > 0 ? 'scored' : group.trials.length > 0 ? 'failed' : 'unscored';
    return {
      id: group.id,
      status,
      trials: group.trials.length,
      scoredTrials: group.scoredTrials,
      successes: group.successes,
      meanReward: group.rewards.length > 0 ? group.rewards.reduce((sum, value) => sum + value, 0) / group.rewards.length : null,
      errors: group.errors.slice(0, 5),
    };
  });
}

/** Pass@k over tasks that actually have at least k scored trials. */
export function passAtK(groups, k) {
  const eligible = groups.filter((group) => group.scoredTrials >= k);
  if (eligible.length === 0) return { value: null, eligible: 0, total: groups.length };
  const passed = eligible.filter((group) => group.successes >= 1).length;
  return { value: Math.round((passed / eligible.length) * 10000) / 100, eligible: eligible.length, total: groups.length };
}

/** Read `stats.evals` when present; it already carries Harbor's own pass@k. */
export function harborPassAtK(job, k) {
  const evals = job?.stats?.evals;
  if (!evals || typeof evals !== 'object') return null;
  for (const value of Object.values(evals)) {
    const map = value?.pass_at_k;
    if (map && typeof map === 'object' && map[k] !== undefined && Number.isFinite(Number(map[k]))) return Number(map[k]);
  }
  return null;
}
