import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isKnownAppRoute,
  isStaticAssetRequestPath,
  normalizeClientPathname,
  resolveServerRedirect,
  sanitizeLocalRedirectPath,
} from './redirectUtils';

describe('redirectUtils', () => {
  it('sanitizes redirect paths and blocks open redirects', () => {
    assert.equal(sanitizeLocalRedirectPath('/privacy/'), '/privacy');
    assert.equal(sanitizeLocalRedirectPath('/privacy/?tab=1#top'), '/privacy?tab=1#top');
    assert.equal(sanitizeLocalRedirectPath('//evil.com/phish'), '/');
    assert.equal(sanitizeLocalRedirectPath('https://evil.com/login'), '/');
    assert.equal(sanitizeLocalRedirectPath('javascript:alert(1)'), '/');
    assert.equal(sanitizeLocalRedirectPath('/\\evil.com'), '/');
    assert.equal(sanitizeLocalRedirectPath('', '/terms'), '/terms');
  });

  it('distinguishes static asset requests from HTML app routes', () => {
    assert.equal(isStaticAssetRequestPath('/assets/index-abc123.js'), true);
    assert.equal(isStaticAssetRequestPath('/favicon.ico'), true);
    assert.equal(isStaticAssetRequestPath('/@vite/client'), true);
    assert.equal(isStaticAssetRequestPath('/privacy'), false);
    assert.equal(isStaticAssetRequestPath('/share/abc_123'), false);
  });

  it('recognizes known public and share SPA routes', () => {
    assert.equal(isKnownAppRoute('/'), true);
    assert.equal(isKnownAppRoute('/privacy/'), true);
    assert.equal(isKnownAppRoute('/terms'), true);
    assert.equal(isKnownAppRoute('/share/art_123456'), true);
    assert.equal(isKnownAppRoute('/unknown-random-page'), false);
  });

  it('normalizes legacy home aliases and trailing slashes in dev and prod', () => {
    const devLogin = resolveServerRedirect({
      isProduction: false,
      method: 'GET',
      originalUrl: '/login?utm=1',
      pathname: '/login',
      host: 'localhost:3000',
      protocol: 'http',
    });
    assert.deepEqual(devLogin, {
      status: 301,
      location: '/?utm=1',
      reason: 'path_normalize',
    });

    const trailingPrivacy = resolveServerRedirect({
      isProduction: true,
      method: 'GET',
      originalUrl: '/privacy/',
      pathname: '/privacy/',
      host: 'wesai.onrender.com',
      forwardedProto: 'https',
      appUrl: 'https://wesai.onrender.com',
    });
    assert.deepEqual(trailingPrivacy, {
      status: 301,
      location: '/privacy',
      reason: 'path_normalize',
    });
  });

  it('enforces production HTTPS upgrade and www-to-canonical host without breaking preview hosts or healthz', () => {
    const httpsUpgrade = resolveServerRedirect({
      isProduction: true,
      method: 'GET',
      originalUrl: '/terms',
      pathname: '/terms',
      host: 'wesai.onrender.com',
      forwardedProto: 'http',
      appUrl: 'https://wesai.onrender.com',
    });
    assert.deepEqual(httpsUpgrade, {
      status: 308,
      location: 'https://wesai.onrender.com/terms',
      reason: 'https_upgrade',
    });

    const wwwRedirect = resolveServerRedirect({
      isProduction: true,
      method: 'GET',
      originalUrl: '/privacy/',
      pathname: '/privacy/',
      host: 'www.wesai.onrender.com',
      forwardedProto: 'https',
      appUrl: 'https://wesai.onrender.com',
    });
    assert.deepEqual(wwwRedirect, {
      status: 301,
      location: 'https://wesai.onrender.com/privacy',
      reason: 'canonical_host',
    });

    // Staging/preview hosts on Cloud Run must not redirect away to APP_URL
    const previewRunApp = resolveServerRedirect({
      isProduction: true,
      method: 'GET',
      originalUrl: '/privacy',
      pathname: '/privacy',
      host: 'ais-pre-abc.asia-east1.run.app',
      forwardedProto: 'https',
      appUrl: 'https://wesai.onrender.com',
    });
    assert.equal(previewRunApp, null);

    // Health checks and API POSTs must never redirect
    assert.equal(
      resolveServerRedirect({
        isProduction: true,
        method: 'GET',
        originalUrl: '/healthz',
        pathname: '/healthz',
        host: 'wesai.onrender.com',
        forwardedProto: 'http',
        appUrl: 'https://wesai.onrender.com',
      }),
      null
    );
    assert.equal(
      resolveServerRedirect({
        isProduction: true,
        method: 'POST',
        originalUrl: '/api/gemini/chat/stream',
        pathname: '/api/gemini/chat/stream',
        host: 'wesai.onrender.com',
        forwardedProto: 'http',
        appUrl: 'https://wesai.onrender.com',
      }),
      null
    );
  });

  it('normalizes client pathnames and redirects legacy /vscode-extention to /vscode-extension cleanly', () => {
    assert.deepEqual(normalizeClientPathname('/privacy/'), {
      pathname: '/privacy',
      shouldReplaceUrl: true,
    });
    assert.deepEqual(normalizeClientPathname('/login'), {
      pathname: '/',
      shouldReplaceUrl: true,
    });
    assert.deepEqual(normalizeClientPathname('/vscode-extention'), {
      pathname: '/vscode-extension',
      shouldReplaceUrl: true,
    });
    assert.deepEqual(normalizeClientPathname('/vscode-extension'), {
      pathname: '/vscode-extension',
      shouldReplaceUrl: false,
    });
    assert.deepEqual(normalizeClientPathname('/terms'), {
      pathname: '/terms',
      shouldReplaceUrl: false,
    });

    const typoRedirect = resolveServerRedirect({
      isProduction: true,
      method: 'GET',
      originalUrl: '/vscode-extention?vscodeAuth=1&callback=http://127.0.0.1:4321',
      pathname: '/vscode-extention',
      host: 'wesai.onrender.com',
      forwardedProto: 'https',
      appUrl: 'https://wesai.onrender.com',
    });
    assert.deepEqual(typoRedirect, {
      status: 301,
      location: '/vscode-extension?vscodeAuth=1&callback=http://127.0.0.1:4321',
      reason: 'path_normalize',
    });
  });
});
