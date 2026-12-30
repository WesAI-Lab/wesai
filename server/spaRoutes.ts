import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { resolvePublicAppUrl } from './config';
import {
  renderPublicShellHtml,
  renderRobotsTxt,
  renderSitemapXml,
} from '../utils/publicHtmlRenderer';
import {
  isKnownAppRoute,
  isStaticAssetRequestPath,
} from '../utils/redirectUtils';
import { redactStringSecrets } from '../utils/requestLogger';

export async function mountSeoAndSpaRoutes(
  app: express.Express,
  options: { isProduction: boolean; projectRootDir: string }
): Promise<void> {
  const { isProduction, projectRootDir } = options;

  app.get('/sitemap.xml', (req, res) => {
    const xml = renderSitemapXml(resolvePublicAppUrl(req));
    res
      .status(200)
      .set({
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      })
      .send(xml);
  });

  app.get('/robots.txt', (req, res) => {
    const robots = renderRobotsTxt(resolvePublicAppUrl(req));
    res
      .status(200)
      .set({
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      })
      .send(robots);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });

    app.use(async (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (req.path.startsWith('/api/') || isStaticAssetRequestPath(req.path)) {
        next();
        return;
      }
      const acceptHeader = String(req.headers.accept || '');
      if (
        acceptHeader &&
        !acceptHeader.includes('text/html') &&
        !acceptHeader.includes('*/*')
      ) {
        next();
        return;
      }
      try {
        const templatePath = path.resolve(projectRootDir, 'index.html');
        const rawTemplate = readFileSync(templatePath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const rendered = renderPublicShellHtml(transformed, {
          pathname: req.path,
          appUrl: resolvePublicAppUrl(req),
          googleSiteVerification: process.env.GOOGLE_SITE_VERIFICATION,
        });
        const status = isKnownAppRoute(req.path) ? 200 : 404;
        res
          .status(status)
          .set({
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache',
          })
          .end(rendered);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(projectRootDir, 'dist');
    const distIndexPath = path.join(distDir, 'index.html');
    const cachedDistIndex = existsSync(distIndexPath)
      ? readFileSync(distIndexPath, 'utf8')
      : '';

    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          const normalizedFile = filePath.replace(/\\/g, '/');
          if (
            normalizedFile.endsWith('/index.html') ||
            normalizedFile.endsWith('/sw.js') ||
            normalizedFile.endsWith('/manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (normalizedFile.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );

    app.use((req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      if (isStaticAssetRequestPath(req.path)) {
        res
          .status(404)
          .set({ 'Cache-Control': 'no-store' })
          .type('text/plain')
          .send('Not found');
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const template = cachedDistIndex || readFileSync(distIndexPath, 'utf8');
      const rendered = renderPublicShellHtml(template, {
        pathname: req.path,
        appUrl: resolvePublicAppUrl(req),
        googleSiteVerification: process.env.GOOGLE_SITE_VERIFICATION,
      });
      const status = isKnownAppRoute(req.path) ? 200 : 404;
      res
        .status(status)
        .set({
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
        })
        .end(rendered);
    });
  }
}

export function createGlobalErrorHandler(isProduction: boolean): express.ErrorRequestHandler {
  return (err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    const requestId = res.locals?.requestId;
    const safeMsg = redactStringSecrets(String(err?.message || 'Internal server error'));
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'error',
        event: 'express_unhandled_error',
        requestId,
        method: req.method,
        path: req.path,
        status,
        error: safeMsg,
      })
    );
    if (res.headersSent) return;
    if (req.path.startsWith('/api/')) {
      res.status(status).json({
        error: isProduction && status >= 500 ? 'Internal server error' : safeMsg,
        requestId,
      });
      return;
    }
    res
      .status(status)
      .set({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      .send(
        isProduction && status >= 500
          ? 'Something went wrong. Please reload the page.'
          : safeMsg
      );
  };
}
