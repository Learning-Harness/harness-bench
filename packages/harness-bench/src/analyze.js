/**
 * Turns a normalized run into a scoreable one: classifies every tool call,
 * derives skill/plugin occurrences, and estimates cost from the price table.
 */
import { priceFor } from './config.js';
import { classify, pluginNameFromCall, skillNameFrom } from './taxonomy.js';
import { round } from './util.js';

export function enrichRun(run, config) {
  for (const call of run.calls) {
    const { category, owner } = classify(call.name, config.taxonomy);
    call.category = category;
    call.owner = call.loggedOwner ?? owner;
    if (category === 'skill') {
      const name = skillNameFrom(call.args);
      if (name) call.skill = name;
    }
  }

  const skillKeys = new Set(run.skills.map((skill) => `${skill.name}@${skill.callId ?? ''}`));
  for (const call of run.calls) {
    if (call.category !== 'skill' || !call.skill) continue;
    const key = `${call.skill}@${call.id}`;
    if (skillKeys.has(key)) continue;
    skillKeys.add(key);
    run.skills.push({ name: call.skill, at: call.at, callId: call.id });
  }

  const pluginKeys = new Set(run.plugins.map((plugin) => `${plugin.name}@${plugin.callId ?? ''}`));
  for (const call of run.calls) {
    if (!['plugin', 'mcp', 'subagent'].includes(call.category)) continue;
    const name = pluginNameFromCall(call.name, call.owner);
    const key = `${name}@${call.id}`;
    if (pluginKeys.has(key)) continue;
    pluginKeys.add(key);
    run.plugins.push({ name, kind: call.category, at: call.at, callId: call.id });
  }

  const price = priceFor(config.prices, run.harness.model);
  const usage = run.totals.usage;
  const cost =
    (usage.input * (price.input ?? 0) +
      usage.cacheRead * (price.cacheRead ?? 0) +
      usage.cacheWrite * (price.cacheWrite ?? 0) +
      usage.output * (price.output ?? 0)) /
    1_000_000;
  run.totals.costUsd = round(cost, 6);
  run.totals.priceSource = config.prices?.[run.harness.model] ? 'model' : 'wildcard';
  return run;
}
