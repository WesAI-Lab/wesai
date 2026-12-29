import { LEGAL_COPY, type LegalDocument } from '../data/legalCopy';

export interface PublicHtmlOptions {
  pathname: string;
  appUrl?: string;
  googleSiteVerification?: string;
}

export interface RouteMeta {
  title: string;
  description: string;
  canonicalPath: string;
  ogType: 'website' | 'article';
}

const DEFAULT_DESCRIPTION =
  'WesAI is a private AI workspace for research, multimodal document analysis, code and HTML artifact building, voice sessions, and personal memory.';

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizePathname(rawPath: string): string {
  const pathOnly = rawPath.split('?')[0]?.split('#')[0] || '/';
  const trimmed = pathOnly.replace(/\/+$/, '');
  return trimmed || '/';
}

export function getRouteMeta(pathname: string): RouteMeta {
  const normalized = normalizePathname(pathname);
  if (normalized === '/privacy') {
    return {
      title: 'Privacy Policy — WesAI',
      description: LEGAL_COPY.privacy.description,
      canonicalPath: '/privacy',
      ogType: 'article',
    };
  }
  if (normalized === '/terms') {
    return {
      title: 'Terms of Service — WesAI',
      description: LEGAL_COPY.terms.description,
      canonicalPath: '/terms',
      ogType: 'article',
    };
  }
  if (normalized === '/vscode-extention' || normalized === '/vscode-extension') {
    return {
      title: 'VS Code Extension — WesAI',
      description:
        'Download the WesAI VS Code extension starter connected to your WesAI streaming workspace with sidebar chat, editor selection prompts, and diagnostics repair.',
      canonicalPath: '/vscode-extention',
      ogType: 'website',
    };
  }
  return {
    title: 'WesAI — AI Research, Document & Artifact Workspace',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: '/',
    ogType: 'website',
  };
}

function buildCanonicalUrl(appUrl: string | undefined, canonicalPath: string): string | null {
  const base = (appUrl || '').trim().replace(/\/+$/, '');
  if (!base) return null;
  if (!/^https?:\/\//i.test(base)) return null;
  return canonicalPath === '/' ? `${base}/` : `${base}${canonicalPath}`;
}

function renderLegalDocumentHtml(doc: LegalDocument): string {
  const otherSlug = doc.id === 'privacy' ? 'terms' : 'privacy';
  const otherTitle = doc.id === 'privacy' ? 'Terms of Service' : 'Privacy Policy';

  const sectionsHtml = doc.sections
    .map((sec) => {
      const paragraphs = (sec.paragraphs || [])
        .map((p) => `<p>${escapeHtml(p)}</p>`)
        .join('');
      const bullets = sec.bullets?.length
        ? `<ul>${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
        : '';
      return `<section id="${escapeHtml(sec.id || '')}"><h2>${escapeHtml(sec.heading)}</h2>${paragraphs}${bullets}</section>`;
    })
    .join('');

  return `<div data-ssr="wesai-legal" style="max-width:820px;margin:0 auto;padding:32px 20px;font-family:'Plus Jakarta Sans',system-ui,sans-serif;line-height:1.65;">
  ${renderPublicSsrHeaderHtml()}
  <main id="main" style="margin-top:28px;">
    <p style="font-size:13px;opacity:0.75;">WesAI · Effective ${escapeHtml(doc.lastUpdated)}</p>
    <h1 style="font-size:32px;line-height:1.2;margin:8px 0 12px;">${escapeHtml(doc.title)}</h1>
    <p>${escapeHtml(doc.description)}</p>
    <p style="margin-top:12px;"><a href="/${otherSlug}">View ${otherTitle}</a></p>
    ${sectionsHtml}
  </main>
  ${renderPublicSsrFooterHtml()}
</div>`;
}

function renderPublicSsrHeaderHtml(): string {
  return `<header style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:24px;padding-bottom:20px;border-bottom:1px solid rgba(128,128,128,0.25);">
    <a href="/" style="font-weight:700;font-size:20px;text-decoration:none;color:inherit;">WesAI</a>
    <nav aria-label="Primary navigation" style="display:flex;flex-wrap:wrap;gap:20px;font-size:14px;">
      <a href="/#workflows">Workflows</a>
      <a href="/#capabilities">Capabilities</a>
      <a href="/vscode-extention">VS Code</a>
      <a href="/privacy">Privacy Policy</a>
      <a href="/terms">Terms of Service</a>
    </nav>
  </header>`;
}

function renderPublicSsrFooterHtml(): string {
  return `<footer style="margin-top:48px;padding-top:20px;border-top:1px solid rgba(128,128,128,0.25);display:flex;flex-wrap:wrap;justify-content:space-between;gap:20px;font-size:14px;">
    <div>
      <strong>WesAI</strong> · Wesley / WesAI · <a href="mailto:tsumikageno@gmail.com">tsumikageno@gmail.com</a>
      <div style="margin-top:4px;opacity:0.8;">A home for support, updates, and feedback.</div>
    </div>
    <nav aria-label="Footer links" style="display:flex;flex-wrap:wrap;gap:16px;align-items:center;">
      <a href="https://g.dev/kagenotsumi" target="_blank" rel="noopener noreferrer">g.dev/kagenotsumi</a>
      <a href="https://x.com/kagenotsumi" target="_blank" rel="noopener noreferrer">x.com/kagenotsumi</a>
      <a href="https://discord.gg/BDKWcSXFx" target="_blank" rel="noopener noreferrer">Discord</a>
      <a href="https://github.com/WesAI-Lab/wesai/issues" target="_blank" rel="noopener noreferrer">GitHub Issues</a>
      <a href="/privacy">Privacy Policy</a>
      <a href="/terms">Terms of Service</a>
    </nav>
  </footer>`;
}

function renderPublicHomeHtml(): string {
  return `<div data-ssr="wesai-home" style="max-width:1120px;margin:0 auto;padding:32px 20px;font-family:'Plus Jakarta Sans',system-ui,sans-serif;line-height:1.6;">
  ${renderPublicSsrHeaderHtml()}
  <main id="main" style="margin-top:40px;">
    <section>
      <p style="font-size:13px;opacity:0.75;">WesAI · Multi-Model AI Workspace</p>
      <h1 style="font-size:40px;line-height:1.15;margin:10px 0 16px;">WesAI is your unified workspace for research, code, and interactive tools.</h1>
      <p style="max-width:680px;font-size:17px;">WesAI helps individuals and teams ask complex questions, analyze PDFs, Word documents, spreadsheets, and slides, generate runnable HTML applications and code artifacts, collaborate via Live voice streaming, and manage personal intelligence memory inside a private Google account workspace.</p>
      <p style="margin-top:20px;">
        <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms of Service</a>
      </p>
    </section>
    <section id="capabilities" style="margin-top:40px;">
      <h2>What You Can Build &amp; Research with WesAI</h2>
      <ul>
        <li><strong>01. Multi-Mode AI Reasoning &amp; Search Grounding:</strong> Switch between fast answers, deep reasoning, cited web search, image generation, and real-time voice chat.</li>
        <li><strong>02. Interactive HTML &amp; Code Artifacts:</strong> Build single-file dashboards, calculators, charts, and code outputs with live preview and version history.</li>
        <li><strong>03. Document &amp; Spreadsheet Analysis:</strong> Upload PDF, DOCX, XLSX, PPTX, CSV, and image files for structured extraction and synthesis.</li>
        <li><strong>04. Personal Memory &amp; Reusable Skills:</strong> Customize response instructions and saved facts with full export and deletion control.</li>
      </ul>
    </section>
    <section id="data-privacy" style="margin-top:40px;">
      <h2>How WesAI Uses Google Sign-In &amp; Protects Your Data</h2>
      <p>WesAI uses Google Sign-In (via Firebase Authentication) solely to authenticate your workspace identity (email address, display name, and optional profile photo) and isolate your private threads, uploaded files, artifacts, and personal memories under your account.</p>
      <p>WesAI does not access your Gmail, Google Drive, or Calendar without explicit opt-in, does not display third-party advertising, and does not sell user data. You can export or delete your data at any time inside Settings or by emailing <a href="mailto:tsumikageno@gmail.com">tsumikageno@gmail.com</a>.</p>
    </section>
  </main>
  ${renderPublicSsrFooterHtml()}
</div>`;
}

function extractVerificationToken(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const contentMatch = trimmed.match(/content=["']([^"']+)["']/i);
  if (contentMatch?.[1]) {
    return contentMatch[1].trim();
  }
  return trimmed;
}

export function renderPublicShellHtml(templateHtml: string, options: PublicHtmlOptions): string {
  const normalizedPath = normalizePathname(options.pathname);
  const meta = getRouteMeta(normalizedPath);
  const canonicalUrl = buildCanonicalUrl(options.appUrl, meta.canonicalPath);
  const verificationToken = extractVerificationToken(options.googleSiteVerification);

  let html = templateHtml;

  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:type" content="${meta.ogType}" />`
  );

  const headInjections: string[] = [];
  if (verificationToken && !/name="google-site-verification"/i.test(html)) {
    headInjections.push(
      `    <meta name="google-site-verification" content="${escapeHtml(verificationToken)}" />`
    );
  }
  if (canonicalUrl) {
    if (!/rel="canonical"/i.test(html)) {
      headInjections.push(`    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`);
    }
    if (!/property="og:url"/i.test(html)) {
      headInjections.push(`    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`);
    }
  }

  if (headInjections.length > 0) {
    html = html.replace('</head>', `${headInjections.join('\n')}\n  </head>`);
  }

  let ssrRootContent = '';
  if (normalizedPath === '/') {
    ssrRootContent = renderPublicHomeHtml();
  } else if (normalizedPath === '/privacy') {
    ssrRootContent = renderLegalDocumentHtml(LEGAL_COPY.privacy);
  } else if (normalizedPath === '/terms') {
    ssrRootContent = renderLegalDocumentHtml(LEGAL_COPY.terms);
  } else if (normalizedPath === '/vscode-extention' || normalizedPath === '/vscode-extension') {
    ssrRootContent = `<div data-ssr="wesai-vscode" style="max-width:1120px;margin:0 auto;padding:32px 20px;font-family:'Plus Jakarta Sans',system-ui,sans-serif;line-height:1.6;">
  ${renderPublicSsrHeaderHtml()}
  <main id="main" style="margin-top:40px;">
    <h1 style="font-size:36px;line-height:1.15;margin:0 0 12px;">WesAI for VS Code</h1>
    <p style="max-width:680px;">Download the native VS Code starter extension wired directly to your WesAI streaming backend, with sidebar chat, editor selection actions, and diagnostics repair.</p>
    <p style="margin-top:20px;"><a href="/api/vscode-extension/download">Download Extension Starter (.zip)</a></p>
  </main>
  ${renderPublicSsrFooterHtml()}
</div>`;
  }

  if (ssrRootContent) {
    html = html.replace(
      /<div id="root"><\/div>/i,
      `<div id="root">${ssrRootContent}</div>`
    );
  }

  return html;
}

const DEFAULT_PUBLIC_ORIGIN = 'https://wesai.onrender.com';

function resolveSitemapOrigin(appUrl: string | undefined): string {
  const candidate = (appUrl || '').trim().replace(/\/+$/, '');
  if (!candidate || !/^https?:\/\//i.test(candidate)) {
    return DEFAULT_PUBLIC_ORIGIN;
  }
  return candidate;
}

export function renderSitemapXml(
  appUrl?: string,
  lastmod: string = new Date().toISOString().slice(0, 10)
): string {
  const origin = resolveSitemapOrigin(appUrl);
  const safeLastmod = /^\d{4}-\d{2}-\d{2}$/.test(lastmod)
    ? lastmod
    : new Date().toISOString().slice(0, 10);

  const routes: Array<{ path: string; changefreq: string; priority: string }> = [
    { path: '/', changefreq: 'weekly', priority: '1.0' },
    { path: '/vscode-extention', changefreq: 'weekly', priority: '0.8' },
    { path: '/privacy', changefreq: 'monthly', priority: '0.7' },
    { path: '/terms', changefreq: 'monthly', priority: '0.5' },
  ];

  const urlEntries = routes
    .map((route) => {
      const loc = route.path === '/' ? `${origin}/` : `${origin}${route.path}`;
      return [
        '  <url>',
        `    <loc>${escapeHtml(loc)}</loc>`,
        `    <lastmod>${safeLastmod}</lastmod>`,
        `    <changefreq>${route.changefreq}</changefreq>`,
        `    <priority>${route.priority}</priority>`,
        '  </url>',
      ].join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urlEntries,
    '</urlset>',
    '',
  ].join('\n');
}

export function renderRobotsTxt(appUrl?: string): string {
  const origin = resolveSitemapOrigin(appUrl);
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

