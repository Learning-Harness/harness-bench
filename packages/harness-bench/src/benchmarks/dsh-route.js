/** Discover the provider/model used by the most recently active DSH session. */
export async function discoverDshRoute({ live, settings, credentials } = {}) {
  const active = live?.list?.().find((row) => row.scorecard?.harness?.provider && row.scorecard?.harness?.model);
  const provider = active?.scorecard?.harness?.provider ?? null;
  const model = active?.scorecard?.harness?.model ?? null;
  if (!provider || !model) return { status: 'unknown', provider, model, credentialRef: null, configured: false };

  let providerConfig = null;
  try {
    const sections = settings?.describe?.({ redactSecrets: true }) ?? [];
    const section = sections.find((item) => item.ns === 'llm-pi-ai');
    providerConfig = section?.value?.providers?.[provider] ?? null;
  } catch {
    // Keep discovery value-free and report the route even when settings are unavailable.
  }

  const credentialRef = typeof providerConfig?.apiKeyEnv === 'string' && providerConfig.apiKeyEnv.trim()
    ? providerConfig.apiKeyEnv.trim()
    : null;
  let configured = false;
  if (credentialRef && credentials?.describe) {
    try {
      configured = Boolean((await credentials.describe(credentialRef))?.configured);
    } catch {
      configured = false;
    }
  }

  return {
    status: providerConfig ? 'detected' : 'route-config-unavailable',
    provider,
    model,
    api: providerConfig?.api ?? null,
    baseURL: providerConfig?.baseURL ?? null,
    credentialRef,
    configured,
    providerConfig,
  };
}

/** Resolve only the active provider's credential at run time. Never persist it. */
export async function resolveDshCredential(route, credentials) {
  if (!route?.credentialRef || !route.configured || typeof credentials?.resolve !== 'function') return null;
  try {
    const resolved = await credentials.resolve(route.credentialRef);
    if (typeof resolved === 'string' && resolved.length > 0) return resolved;
    if (resolved && typeof resolved.value === 'string' && resolved.value.length > 0) return resolved.value;
    return null;
  } catch {
    return null;
  }
}

/** Minimal DSH provider config needed to reconstruct the selected route in Harbor. */
export function harborRouteEnv(route, credential) {
  if (!route?.provider || !route?.model || !route?.credentialRef || !credential || !route.providerConfig) return null;
  const source = route.providerConfig;
  if (!['openai-completions', 'anthropic-messages'].includes(source.api)) return null;
  const providerConfig = {
    ...(typeof source.displayName === 'string' ? { displayName: source.displayName } : {}),
    api: source.api,
    apiKeyEnv: route.credentialRef,
    ...(typeof source.baseURL === 'string' ? { baseURL: source.baseURL } : {}),
    ...(Array.isArray(source.models) ? { models: source.models } : {}),
  };
  const payload = Buffer.from(JSON.stringify({
    provider: route.provider,
    model: route.model,
    providerConfig,
  }), 'utf8').toString('base64');
  let host = source.api === 'openai-completions' ? 'api.openai.com' : source.api === 'anthropic-messages' ? 'api.anthropic.com' : null;
  try { host = new URL(source.baseURL).host; } catch {}
  return {
    model: route.model,
    provider: route.provider,
    credentialEnv: route.credentialRef,
    credential,
    providerPatch: payload,
    api: source.api,
    baseURL: source.baseURL ?? '',
    host,
  };
}
