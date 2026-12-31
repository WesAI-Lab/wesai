import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeHtml,
  getRouteMeta,
  normalizePathname,
  renderPublicShellHtml,
  renderRobotsTxt,
  renderSitemapXml,
} from './publicHtmlRenderer';

const BASE_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
  <head>
    <title>Placeholder</title>
    <meta name="description" content="Placeholder" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="Placeholder" />
    <meta property="og:description" content="Placeholder" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/index.tsx"></script>
  </body>
</html>`;

describe('publicHtmlRenderer', () => {
  it('normalizes trailing slashes, query params, and hashes cleanly', () => {
    assert.equal(normalizePathname('/'), '/');
    assert.equal(normalizePathname('/privacy/'), '/privacy');
    assert.equal(normalizePathname('/terms?ref=google#top'), '/terms');
    assert.equal(normalizePathname('/share/abc123/'), '/share/abc123');
  });

  it('escapes HTML special characters in meta values and attributes', () => {
    assert.equal(
      escapeHtml(`token" onclick="alert('xss') & <tag>`),
      'token&quot; onclick=&quot;alert(&#39;xss&#39;) &amp; &lt;tag&gt;'
    );
  });

  it('returns route-specific WesAI metadata for /, /privacy, and /terms', () => {
    const home = getRouteMeta('/');
    assert.ok(home.title.includes('WesAI'));
    assert.equal(home.canonicalPath, '/');
    assert.equal(home.ogType, 'website');

    const privacy = getRouteMeta('/privacy/');
    assert.equal(privacy.title, 'Privacy Policy — WesAI');
    assert.equal(privacy.canonicalPath, '/privacy');
    assert.equal(privacy.ogType, 'article');

    const terms = getRouteMeta('/terms');
    assert.equal(terms.title, 'Terms of Service — WesAI');
    assert.equal(terms.canonicalPath, '/terms');
    assert.equal(terms.ogType, 'article');
  });

  it('renders crawler-readable public WesAI landing HTML on / with privacy policy link and Google Sign-In info', () => {
    const html = renderPublicShellHtml(BASE_TEMPLATE, {
      pathname: '/',
      appUrl: 'https://wesai.onrender.com/',
      googleSiteVerification: 'verify-token-123"bad',
    });

    assert.ok(html.includes('<title>WesAI — AI Research, Document &amp; Artifact Workspace</title>'));
    assert.ok(html.includes('data-ssr="wesai-home"'));
    assert.ok(html.includes('href="/privacy"'));
    assert.ok(html.includes('href="/terms"'));
    assert.ok(html.includes('Google Sign-In'));
    assert.ok(html.includes('tsumikageno@gmail.com'));
    assert.ok(
      html.includes('<meta name="google-site-verification" content="verify-token-123&quot;bad" />')
    );
    assert.ok(html.includes('<link rel="canonical" href="https://wesai.onrender.com/" />'));
    assert.ok(html.includes('<meta property="og:url" content="https://wesai.onrender.com/" />'));
  });

  it('renders full WesAI Privacy Policy and Terms of Service content on /privacy and /terms without login walls', () => {
    const privacyHtml = renderPublicShellHtml(BASE_TEMPLATE, {
      pathname: '/privacy',
      appUrl: 'https://wesai.onrender.com',
    });

    assert.ok(privacyHtml.includes('<title>Privacy Policy — WesAI</title>'));
    assert.ok(privacyHtml.includes('data-ssr="wesai-legal"'));
    assert.ok(privacyHtml.includes('WesAI Privacy Policy'));
    assert.ok(privacyHtml.includes('https://wesai.onrender.com/privacy'));
    assert.ok(privacyHtml.includes('Zero Data Selling'));
    assert.ok(privacyHtml.includes('<link rel="canonical" href="https://wesai.onrender.com/privacy" />'));

    const termsHtml = renderPublicShellHtml(BASE_TEMPLATE, {
      pathname: '/terms',
      appUrl: 'https://wesai.onrender.com',
    });

    assert.ok(termsHtml.includes('<title>Terms of Service — WesAI</title>'));
    assert.ok(termsHtml.includes('WesAI Terms of Service'));
    assert.ok(termsHtml.includes('<link rel="canonical" href="https://wesai.onrender.com/terms" />'));
  });

  it('leaves <div id="root"></div> untouched on non-landing routes like /share/abc123', () => {
    const shareHtml = renderPublicShellHtml(BASE_TEMPLATE, {
      pathname: '/share/abc123',
      appUrl: 'https://wesai.onrender.com',
      googleSiteVerification: 'abc',
    });

    assert.ok(shareHtml.includes('<div id="root"></div>'));
    assert.equal(shareHtml.includes('data-ssr='), false);
    assert.ok(shareHtml.includes('<meta name="google-site-verification" content="abc" />'));
  });

  it('generates valid sitemap.xml and robots.txt for WesAI public routes with canonical /vscode-extension', () => {
    const xml = renderSitemapXml('https://wesai.onrender.com/', '2026-12-27');
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
    assert.ok(xml.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
    assert.ok(xml.includes('<loc>https://wesai.onrender.com/</loc>'));
    assert.ok(xml.includes('<loc>https://wesai.onrender.com/vscode-extension</loc>'));
    assert.equal(xml.includes('vscode-extention'), false);
    assert.ok(xml.includes('<loc>https://wesai.onrender.com/privacy</loc>'));
    assert.ok(xml.includes('<loc>https://wesai.onrender.com/terms</loc>'));
    assert.ok(xml.includes('<lastmod>2026-12-27</lastmod>'));

    const robots = renderRobotsTxt();
    assert.ok(robots.includes('User-agent: *'));
    assert.ok(robots.includes('Allow: /'));
    assert.ok(robots.includes('Disallow: /api/'));
    assert.ok(robots.includes('Sitemap: https://wesai.onrender.com/sitemap.xml'));
  });

  it('uses canonical /vscode-extension for route metadata, canonical link, and SSR header nav', () => {
    const meta = getRouteMeta('/vscode-extension');
    assert.equal(meta.canonicalPath, '/vscode-extension');

    const html = renderPublicShellHtml(BASE_TEMPLATE, {
      pathname: '/vscode-extension',
      appUrl: 'https://wesai.onrender.com',
    });
    assert.ok(html.includes('<link rel="canonical" href="https://wesai.onrender.com/vscode-extension" />'));
    assert.ok(html.includes('<meta property="og:url" content="https://wesai.onrender.com/vscode-extension" />'));
    assert.ok(html.includes('href="/vscode-extension"'));
    assert.equal(html.includes('vscode-extention'), false);
  });

  it('includes Contact, Socials, Discord, and GitHub Issues links in the SSR footer across public pages', () => {
    for (const pathname of ['/', '/privacy', '/terms']) {
      const html = renderPublicShellHtml(BASE_TEMPLATE, {
        pathname,
        appUrl: 'https://wesai.onrender.com',
      });
      assert.ok(html.includes('Wesley / WesAI'));
      assert.ok(html.includes('mailto:tsumikageno@gmail.com'));
      assert.ok(html.includes('https://g.dev/kagenotsumi'));
      assert.ok(html.includes('https://x.com/kagenotsumi'));
      assert.ok(html.includes('https://discord.gg/BDKWcSXFx'));
      assert.ok(html.includes('https://github.com/WesAI-Lab/wesai/issues'));
    }
  });

  it('extracts token if full Google Search Console meta tag was pasted into GOOGLE_SITE_VERIFICATION', () => {
    const html = renderPublicShellHtml(BASE_TEMPLATE, {
      pathname: '/',
      appUrl: 'https://wesai.onrender.com',
      googleSiteVerification: '<meta name="google-site-verification" content="gsc-token-xyz" />',
    });
    assert.ok(html.includes('<meta name="google-site-verification" content="gsc-token-xyz" />'));
  });
});
