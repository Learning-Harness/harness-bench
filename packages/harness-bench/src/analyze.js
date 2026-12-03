/**
 * Turns a normalized run into a scoreable one: classifies every tool call,
 * derives skill/plugin occurrences, and estimates cost from the price table.
 */
import { classify, pluginNameFromCall, skillNameFrom } from './taxonomy.js';
import { round } from './util.js';

export function enrichRun(run, config, resolvedPrice = null) {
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

  const price = resolvedPrice?.price ?? null;
  const usage = run.totals.usage;
  const pricedInput = price ? price.input * usage.input : 0;
  const pricedCacheRead = price ? price.cacheRead * usage.cacheRead : 0;
  const pricedCacheWrite = price ? price.cacheWrite * usage.cacheWrite : 0;
  const pricedOutput = price ? price.output * usage.output : 0;
  const cost = Number.isFinite(resolvedPrice?.total)
    ? round(resolvedPrice.total, 6)
    : price
      ? round((pricedInput + pricedCacheRead + pricedCacheWrite + pricedOutput) / 1_000_000, 6)
      : null;
  run.totals.costUsd = cost;
  run.totals.costQuote = resolvedPrice?.source === 'dsh-cost-meter-core' ? resolvedPrice : null;
  run.totals.priceSource = resolvedPrice?.source ?? (price ? 'profile-override' : null);
  run.totals.priceCurrency = resolvedPrice?.priceCurrency ?? resolvedPrice?.currency ?? (price ? 'USD' : null);
  run.totals.pricingStatus = cost === null ? 'unavailable' : resolvedPrice?.basis ?? 'estimated';
  return run;
}
