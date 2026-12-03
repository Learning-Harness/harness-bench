// Derived from dsh-cost-meter 1.9.103 lib/pricing.js (MIT).
// Retains only model/provider matching and token-cost math; no account, ledger, UI or network code.
function validMultiplierSettings(entry) {
  if (entry.multiplier === undefined && entry.separateMultipliers === undefined && entry.multipliers === undefined) return true;
  const valid = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  if (entry.multiplier !== undefined && !valid(entry.multiplier)) return false;
  if (entry.separateMultipliers !== undefined && typeof entry.separateMultipliers !== 'boolean') return false;
  if (entry.multipliers !== undefined && (!entry.multipliers || typeof entry.multipliers !== 'object' || Array.isArray(entry.multipliers))) return false;
  return true;
}

const factor = (entry, path) => (entry.separateMultipliers ? entry.multipliers?.[path] : undefined) ?? entry.multiplier ?? 1;

function multipliedTier(price, entry, path = 'base') {
  const tier = {};
  for (const field of ['cacheHit', 'cacheMiss', 'cacheWrite', 'output', 'reasoning']) {
    if (price[field] !== undefined) tier[field] = price[field] * factor(entry, `${path}.${field}`);
  }
  if (price.longContext) tier.longContext = { ...multipliedTier(price.longContext, entry, 'longContext'), aboveInputTokens: price.longContext.aboveInputTokens };
  return tier;
}

function normalizePrice(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const input = raw.cacheMiss ?? raw.input;
  const cacheHit = raw.cacheHit ?? raw.cachedInput ?? raw.cacheRead ?? input;
  const output = raw.output;
  const cacheWrite = raw.cacheWrite ?? cacheHit;
  if (![input, cacheHit, output, cacheWrite].every(value => Number.isFinite(value) && value >= 0)) return null;
  return { ...raw, cacheMiss: input, cacheHit, cacheWrite, output };
}

function normalizedId(value) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/[_.]/g, '-');
}

function resolveModel(models, model, mode) {
  if (!models || !model) return null;
  if (Object.hasOwn(models, model)) return { id: model, raw: models[model] };
  if (mode === 'exact') return null;
  const target = normalizedId(model);
  const matches = Object.keys(models).filter(id => normalizedId(id) === target);
  return matches.length === 1 ? { id: matches[0], raw: models[matches[0]] } : null;
}

export function providerPriceEntryFor(provider, modelId, prices, options = {}) {
  const route = typeof provider === 'string' ? provider.trim().toLowerCase().replace(/^llm-/, '') : '';
  const model = typeof modelId === 'string' ? modelId.trim() : '';
  if (!route || !model || !prices || typeof prices !== 'object') return { priced: false, entry: null, currency: 'USD' };
  const aliases = { codex: 'openai', claude: 'anthropic', gemini: 'google', 'deepseek-ai': 'deepseek', 'deepseek-official': 'deepseek' };
  const routeProvider = aliases[route] ?? route;
  let resolvedProvider = routeProvider;
  let resolvedModel = model;
  let table = routeProvider === 'deepseek' ? prices.models : prices.providers?.[routeProvider]?.models;

  // Only documented provider aliases are collapsed. Do not infer a proxy's upstream vendor.
  if (!table && ['openrouter', 'opencode', 'opencode-go', 'opencode-go-plus', 'zen', 'opencode-zen'].includes(routeProvider)) {
    const routerTable = prices.providers?.[routeProvider]?.models;
    table = routerTable;
    if (routeProvider === 'zen' || routeProvider === 'opencode') resolvedProvider = 'opencode-go';
  }

  const explicit = options.overrides?.[`${routeProvider}:${model}`] ?? options.overrides?.[`${provider}:${model}`];
  if (typeof explicit === 'string' && explicit && explicit !== '__local__') {
    const split = explicit.indexOf(':');
    if (split > 0) {
      resolvedProvider = explicit.slice(0, split);
      resolvedModel = explicit.slice(split + 1);
      table = resolvedProvider === 'deepseek' ? prices.models : prices.providers?.[resolvedProvider]?.models;
    } else {
      resolvedModel = explicit;
    }
  }
  if (explicit === '__local__') return { priced: false, local: true, entry: null, provider: resolvedProvider, model: resolvedModel, currency: 'USD' };

  const match = resolveModel(table, resolvedModel, options.mode === 'exact' ? 'exact' : 'auto');
  if (!match || match.raw?.unpriced === true) return { priced: false, entry: null, provider: resolvedProvider, model: resolvedModel, currency: 'USD' };
  const entry = normalizePrice(match.raw);
  if (!entry || !validMultiplierSettings(entry)) return { priced: false, entry: null, provider: resolvedProvider, model: resolvedModel, currency: 'USD' };
  const currency = entry.currency === 'CNY' ? 'CNY' : prices.currency === 'CNY' && entry.cny ? 'CNY' : 'USD';
  if (currency === 'CNY' && entry.cny) {
    const cny = normalizePrice(entry.cny);
    if (!cny) return { priced: false, entry: null, provider: resolvedProvider, model: resolvedModel, currency };
    return { priced: true, entry: { ...entry, ...cny, currency }, provider: resolvedProvider, model: match.id, currency };
  }
  return { priced: true, entry: { ...entry, currency }, provider: resolvedProvider, model: match.id, currency };
}

function selectTier(entry, atMs, peak) {
  if (!entry) return null;
  const base = entry.rateHistory?.reduce((selected, period) => atMs < Date.parse(period.before) ? period : selected, entry) ?? entry;
  const tierFor = (value, path = 'base') => multipliedTier(value, base, path);
  if (peak?.enabled && Number.isFinite(atMs) && Array.isArray(peak.windows)) {
    const day = new Date(atMs);
    const key = day.toISOString().slice(0, 10);
    const holiday = Array.isArray(peak.holidays) && peak.holidays.includes(key);
    const weekend = day.getUTCDay() === 0 || day.getUTCDay() === 6;
    if (!holiday && !weekend && (!Number.isFinite(Date.parse(peak.effectiveAt)) || atMs >= Date.parse(peak.effectiveAt))) {
      const hour = day.getUTCHours();
      const isPeak = peak.windows.some(window => hour >= window.start && hour < window.end);
      const selected = isPeak ? base.peak : base.offPeak;
      if (selected) return tierFor(selected, isPeak ? 'peak' : 'offPeak');
    }
  }
  return tierFor(base);
}

export function costOf(tokens, entry, atMs = Date.now(), peak = {}) {
  let tier = selectTier(entry, atMs, peak);
  if (!tier) return 0;
  const amount = value => Number.isFinite(value) && value > 0 ? value : 0;
  const input = amount(tokens?.input), output = amount(tokens?.output), cacheRead = amount(tokens?.cacheRead), cacheWrite = amount(tokens?.cacheWrite), reasoning = amount(tokens?.reasoning);
  if (tier.longContext && input + cacheRead + cacheWrite > tier.longContext.aboveInputTokens) tier = tier.longContext;
  const value = (input * (tier.cacheMiss ?? 0) + output * (tier.output ?? 0) + cacheRead * (tier.cacheHit ?? 0) + cacheWrite * (tier.cacheWrite ?? tier.cacheHit ?? 0) + reasoning * (tier.reasoning ?? 0)) / 1_000_000;
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

export function usdFromCost(cost, currency, exchangeRate) {
  const value = Math.max(0, Number(cost) || 0);
  if (currency !== 'CNY') return value;
  const rate = Number(exchangeRate);
  return value / (Number.isFinite(rate) && rate > 0 ? rate : 1);
}
