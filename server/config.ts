import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadEnvFile } from 'node:process';
import type express from 'express';

export const TEXT_MODEL = 'gemini-helium';
export const SEARCH_MODEL = 'gemini-helium';
export const THINKING_MODEL = 'gemini-helium';
export const VIDEO_MODEL = 'gemini-helium';
export const DECISION_MODEL = 'gemini-decision-2';
export const IMAGE_MODEL = 'gemini-2.5-flash-image';
export const LIVE_MODEL = 'gemini-2.5-flash-native-audio-preview-09-2025';
export const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];

export const STREAMING_UPDATE_INTERVAL_MS = 25;
export const CONNECT_TIMEOUT_MS = 15_000;
export const MAX_RETRIES = 2;
export const BASE_RETRY_DELAY_MS = 1_000;

export const ALLOWED_MODES = new Set([
  'chat',
  'image',
  'video',
  'thinking',
  'search',
  'fast',
  'live',
]);

export function loadServerEnv(): void {
  const localEnvFile = path.resolve(process.cwd(), '.env');
  if (existsSync(localEnvFile)) {
    loadEnvFile(localEnvFile);
  }
}

export function getServerConfig() {
  return {
    port: Number(process.env.PORT) || 3000,
    host: '0.0.0.0',
    isProduction: process.env.NODE_ENV === 'production',
  };
}

const SAFE_HOST_RE = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;

export function resolvePublicAppUrl(req: express.Request): string {
  const envUrl = (process.env.APP_URL || '').trim();
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return `${parsed.protocol}//${parsed.host}`;
      }
    } catch {
      // Fall through to validated request headers
    }
  }
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const safeProto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (!rawHost || !SAFE_HOST_RE.test(rawHost)) {
    return '';
  }
  return `${safeProto}://${rawHost}`;
}

export function applySecurityHeaders(
  isProduction: boolean
): express.RequestHandler {
  return (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), geolocation=(), payment=(), usb=()'
    );
    const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (isProduction && forwardedProto === 'https') {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains'
      );
    }
    next();
  };
}
