/**
 * Shared types, constants, and browser-safe validators for Admin-only API keys.
 * Server-side HMAC signing/verification lives in `utils/adminApiKeyServer.ts`
 * so browser bundles never import Node's `crypto` module.
 */

export type AdminApiKeyScope = 'chat' | 'openai' | 'mcp';

export type AdminApiKeyExpiry = '30d' | '90d' | 'never';

export type AdminApiKeyStatus = 'active' | 'revoked' | 'expired';

export const ADMIN_API_KEY_PREFIX = 'wesai_sk_';
export const MAX_ADMIN_API_KEYS = 50;
export const MAX_KEY_LABEL_LENGTH = 64;

export const ADMIN_API_KEY_SCOPES: readonly {
  id: AdminApiKeyScope;
  label: string;
  description: string;
}[] = [
  {
    id: 'chat',
    label: 'Chat',
    description: 'WesAI streaming endpoint (/api/gemini/chat/stream)',
  },
  {
    id: 'openai',
    label: 'OpenAI Endpoint',
    description: 'OpenAI-compatible /v1/models and /v1/chat/completions',
  },
  {
    id: 'mcp',
    label: 'MCP',
    description: 'Remote JSON-RPC tool server (/api/mcp)',
  },
];

export const ADMIN_API_KEY_EXPIRY_OPTIONS: readonly {
  id: AdminApiKeyExpiry;
  label: string;
  days: number | null;
}[] = [
  { id: '30d', label: '30 days', days: 30 },
  { id: '90d', label: '90 days', days: 90 },
  { id: 'never', label: 'Never', days: null },
];

export const VALID_SCOPE_SET = new Set<AdminApiKeyScope>(['chat', 'openai', 'mcp']);

export interface AdminApiKeyRecord {
  id: string;
  label: string;
  prefix: string;
  keyHash: string;
  scopes: AdminApiKeyScope[];
  createdAt: number;
  expiresAt: number | null;
  revokedAt: number | null;
  lastUsedAt: number | null;
  createdByEmail: string;
}

export interface IssuedAdminApiKeyResponse {
  key: string;
  record: AdminApiKeyRecord;
  secretConfigured: boolean;
}

export function validateApiKeyLabel(
  raw: unknown
): { valid: true; label: string } | { valid: false; error: string } {
  const label = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (!label) {
    return { valid: false, error: 'Enter a label for this API key.' };
  }
  if (label.length > MAX_KEY_LABEL_LENGTH) {
    return {
      valid: false,
      error: `Label must be ${MAX_KEY_LABEL_LENGTH} characters or fewer.`,
    };
  }
  return { valid: true, label };
}

export function normalizeApiKeyScopes(raw: unknown): AdminApiKeyScope[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<AdminApiKeyScope>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_SCOPE_SET.has(item as AdminApiKeyScope)) {
      seen.add(item as AdminApiKeyScope);
    }
  }
  return Array.from(seen);
}

export function computeExpiryTimestamp(
  expiry: AdminApiKeyExpiry,
  nowMs: number = Date.now()
): number | null {
  if (expiry === '30d') return nowMs + 30 * 24 * 60 * 60 * 1000;
  if (expiry === '90d') return nowMs + 90 * 24 * 60 * 60 * 1000;
  return null;
}

export function isApiKeyExpired(
  record: Pick<AdminApiKeyRecord, 'expiresAt'>,
  nowMs: number = Date.now()
): boolean {
  return record.expiresAt !== null && Number.isFinite(record.expiresAt) && record.expiresAt <= nowMs;
}

export function deriveApiKeyStatus(
  record: Pick<AdminApiKeyRecord, 'revokedAt' | 'expiresAt'>,
  nowMs: number = Date.now()
): AdminApiKeyStatus {
  if (record.revokedAt !== null) return 'revoked';
  if (isApiKeyExpired(record, nowMs)) return 'expired';
  return 'active';
}

export function formatApiKeyMask(rawKey: string): string {
  const clean = (rawKey || '').trim();
  if (clean.length <= 6) return `${ADMIN_API_KEY_PREFIX}••••`;
  return `${ADMIN_API_KEY_PREFIX}••••${clean.slice(-4)}`;
}

export function looksLikeAdminApiKey(token: string | null | undefined): boolean {
  return typeof token === 'string' && token.trim().startsWith(ADMIN_API_KEY_PREFIX);
}

export function formatScopeLabel(scope: AdminApiKeyScope): string {
  const match = ADMIN_API_KEY_SCOPES.find((s) => s.id === scope);
  return match ? match.label : scope;
}

export function sanitizeBaseServerUrl(rawUrl: string | null | undefined): string {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return 'https://your-wesai-server.example.com';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // Fallback below
  }
  return 'https://your-wesai-server.example.com';
}
