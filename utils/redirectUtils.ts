import { parseShareIdFromPathname } from './sharedArtifactUtils';

const LEGACY_HOME_PATHS = new Set([
  '/index.html',
  '/home',
  '/login',
  '/signin',
  '/app',
  '/chat',
]);

const LEGACY_ROUTE_ALIASES: Record<string, string> = {
  '/vscode-extention': '/vscode-extension',
};

const STATIC_ASSET_EXT_RE =
  /\.(?:js|mjs|cjs|jsx|ts|tsx|css|scss|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|eot|otf|json|txt|xml|webmanifest|pdf|mp3|mp4|wav|webm)$/i;

const LOCAL_DEV_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

/**
 * Guarantees a safe, same-origin relative path (never protocol-relative //evil.com or external URL).
 */
export function sanitizeLocalRedirectPath(
  rawPath: string | null | undefined,
  fallback = '/'
): string {
  const candidate = String(rawPath || '').trim();
  if (!candidate) return fallback;

  // Reject scheme-prefixed URLs (http:, https:, javascript:, data:) or backslashes
  if (/^[a-zA-Z][a-zA-Z0-9+.\-]*:/.test(candidate) || candidate.includes('\\')) {
    return fallback;
  }

  // Split path from query/hash safely
  const hashIdx = candidate.indexOf('#');
  const withoutHash = hashIdx >= 0 ? candidate.slice(0, hashIdx) : candidate;
  const hash = hashIdx >= 0 ? candidate.slice(hashIdx) : '';

  const queryIdx = withoutHash.indexOf('?');
  const rawPathname = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
  const query = queryIdx >= 0 ? withoutHash.slice(queryIdx) : '';

  // Block protocol-relative URLs like //evil.com
  if (rawPathname.startsWith('//')) {
    return fallback;
  }

  const normalizedPath = `/${rawPathname.replace(/^\/+/, '')}`.replace(/\/{2,}/g, '/');
  const cleanPath = normalizedPath.length > 1 ? normalizedPath.replace(/\/+$/, '') : '/';

  return `${cleanPath}${query}${hash}`;
}

/**
 * Returns true if the pathname matches a static asset or Vite internal dev asset
 * rather than an HTML application route.
 */
export function isStaticAssetRequestPath(pathname: string): boolean {
  const clean = pathname.split('?')[0]?.split('#')[0] || '/';
  if (
    clean.startsWith('/assets/') ||
    clean.startsWith('/@vite') ||
    clean.startsWith('/@fs') ||
    clean.startsWith('/@id') ||
    clean.startsWith('/node_modules/')
  ) {
    return true;
  }
  return STATIC_ASSET_EXT_RE.test(clean);
}

/**
 * Returns true for recognized SPA page routes rendered by App.tsx.
 */
export function isKnownAppRoute(pathname: string): boolean {
  const clean = sanitizeLocalRedirectPath(pathname).split('?')[0]?.split('#')[0] || '/';
  if (
    clean === '/' ||
    clean === '/privacy' ||
    clean === '/terms' ||
    clean === '/vscode-extention' ||
    clean === '/vscode-extension'
  ) {
    return true;
  }
  return Boolean(parseShareIdFromPathname(clean));
}

export interface ServerRedirectInput {
  isProduction: boolean;
  method: string;
  originalUrl: string;
  pathname: string;
  protocol?: string;
  host?: string;
  forwardedProto?: string;
  forwardedHost?: string;
  appUrl?: string;
}

export interface ServerRedirectDecision {
  status: 301 | 308;
  location: string;
  reason: 'https_upgrade' | 'canonical_host' | 'path_normalize';
}

function isLocalHostname(hostname: string): boolean {
  const bare = hostname.split(':')[0]?.toLowerCase() || '';
  return (
    !bare ||
    LOCAL_DEV_HOSTS.has(bare) ||
    bare.endsWith('.local') ||
    bare.endsWith('.internal')
  );
}

/**
 * Resolves canonical HTTP redirects for Express in both dev and production:
 * - Only touches GET/HEAD outside /api/*, /healthz, and Vite/static asset paths.
 * - Normalizes legacy aliases (/index.html, /login, /home) and trailing slashes safely.
 * - In production on public domains: upgrades downgraded HTTP proxy traffic to HTTPS and
 *   aligns apex <-> www mismatch against APP_URL without breaking staging/preview hosts.
 */
export function resolveServerRedirect(
  input: ServerRedirectInput
): ServerRedirectDecision | null {
  const method = (input.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return null;

  const rawPathname = input.pathname || '/';
  const lowerRawPathname = rawPathname.toLowerCase();
  if (
    rawPathname === '/healthz' ||
    rawPathname.startsWith('/api/') ||
    lowerRawPathname === '/sitemap.xml' ||
    lowerRawPathname === '/robots.txt' ||
    rawPathname.startsWith('/@vite') ||
    rawPathname.startsWith('/@fs') ||
    rawPathname.startsWith('/@id') ||
    rawPathname.startsWith('/node_modules/') ||
    rawPathname.startsWith('/assets/')
  ) {
    return null;
  }

  const rawOriginal = input.originalUrl || rawPathname;
  const queryIdx = rawOriginal.indexOf('?');
  const rawQuery = queryIdx >= 0 ? rawOriginal.slice(queryIdx) : '';

  // Compute safe normalized local path
  let normalizedPath = sanitizeLocalRedirectPath(rawPathname);
  const lowerNormalized = normalizedPath.toLowerCase();
  if (LEGACY_HOME_PATHS.has(lowerNormalized)) {
    normalizedPath = '/';
  } else if (LEGACY_ROUTE_ALIASES[lowerNormalized]) {
    normalizedPath = LEGACY_ROUTE_ALIASES[lowerNormalized];
  }

  // Only normalize path for non-static paths or legacy /index.html
  const hasTrailingSlash = rawPathname.length > 1 && rawPathname.endsWith('/');
  const hasDoubleSlashes = /\/\/+/.test(rawPathname);
  const pathChanged =
    LEGACY_HOME_PATHS.has(rawPathname.toLowerCase()) ||
    Boolean(LEGACY_ROUTE_ALIASES[lowerNormalized]) ||
    (!isStaticAssetRequestPath(rawPathname) && (hasTrailingSlash || hasDoubleSlashes));

  const targetRelativeUrl = `${normalizedPath}${rawQuery}`;

  // Production HTTPS + www <-> apex host canonicalization
  if (input.isProduction) {
    const rawEffectiveHost = (input.forwardedHost || input.host || '').split(',')[0]?.trim() || '';
    const effectiveHost = rawEffectiveHost.toLowerCase();
    const effectiveProto = (input.forwardedProto || input.protocol || 'https')
      .split(',')[0]
      ?.trim()
      .toLowerCase();

    if (effectiveHost && !isLocalHostname(effectiveHost)) {
      let canonicalOriginHost = '';
      let canonicalProto = 'https';
      if (input.appUrl) {
        try {
          const parsed = new URL(input.appUrl);
          canonicalOriginHost = parsed.host.toLowerCase();
          canonicalProto = parsed.protocol.replace(':', '').toLowerCase() || 'https';
        } catch {
          canonicalOriginHost = '';
        }
      }

      const needsHttpsUpgrade = effectiveProto === 'http' && canonicalProto === 'https';

      // Only redirect apex <-> www mismatch against APP_URL so preview hosts (.run.app, PR previews) stay intact
      let canonicalHostTarget = effectiveHost;
      let needsWwwRedirect = false;
      if (canonicalOriginHost && effectiveHost !== canonicalOriginHost) {
        const stripWww = (h: string) => (h.startsWith('www.') ? h.slice(4) : h);
        if (stripWww(effectiveHost) === stripWww(canonicalOriginHost)) {
          canonicalHostTarget = canonicalOriginHost;
          needsWwwRedirect = true;
        }
      }

      if (needsHttpsUpgrade || needsWwwRedirect) {
        const proto = needsHttpsUpgrade ? 'https' : effectiveProto || 'https';
        return {
          status: needsHttpsUpgrade ? 308 : 301,
          location: `${proto}://${canonicalHostTarget}${targetRelativeUrl}`,
          reason: needsHttpsUpgrade ? 'https_upgrade' : 'canonical_host',
        };
      }
    }
  }

  if (pathChanged && targetRelativeUrl !== rawOriginal) {
    return {
      status: 301,
      location: targetRelativeUrl,
      reason: 'path_normalize',
    };
  }

  return null;
}

/**
 * Normalizes a browser pathname client-side (strips trailing slash and legacy /login aliases).
 */
export function normalizeClientPathname(rawPathname: string): {
  pathname: string;
  shouldReplaceUrl: boolean;
} {
  const safe = sanitizeLocalRedirectPath(rawPathname).split('?')[0]?.split('#')[0] || '/';
  const lowerSafe = safe.toLowerCase();
  const pathname = LEGACY_HOME_PATHS.has(lowerSafe)
    ? '/'
    : LEGACY_ROUTE_ALIASES[lowerSafe] || safe;
  return {
    pathname,
    shouldReplaceUrl: pathname !== rawPathname,
  };
}

/**
 * Performs a safe same-origin client SPA navigation and notifies listeners via popstate.
 */
export function navigateToLocalPath(
  to: string,
  options: { replace?: boolean } = {}
): void {
  if (typeof window === 'undefined') return;
  const safeTarget = sanitizeLocalRedirectPath(to, '/');
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (safeTarget === current) return;

  if (options.replace) {
    window.history.replaceState(null, '', safeTarget);
  } else {
    window.history.pushState(null, '', safeTarget);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}
