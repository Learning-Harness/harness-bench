/**
 * Secret handling for benchmark orchestration.
 *
 * Two rules:
 *  - a credential value is only ever read to test presence, never persisted;
 *  - every byte written to a run log or manifest passes through `redact`.
 *
 * Redaction is deliberately value-based as well as pattern-based: an operator
 * may use a non-standard environment variable name, so the values of every
 * secret-looking variable currently present in the process are collected once
 * and replaced wherever they appear.
 */

const SECRET_NAME = /(?:^|_)(?:API[_-]?KEY|ACCESS[_-]?KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIAL|PRIVATE[_-]?KEY)(?:_|$)/i;

const TOKEN_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\bsk-ant-[A-Za-z0-9_-]{16,}\b/g,
  /\bxai-[A-Za-z0-9_-]{16,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bASIA[0-9A-Z]{16}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*/gi,
  /\bhf_[A-Za-z0-9]{20,}\b/g,
  /\bm0-[A-Za-z0-9_-]{16,}\b/g,
];

/** Values of environment variables whose names look like credentials. */
export function collectSecretValues(env = process.env, extra = []) {
  const values = new Set();
  for (const [name, value] of Object.entries(env ?? {})) {
    if (!SECRET_NAME.test(name)) continue;
    const text = typeof value === 'string' ? value.trim() : '';
    if (text.length >= 6) values.add(text);
  }
  for (const value of extra) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (text.length >= 6) values.add(text);
  }
  // Longest first, so a short value never leaves a suffix of a longer one.
  return [...values].sort((a, b) => b.length - a.length);
}

/** Replace every known secret value and token-shaped string. */
export function redact(text, secrets = []) {
  let value = String(text ?? '');
  for (const secret of secrets) {
    if (!secret) continue;
    value = value.split(secret).join('[redacted]');
  }
  for (const pattern of TOKEN_PATTERNS) value = value.replace(pattern, '[redacted]');
  return value;
}

/** Deep redaction for JSON-shaped run records. */
export function redactDeep(value, secrets = [], depth = 0) {
  if (depth > 12) return '[truncated]';
  if (typeof value === 'string') return redact(value, secrets);
  if (Array.isArray(value)) return value.map((item) => redactDeep(item, secrets, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (/^(?:apiKey|api_key|token|secret|password|authorization)$/i.test(key) && typeof item === 'string') {
        out[key] = '[redacted]';
      } else {
        out[key] = redactDeep(item, secrets, depth + 1);
      }
    }
    return out;
  }
  return value;
}

/** Presence-only credential probe. Never returns the value. */
export function credentialPresence(names, env = process.env) {
  const present = [];
  const missing = [];
  for (const name of names) {
    const value = env?.[name];
    if (typeof value === 'string' && value.trim().length >= 6) present.push(name);
    else missing.push(name);
  }
  return { present, missing, ok: missing.length === 0 };
}
