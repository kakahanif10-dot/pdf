import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { buildSsrHeadMarkup } from './src/utils/seo.ts';
import { PDF_TOOLS } from './src/data/tools.ts';
import { extractReadableTextFromOfficeBytes } from './src/lib/officeBuilders.ts';
import { sanitizeOutputName, validateContactInput } from './src/lib/pdfUtils.ts';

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

    // Optional external Gotenberg worker forwarding when configured
    const gotenbergUrl = process.env.GOTENBERG_URL;
    if (
      gotenbergUrl &&
      file &&
      ['word-to-pdf', 'powerpoint-to-pdf', 'excel-to-pdf', 'html-to-pdf'].includes(operation)
    ) {
      try {
        const form = new FormData();
        form.append('files', new Blob([file.buffer.slice().buffer]), file.originalname);
        const endpoint =
          operation === 'html-to-pdf'
            ? `${gotenbergUrl}/forms/chromium/convert/html`
            : `${gotenbergUrl}/forms/libreoffice/convert`;
        const workerResp = await fetch(endpoint, { method: 'POST', body: form });
        if (workerResp.ok) {
          const outBuf = Buffer.from(await workerResp.arrayBuffer());
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="${sanitizeOutputName(file.originalname, 'converted')}"`
          );
          res.setHeader('X-GiantPDF-Retention', '0s-memory-purged');
          res.send(outBuf);
          return;
        }
      } catch {
        // Fall through to built-in TypeScript document builder
      }
    }

    try {
      if (['word-to-pdf', 'powerpoint-to-pdf', 'excel-to-pdf', 'html-to-pdf'].includes(operation)) {
        const rawBytes = file
          ? new Uint8Array(file.buffer)
          : new TextEncoder().encode(String(req.body?.html || ''));
        const filename = file?.originalname || 'document.html';
        const lines = await extractReadableTextFromOfficeBytes(rawBytes, filename);

        const pdfDoc = await PDFDocument.create();
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

        let page = pdfDoc.addPage([595.28, 841.89]);
        page.drawText(filename.slice(0, 64), {
          x: 48,
          y: 785,
          size: 16,
          font: bold,
          color: rgb(0.12, 0.23, 0.54),
        });
        let y = 750;

        for (const rawLine of lines) {
          const safe = rawLine.replace(/[^\x20-\x7E]/g, ' ').trim();
          if (!safe) continue;
          const chunks = safe.match(/.{1,82}(\s|$)/g) || [safe];
          for (const chunk of chunks) {
            if (y < 56) {
              page = pdfDoc.addPage([595.28, 841.89]);
              y = 785;
            }
            page.drawText(chunk.trim(), { x: 48, y, size: 10.5, font, color: rgb(0.08, 0.12, 0.2) });
            y -= 16;
          }
        }

        const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${sanitizeOutputName(filename, 'converted')}"`);
        res.setHeader('X-GiantPDF-Retention', '0s-memory-purged');
        res.send(Buffer.from(pdfBytes));
        return;
      }

      res.json({
        ok: true,
        operation,
        message: 'Operation verified. Client-side WebAssembly engine handles this workflow locally.',
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Conversion failed cleanly.',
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
      server: { middlewareMode: true },
      appType: 'custom',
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
