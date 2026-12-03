import assert from 'node:assert/strict';
import { createCostMeterPricing, makeUsageFromRun } from '../src/cost-meter-pricing.js';
import * as core from '../vendor/cost-meter-core/calculator.js';
import * as catalog from '../vendor/cost-meter-core/upstream/pricing.js';

assert.deepEqual(makeUsageFromRun({ totals: { usage: { input: 3, output: 2, cacheRead: 1, cacheWrite: 4, reasoning: 1.5 } } }), {
  input: 3, output: 2, cacheRead: 1, cacheWrite: 4, reasoning: 1,
});
const prices = { currency: 'USD', models: catalog.DEFAULT_PRICE_TABLE.models, default: catalog.DEFAULT_PRICE_TABLE.default, providers: catalog.DEFAULT_PROVIDER_PRICE_TABLE };
const routerPrice = { input: 1, output: 2, cachedInput: 0.1 };
const routerPrices = { currency: 'USD', providers: { router9: { models: { 'cx/gpt-6-luna': routerPrice } } } };
assert.equal(core.providerPriceEntryFor('router9', 'cx/gpt-6-luna[1m]', routerPrices).priced, false, 'unknown proxy route is never guessed');
assert.equal(core.providerPriceEntryFor('openai', 'gpt-6-luna', prices).priced, true, 'bundled provider catalog resolves known direct rate');
assert.equal(catalog.providerPriceEntryFor('deepseek-account', 'deepseek-flash', prices, { mode: 'auto', overrides: {} }).priced, true, 'bundled DeepSeek rate resolves');
const overrides = { 'router9:cx/gpt-6-luna[1m]': { provider: 'openai', model: 'gpt-6-luna' } };
const explicit = core.providerPriceEntryFor('openai', 'gpt-6-luna', prices, { mode: 'exact', overrides: {} });
assert.equal(explicit.priced, true, 'exact catalog target resolves');
assert.equal(core.providerPriceEntryFor('unlisted', 'unknown', prices).priced, false, 'unknown route/model remains unpriced');
assert.equal(catalog.costOf({ input: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 1_000_000 }, { cacheMiss: 1, cacheHit: 0, output: 2 }, 1_797_500_000_000), 3);

const meter = createCostMeterPricing({ overrides });
const quote = await meter.priceFor({ provider: 'router9', model: 'cx/gpt-6-luna[1m]', usage: { input: 1000, output: 1000, cacheRead: 0, cacheWrite: 0, reasoning: 0 }, atMs: Date.now() });
assert.equal(quote.source, 'dsh-cost-meter-core');
assert.equal(quote.provider, 'openai');
assert.ok(Math.abs(quote.total - 0.0006) < 1e-12);
const missing = await createCostMeterPricing().priceFor({ provider: 'router9', model: 'cx/gpt-6-luna[1m]', usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, reasoning: 0 } });
assert.equal(missing, null, 'no configured route mapping means no price');
assert.equal(await meter.priceFor({ provider: '', model: 'x', usage: { input: 1, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 } }), null);
assert.equal(await meter.priceFor({ provider: 'router9', model: 'cx/gpt-6-luna[1m]', usage: { input: -1, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 } }), null);

console.log('cost-meter pricing core: ok');
