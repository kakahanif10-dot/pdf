import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ExtractedPageContent } from '../officeBuilders';
import { analyzePdfDocumentLayout, type AnalyzedPageLayout } from '../layoutAnalyzer';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

export async function renderPdfThumbnails(
  bytes: Uint8Array,
  scale = 0.45,
  maxPages = 40
): Promise<{ pageCount: number; thumbnails: string[] }> {
  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;
  const limit = Math.min(pageCount, maxPages);
  const thumbnails: string[] = [];

  for (let i = 1; i <= limit; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    thumbnails.push(canvas.toDataURL('image/jpeg', 0.8));
  }

  return { pageCount, thumbnails };
}

export async function renderSinglePageDataUrl(
  bytes: Uint8Array,
  pageNumber1Based: number,
  scale = 1.4
): Promise<string> {
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const safePage = Math.max(1, Math.min(pageNumber1Based, pdf.numPages));
  const page = await pdf.getPage(safePage);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  return canvas.toDataURL('image/png');
}

export async function extractPdfLayoutByPage(
  bytes: Uint8Array,
  options?: { includeVisualSnapshots?: boolean; snapshotScale?: number }
): Promise<AnalyzedPageLayout[]> {
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const analyzed = await analyzePdfDocumentLayout(pdf);

  if (options?.includeVisualSnapshots && typeof document !== 'undefined') {
    const scale = options.snapshotScale ?? 1.4;
    for (const pageInfo of analyzed) {
      if (pageInfo.blocks.length === 0 || pageInfo.hasRasterImages || pageInfo.hasVectorGraphics) {
        try {
          const page = await pdf.getPage(pageInfo.pageNumber);
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (ctx) {
            canvas.width = Math.max(1, Math.floor(viewport.width));
            canvas.height = Math.max(1, Math.floor(viewport.height));
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
            pageInfo.snapshotDataUrl = canvas.toDataURL('image/jpeg', 0.88);
          }
        } catch {
          // Visual snapshot optional
        }
      }
    }
  }

  return analyzed;
}

export async function extractPdfTextByPage(bytes: Uint8Array): Promise<ExtractedPageContent[]> {
  const analyzed = await extractPdfLayoutByPage(bytes);
  return analyzed.map((p) => ({
    pageNumber: p.pageNumber,
    lines: p.lines,
  }));
}

export { pdfjsLib };
