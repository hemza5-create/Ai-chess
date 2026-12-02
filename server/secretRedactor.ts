/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */

const SECRET_ENV_KEYS = [
  'GEMINI_API_KEY',
  'SERVER_API_KEY',
  'KEY_VAULT_MASTER_SECRET',
  'KEY_ADMIN_PASSCODE',
  'TURNSTILE_SECRET_KEY',
  'RECAPTCHA_SECRET_KEY',
] as const;

export function redactSensitiveText(input: unknown, extraSecrets: string[] = []): string {
  let text = typeof input === 'string' ? input : input instanceof Error ? input.message : String(input ?? '');
  if (!text) return '';

  // Redact explicit runtime environment secrets first
  for (const envKey of SECRET_ENV_KEYS) {
    const val = (process.env[envKey] ?? '').trim();
    if (val.length >= 6) {
      text = text.split(val).join('***REDACTED***');
    }
  }

  for (const extra of extraSecrets) {
    if (typeof extra === 'string' && extra.trim().length >= 4) {
      text = text.split(extra.trim()).join('***REDACTED***');
    }
  }

  // Redact Google / Gemini API keys, Bearer tokens, JWTs, X-API-Key, RTMP stream keys
  text = text
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, 'AIza***REDACTED***')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{10,}/gi, '$1***REDACTED***')
    .replace(/((?:x-api-key|api_key|apikey|token|secret|streamKey|stream_key|passcode|password)\s*[:=]\s*['"]?)[^\s'",;}&]+/gi, '$1***REDACTED***')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, 'jwt.***REDACTED***')
    .replace(/(rtmps?:\/\/[^/\s'"]+\/[^\s/'"]+\/)([^\s'"|\\]+)/gi, '$1***REDACTED***')
    .replace(/([?&](?:token|key|secret|serverId|sig)=)([^&\s'"]+)/gi, '$1***REDACTED***');

  return text;
}

export function sanitizeErrorForLog(err: unknown, extraSecrets: string[] = []): string {
  const raw = err instanceof Error ? `${err.name}: ${err.message}` : String(err ?? 'Unknown error');
  return redactSensitiveText(raw, extraSecrets).slice(0, 600);
}
