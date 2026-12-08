import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ExtractedPageContent } from '../officeBuilders';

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

export async function extractPdfTextByPage(bytes: Uint8Array): Promise<ExtractedPageContent[]> {
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const pages: ExtractedPageContent[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = item.str;
      } else {
        currentLine += (currentLine && item.str ? ' ' : '') + item.str;
      }
      lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());
    pages.push({ pageNumber: i, lines });
  }
  return pages;
}

export { pdfjsLib };
