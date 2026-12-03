import * as catalog from '../vendor/cost-meter-core/upstream/pricing.js';

const { costOf, providerPriceEntryFor, usdFromCost } = catalog;

const requiredBuckets = ['input', 'output', 'cacheRead', 'cacheWrite', 'reasoning'];

export function createCostMeterPricing({ overrides = {} } = {}) {
  const prices = {
    currency: 'USD',
    models: catalog.DEFAULT_PRICE_TABLE.models,
    default: catalog.DEFAULT_PRICE_TABLE.default,
    providers: catalog.DEFAULT_PROVIDER_PRICE_TABLE,
  };

  function priceFor({ provider, model, usage, atMs = Date.now() } = {}) {
    if (typeof provider !== 'string' || !provider.trim() || typeof model !== 'string' || !model.trim() || model.length > 256) return null;
    if (!usage || requiredBuckets.some((key) => !Number.isSafeInteger(usage[key]) || usage[key] < 0) || !Number.isFinite(atMs)) return null;
    const target = overrides[`${provider}:${model}`];
    if (!target || typeof target.provider !== 'string' || typeof target.model !== 'string') return null;
    const resolved = providerPriceEntryFor(target.provider, target.model, prices, { mode: 'exact', overrides: {} });
    if (resolved?.priced !== true || !resolved.entry || resolved.local) return null;
    const totalNative = costOf(usage, resolved.entry, atMs, {});
    const total = usdFromCost(totalNative, resolved.currency, 1);
    if (!Number.isFinite(total) || total < 0) return null;
    const breakdownNative = Object.fromEntries(requiredBuckets.map((key) => {
      const buckets = Object.fromEntries(requiredBuckets.map((bucket) => [bucket, bucket === key ? usage[bucket] : 0]));
      return [key, costOf(buckets, resolved.entry, atMs, {})];
    }));
    const breakdown = resolved.currency === 'CNY'
      ? Object.fromEntries(Object.entries(breakdownNative).map(([key, value]) => [key, usdFromCost(value, 'CNY', 1)]))
      : breakdownNative;
    return {
      total,
      currency: 'USD',
      source: 'dsh-cost-meter-core',
      basis: 'bundled-price-catalog-estimate',
      provider: target.provider,
      model: resolved.model ?? target.model,
      priceCurrency: resolved.currency,
      breakdown,
      atMs,
    };
  }
  return { priceFor };
}

export function makeUsageFromRun(run) {
  const usage = run.totals?.usage ?? {};
  return Object.fromEntries(requiredBuckets.map((key) => [key, Math.max(0, Math.trunc(usage[key] ?? 0))]));
}
