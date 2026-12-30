const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * Validates that a VS Code extension auth callback URL is strictly a local loopback URL
 * so one-time authorization codes can never be redirected to an external third-party origin.
 */
export function validateLoopbackCallbackUrl(rawUrl: string | null | undefined): URL | null {
  const candidate = String(rawUrl || '').trim();
  if (!candidate || candidate.length > 512) return null;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:') return null;
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) return null;

  const port = Number.parseInt(parsed.port, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;

  if (parsed.pathname !== '/callback') return null;
  if (parsed.username || parsed.password) return null;

  return parsed;
}

export function isValidAuthState(rawState: string | null | undefined): boolean {
  return typeof rawState === 'string' && /^[a-zA-Z0-9_-]{16,256}$/.test(rawState);
}
