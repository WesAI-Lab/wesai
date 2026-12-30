import crypto from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

export const PRIMARY_ADMIN_EMAIL = 'tsumikageno@gmail.com';

interface FirebaseConfigSubset {
  projectId: string;
  firestoreDatabaseId: string;
}

export interface VerifiedFirebaseClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
  exp?: number;
}

export interface AdminAccessStatus {
  isAdmin: boolean;
  isPrimaryOwner: boolean;
  email: string;
  uid: string;
  allowlistEmails: string[];
  allowlistConfigured: boolean;
}

let cachedCerts: Record<string, string> | null = null;
let certsExpiresAt = 0;

function readFirebaseConfig(): FirebaseConfigSubset {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!existsSync(configPath)) {
    throw new Error('Firebase configuration file is missing.');
  }
  const raw = JSON.parse(readFileSync(configPath, 'utf8'));
  if (!raw?.projectId || !raw?.firestoreDatabaseId) {
    throw new Error('Firebase configuration is incomplete.');
  }
  return {
    projectId: String(raw.projectId),
    firestoreDatabaseId: String(raw.firestoreDatabaseId),
  };
}

function getEnvAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS || '';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && now < certsExpiresAt) {
    return cachedCerts;
  }

  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(8_000) }
  );
  if (!resp.ok) {
    throw new Error(`Failed to fetch Google signing certificates (${resp.status}).`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number.parseInt(maxAgeMatch[1], 10) : 3600;
  cachedCerts = certs;
  certsExpiresAt = now + Math.max(60, maxAgeSec) * 1000;
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const json = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(json) as T;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseClaims> {
  const trimmed = idToken.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid authentication token format.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<Record<string, any>>(payloadB64);

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported authentication token algorithm or key identifier.');
  }

  const certs = await getGooglePublicCerts();
  let certPem = Object.prototype.hasOwnProperty.call(certs, header.kid)
    ? certs[header.kid]
    : undefined;
  if (!certPem) {
    // Force refresh once in case of key rotation
    certsExpiresAt = 0;
    const refreshed = await getGooglePublicCerts();
    certPem = Object.prototype.hasOwnProperty.call(refreshed, header.kid)
      ? refreshed[header.kid]
      : undefined;
  }
  if (!certPem) {
    throw new Error('Unable to verify token signing certificate.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureValid = verifier.verify(certPem, Buffer.from(signatureB64, 'base64url'));
  if (!signatureValid) {
    throw new Error('Invalid authentication token signature.');
  }

  const { projectId } = readFirebaseConfig();
  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (payload.aud !== projectId) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Token issuer mismatch.');
  }
  if (typeof payload.sub !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub)) {
    throw new Error('Token subject is missing or invalid.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Authentication token has expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Authentication token issued-at timestamp is invalid.');
  }
  if (typeof payload.email !== 'string' || !payload.email) {
    throw new Error('Authenticated account has no email address.');
  }
  if (payload.email_verified !== true) {
    throw new Error('Email address must be verified before accessing admin resources.');
  }

  return {
    uid: payload.sub,
    email: payload.email.toLowerCase(),
    emailVerified: true,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    exp: typeof payload.exp === 'number' ? payload.exp : undefined,
  };
}

async function fetchAllowlistFromFirestoreWithToken(idToken: string): Promise<{
  found: boolean;
  emails: string[];
}> {
  const { projectId, firestoreDatabaseId } = readFirebaseConfig();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/adminConfig/allowlist`;

  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    signal: AbortSignal.timeout(8_000),
  });

  if (resp.status === 404 || resp.status === 403) {
    return { found: false, emails: [] };
  }
  if (!resp.ok) {
    throw new Error(`Firestore allowlist lookup failed (${resp.status}).`);
  }

  const docJson = (await resp.json()) as any;
  const rawValues: any[] = docJson?.fields?.emails?.arrayValue?.values ?? [];
  const emails = rawValues
    .map((v) => (typeof v?.stringValue === 'string' ? v.stringValue.trim().toLowerCase() : ''))
    .filter((e) => e.length > 0);

  return { found: true, emails };
}

export async function checkAdminAuthorization(idToken: string): Promise<AdminAccessStatus> {
  const claims = await verifyFirebaseIdToken(idToken);
  const envAdmins = getEnvAdminEmails();
  const bootstrappedSet = new Set([PRIMARY_ADMIN_EMAIL, ...envAdmins]);
  const isBootstrapped = bootstrappedSet.has(claims.email);

  let firestoreAllowlist: { found: boolean; emails: string[] } = { found: false, emails: [] };
  try {
    firestoreAllowlist = await fetchAllowlistFromFirestoreWithToken(idToken);
  } catch {
    if (!isBootstrapped) {
      return {
        isAdmin: false,
        isPrimaryOwner: false,
        email: claims.email,
        uid: claims.uid,
        allowlistEmails: [],
        allowlistConfigured: false,
      };
    }
  }

  const combinedAllowlist = Array.from(
    new Set([PRIMARY_ADMIN_EMAIL, ...envAdmins, ...firestoreAllowlist.emails])
  );
  const isAdmin = isBootstrapped || firestoreAllowlist.emails.includes(claims.email);

  return {
    isAdmin,
    isPrimaryOwner: claims.email === PRIMARY_ADMIN_EMAIL,
    email: claims.email,
    uid: claims.uid,
    allowlistEmails: isAdmin ? combinedAllowlist : [],
    allowlistConfigured: firestoreAllowlist.found,
  };
}
