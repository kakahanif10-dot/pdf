import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { buildSsrHeadMarkup } from './src/utils/seo.ts';
import { PDF_TOOLS } from './src/data/tools.ts';
import { ConversionUnavailableError, executeServerConversion } from './src/server/convertCore.ts';
import { validateContactInput } from './src/lib/pdfUtils.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

function injectHeadMarkup(templateHtml: string, pathname: string): string {
  const ssrMarkup = buildSsrHeadMarkup(pathname);
  // Strip default title/description/og/twitter/canonical before injecting route-specific tags
  const cleaned = templateHtml
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta[^>]+name="description"[^>]*>/i, '')
    .replace(/<meta[^>]+property="og:(?:title|description)"[^>]*>/gi, '')
    .replace(/<meta[^>]+name="twitter:(?:title|description)"[^>]*>/gi, '')
    .replace(/<link[^>]+rel="canonical"[^>]*>/i, '');
  return cleaned.replace('<!--SSR_HEAD_META-->', ssrMarkup);
}

async function createServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'giantpdf', timestamp: new Date().toISOString() });
  });

  // Serve Tesseract worker, WASM core, and traineddata locally so OCR works without external CDN
  const allowedTessLangs = new Set(['eng', 'spa', 'fra', 'deu', 'por', 'ita']);
  app.get('/tesseract/worker.min.js', (_req, res) => {
    res.sendFile(path.resolve(__dirname, 'node_modules/tesseract.js/dist/worker.min.js'));
  });
  app.use('/tesseract/core', express.static(path.resolve(__dirname, 'node_modules/tesseract.js-core')));
  app.get('/tessdata/:filename', (req, res) => {
    const match = String(req.params.filename || '').match(/^([a-z]{3})\.traineddata\.gz$/);
    if (!match || !allowedTessLangs.has(match[1])) {
      res.status(404).end('Language data not found');
      return;
    }
    const lang = match[1];
    res.setHeader('Content-Type', 'application/octet-stream');
    res.sendFile(path.resolve(__dirname, `node_modules/@tesseract.js-data/${lang}/4.0.0/${lang}.traineddata.gz`));
  });

  app.post('/api/contact', (req, res) => {
    const body = req.body || {};
    const validation = validateContactInput({
      name: String(body.name || ''),
      email: String(body.email || ''),
      subject: String(body.subject || ''),
      message: String(body.message || ''),
    });
    if (!validation.valid) {
      res.status(400).json({ ok: false, errors: validation.errors });
      return;
    }
    const ticketId = `GP-${Date.now().toString(36).toUpperCase()}`;
    res.json({
      ok: true,
      ticketId,
      message: 'Support request received. Our team responds within 4 business hours.',
    });
  });

  // Server conversion endpoints ready for Gotenberg / LibreOffice worker integration
  app.post('/api/convert/:operation', upload.single('file'), async (req, res) => {
    const operation = String(req.params.operation || '');
    const file = req.file;

    if (!file && !req.body?.html) {
      res.status(400).json({ error: 'No file or HTML payload supplied for conversion.' });
      return;
    }

    try {
      const converted = await executeServerConversion(
        operation,
        file ? { buffer: new Uint8Array(file.buffer), originalname: file.originalname } : undefined,
        req.body?.html ? String(req.body.html) : undefined
      );
      if (converted.kind === 'pdf' && converted.pdfBuffer && converted.filename) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${converted.filename}"`);
        res.setHeader('X-GiantPDF-Retention', '0s-memory-purged');
        res.send(converted.pdfBuffer);
        return;
      }
      res.json(converted.json);
    } catch (err) {
      res.status(err instanceof ConversionUnavailableError ? 503 : 500).json({
        error: err instanceof ConversionUnavailableError ? err.message : 'Conversion failed.',
      });
    }
  });

  // Dynamic XML Sitemap covering all 28 tool pages + static pages
  app.get('/sitemap.xml', (_req, res) => {
    const staticPaths = ['/', '/about', '/privacy-policy', '/terms', '/cookies', '/contact', '/pricing', '/blog'];
    const allPaths = [...staticPaths, ...PDF_TOOLS.map((t) => `/${t.slug}`)];
    const urls = allPaths
      .map(
        (p) => `  <url>
    <loc>https://giantpdf.com${p}</loc>
    <changefreq>${p === '/' ? 'daily' : 'weekly'}</changefreq>
    <priority>${p === '/' ? '1.0' : PDF_TOOLS.some((t) => `/${t.slug}` === p) ? '0.9' : '0.7'}</priority>
  </url>`
      )
      .join('\n');

    res.setHeader('Content-Type', 'application/xml');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`);
  });

  app.get('/robots.txt', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain');
    res.send(`User-agent: *\nAllow: /\nSitemap: https://giantpdf.com/sitemap.xml\n`);
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, ws: false, hmr: false },
      appType: 'custom',
    });

    // Serve Vite client style/HMR-noop helpers without opening an unreachable HMR WebSocket
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(`const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const parsed = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (parsed.search ? '&' + parsed.search.slice(1) : '') + (parsed.hash || '');
}
const BaseHTMLElement = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
export class ErrorOverlay extends BaseHTMLElement {}
`);
    });

    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      try {
        const pathname = req.originalUrl.split('?')[0] || '/';
        const rawHtml = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
        const withSeo = injectHeadMarkup(rawHtml, pathname);
        const transformed = await vite.transformIndexHtml(req.originalUrl, withSeo);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.use('*', (req, res) => {
      const pathname = req.originalUrl.split('?')[0] || '/';
      const distHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
      res.status(200).set({ 'Content-Type': 'text/html' }).end(injectHeadMarkup(distHtml, pathname));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`GiantPDF server listening on http://0.0.0.0:${port}`);
  });
}

createServer();
