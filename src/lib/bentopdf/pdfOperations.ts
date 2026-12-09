import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import { parsePageRange, sanitizeOutputName } from '../pdfUtils';
import { loadPdfDocumentWithBento } from './qpdfEngine';

export interface BentoMergeSource {
  id: string;
  name: string;
  bytes: Uint8Array;
}

export interface BentoOrderedPage {
  docId: string;
  pageIndex: number;
  rotation?: number;
}

/**
 * BentoPDF Merge & Organize Engine (pdf-lib + QPDF structural repair on load).
 */
export async function bentoMergePdfs(
  sources: BentoMergeSource[],
  orderedPages?: BentoOrderedPage[],
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number; inputBytes: number }> {
  if (!sources.length) {
    throw new Error('Upload at least one PDF document to merge.');
  }

  const outDoc = await PDFDocument.create();
  const docMap = new Map<string, PDFDocument>();
  let inputBytes = 0;

  for (const src of sources) {
    inputBytes += src.bytes.byteLength;
    docMap.set(src.id, await loadPdfDocumentWithBento(src.bytes));
  }

  const sequence: BentoOrderedPage[] =
    orderedPages && orderedPages.length > 0
      ? orderedPages
      : sources.flatMap((src) => {
          const d = docMap.get(src.id)!;
          return d.getPageIndices().map((pageIndex) => ({ docId: src.id, pageIndex, rotation: 0 }));
        });

  if (!sequence.length) {
    throw new Error('Select at least one page to include in the merged PDF.');
  }

  const total = sequence.length;
  for (let i = 0; i < total; i++) {
    const item = sequence[i];
    const srcDoc = docMap.get(item.docId);
    if (!srcDoc) continue;
    if (item.pageIndex < 0 || item.pageIndex >= srcDoc.getPageCount()) continue;

    const [copied] = await outDoc.copyPages(srcDoc, [item.pageIndex]);
    if (item.rotation) {
      const prev = copied.getRotation().angle;
      copied.setRotation(degrees(((prev + item.rotation) % 360 + 360) % 360));
    }
    outDoc.addPage(copied);
    onProgress?.(Math.round(((i + 1) / total) * 100));
  }

  if (outDoc.getPageCount() === 0) {
    throw new Error('No valid pages found to merge.');
  }

  outDoc.setProducer('BentoPDF Merge Engine');
  outDoc.setCreator('BentoPDF');
  const bytes = new Uint8Array(await outDoc.save({ addDefaultPage: false, useObjectStreams: true }));
  return { bytes, pageCount: outDoc.getPageCount(), inputBytes };
}

export type BentoSplitMode = 'range' | 'every-page' | 'fixed-chunk' | 'remove' | 'extract';

export interface BentoSplitOptions {
  rangeText?: string;
  selectedPageIndices?: number[];
  chunkSize?: number;
}

/**
 * BentoPDF Split / Extract / Remove Pages Engine.
 */
export async function bentoSplitPdf(
  sourceBytes: Uint8Array,
  sourceName: string,
  mode: BentoSplitMode,
  options: BentoSplitOptions,
  onProgress?: (pct: number) => void
): Promise<{
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  pageCount: number;
  summary: string;
}> {
  const src = await loadPdfDocumentWithBento(sourceBytes);
  const total = src.getPageCount();

  if (mode === 'every-page') {
    const zip = new JSZip();
    for (let i = 0; i < total; i++) {
      const single = await PDFDocument.create();
      const [p] = await single.copyPages(src, [i]);
      single.addPage(p);
      const b = new Uint8Array(await single.save({ useObjectStreams: true }));
      zip.file(`page-${String(i + 1).padStart(3, '0')}.pdf`, b);
      onProgress?.(Math.round(((i + 1) / total) * 100));
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    return {
      bytes: zipBytes,
      filename: sanitizeOutputName(sourceName, 'split-pages', 'zip'),
      mimeType: 'application/zip',
      pageCount: total,
      summary: `Split ${total} pages into individual PDFs inside a ZIP archive via BentoPDF Engine.`,
    };
  }

  if (mode === 'fixed-chunk') {
    const step = Math.max(1, Math.min(total, Math.floor(options.chunkSize || 1)));
    const zip = new JSZip();
    let part = 0;
    for (let start = 0; start < total; start += step) {
      part += 1;
      const end = Math.min(total, start + step);
      const chunkIndices = Array.from({ length: end - start }, (_, k) => start + k);
      const chunkDoc = await PDFDocument.create();
      const copied = await chunkDoc.copyPages(src, chunkIndices);
      copied.forEach((p) => chunkDoc.addPage(p));
      const b = new Uint8Array(await chunkDoc.save({ useObjectStreams: true }));
      zip.file(`part-${String(part).padStart(2, '0')}-pages-${start + 1}-${end}.pdf`, b);
      onProgress?.(Math.round((end / total) * 100));
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    return {
      bytes: zipBytes,
      filename: sanitizeOutputName(sourceName, `split-every-${step}`, 'zip'),
      mimeType: 'application/zip',
      pageCount: total,
      summary: `Split ${total} pages into ${part} PDF bundle(s) (${step} page(s) per file) via BentoPDF Engine.`,
    };
  }

  let targetIndices: number[] = [];
  if (mode === 'range') {
    const parsed = parsePageRange(options.rangeText || `1-${total}`, total);
    if (parsed.error) throw new Error(parsed.error);
    targetIndices = parsed.indices;
  } else if (mode === 'extract') {
    targetIndices = (options.selectedPageIndices || []).filter((i) => i >= 0 && i < total);
    if (targetIndices.length === 0) throw new Error('Select at least one page to extract.');
  } else {
    const toRemove = new Set(options.selectedPageIndices || []);
    targetIndices = Array.from({ length: total }, (_, i) => i).filter((i) => !toRemove.has(i));
    if (targetIndices.length === 0) throw new Error('You cannot remove every page from the PDF.');
  }

  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, targetIndices);
  copied.forEach((p) => out.addPage(p));
  out.setProducer('BentoPDF Split Engine');
  onProgress?.(100);
  const saved = new Uint8Array(await out.save({ useObjectStreams: true }));

  return {
    bytes: saved,
    filename: sanitizeOutputName(sourceName, mode === 'remove' ? 'trimmed' : 'extracted'),
    mimeType: 'application/pdf',
    pageCount: out.getPageCount(),
    summary: `Created ${out.getPageCount()}-page PDF from ${total} original pages via BentoPDF Engine.`,
  };
}

/**
 * BentoPDF Rotate Engine supporting per-page and arbitrary-angle rotation.
 */
export async function bentoRotatePdfPages(
  sourceBytes: Uint8Array,
  rotations: Record<number, number>,
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const srcDoc = await loadPdfDocumentWithBento(sourceBytes);
  const newPdfDoc = await PDFDocument.create();
  const pageCount = srcDoc.getPageCount();

  for (let i = 0; i < pageCount; i++) {
    const originalPage = srcDoc.getPage(i);
    const delta = rotations[i] || 0;
    const currentRotation = originalPage.getRotation().angle;
    const totalRotation = ((currentRotation + delta) % 360 + 360) % 360;

    if (totalRotation % 90 === 0) {
      const [copiedPage] = await newPdfDoc.copyPages(srcDoc, [i]);
      copiedPage.setRotation(degrees(totalRotation));
      newPdfDoc.addPage(copiedPage);
    } else {
      const embeddedPage = await newPdfDoc.embedPage(originalPage);
      const { width, height } = embeddedPage.scale(1);
      const angleRad = (totalRotation * Math.PI) / 180;
      const absCos = Math.abs(Math.cos(angleRad));
      const absSin = Math.abs(Math.sin(angleRad));
      const newWidth = width * absCos + height * absSin;
      const newHeight = width * absSin + height * absCos;
      const newPage = newPdfDoc.addPage([newWidth, newHeight]);
      const x =
        newWidth / 2 -
        ((width / 2) * Math.cos(angleRad) - (height / 2) * Math.sin(angleRad));
      const y =
        newHeight / 2 -
        ((width / 2) * Math.sin(angleRad) + (height / 2) * Math.cos(angleRad));
      newPage.drawPage(embeddedPage, {
        x,
        y,
        width,
        height,
        rotate: degrees(totalRotation),
      });
    }
    onProgress?.(Math.round(((i + 1) / Math.max(1, pageCount)) * 100));
  }

  newPdfDoc.setProducer('BentoPDF Rotate Engine');
  const bytes = new Uint8Array(await newPdfDoc.save({ useObjectStreams: true }));
  return { bytes, pageCount };
}

export type BentoPageNumberPosition =
  | 'bottom-center'
  | 'bottom-left'
  | 'bottom-right'
  | 'top-center'
  | 'top-left'
  | 'top-right';

export interface BentoPageNumberOptions {
  position: BentoPageNumberPosition;
  startNumber: number;
  fontSize: number;
  format: 'number-only' | 'page-x-of-n';
  color?: { r: number; g: number; b: number };
}

/**
 * BentoPDF Add Page Numbers Engine (CropBox & MediaBox offset aware).
 */
export async function bentoAddPageNumbers(
  pdfBytes: Uint8Array,
  options: BentoPageNumberOptions,
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const pdfDoc = await loadPdfDocumentWithBento(pdfBytes);
  const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pages = pdfDoc.getPages();
  const totalPages = pages.length;
  const color = options.color || { r: 0.15, g: 0.2, b: 0.3 };

  for (let i = 0; i < totalPages; i++) {
    const page = pages[i];
    const mediaBox = page.getMediaBox();
    const cropBox = page.getCropBox();
    const bounds = cropBox || mediaBox;
    const width = bounds.width;
    const height = bounds.height;
    const xOffset = bounds.x || 0;
    const yOffset = bounds.y || 0;

    const num = options.startNumber + i;
    const totalEnd = options.startNumber + totalPages - 1;
    const pageNumText =
      options.format === 'page-x-of-n' ? `Page ${num} of ${totalEnd}` : `${num}`;
    const textWidth = helveticaFont.widthOfTextAtSize(pageNumText, options.fontSize);
    const textHeight = options.fontSize;

    const horizontalMargin = Math.max(8, Math.min(40, width * 0.04));
    const verticalMargin = Math.max(8, Math.min(40, height * 0.04));
    const safeHorizontalMargin = Math.max(horizontalMargin, textWidth / 2 + 3);
    const safeVerticalMargin = Math.max(verticalMargin, textHeight + 3);

    let x = 0;
    let y = 0;
    switch (options.position) {
      case 'bottom-center':
        x =
          Math.max(
            safeHorizontalMargin,
            Math.min(width - safeHorizontalMargin - textWidth, (width - textWidth) / 2)
          ) + xOffset;
        y = safeVerticalMargin + yOffset;
        break;
      case 'bottom-left':
        x = safeHorizontalMargin + xOffset;
        y = safeVerticalMargin + yOffset;
        break;
      case 'bottom-right':
        x = Math.max(safeHorizontalMargin, width - safeHorizontalMargin - textWidth) + xOffset;
        y = safeVerticalMargin + yOffset;
        break;
      case 'top-center':
        x =
          Math.max(
            safeHorizontalMargin,
            Math.min(width - safeHorizontalMargin - textWidth, (width - textWidth) / 2)
          ) + xOffset;
        y = height - safeVerticalMargin - textHeight + yOffset;
        break;
      case 'top-left':
        x = safeHorizontalMargin + xOffset;
        y = height - safeVerticalMargin - textHeight + yOffset;
        break;
      case 'top-right':
        x = Math.max(safeHorizontalMargin, width - safeHorizontalMargin - textWidth) + xOffset;
        y = height - safeVerticalMargin - textHeight + yOffset;
        break;
    }

    x = Math.max(xOffset + 3, Math.min(xOffset + width - textWidth - 3, x));
    y = Math.max(yOffset + 3, Math.min(yOffset + height - textHeight - 3, y));

    page.drawText(pageNumText, {
      x,
      y,
      font: helveticaFont,
      size: options.fontSize,
      color: rgb(color.r, color.g, color.b),
    });
    onProgress?.(Math.round(((i + 1) / Math.max(1, totalPages)) * 100));
  }

  pdfDoc.setProducer('BentoPDF Page Numbering Engine');
  const bytes = new Uint8Array(await pdfDoc.save({ useObjectStreams: true }));
  return { bytes, pageCount: totalPages };
}

export interface BentoTextWatermarkOptions {
  text: string;
  fontSize: number;
  colorHex: string;
  opacity: number;
  rotation: number;
  x?: number;
  y?: number;
  pageIndices?: number[];
  tile?: boolean;
  tileGapX?: number;
  tileGapY?: number;
}

function parseHexRgb(colorHex: string): { r: number; g: number; b: number } {
  const hex = colorHex.replace('#', '');
  return {
    r: parseInt(hex.slice(0, 2) || '1E', 16) / 255,
    g: parseInt(hex.slice(2, 4) || '3A', 16) / 255,
    b: parseInt(hex.slice(4, 6) || '8A', 16) / 255,
  };
}

function computeTileCenters(params: {
  pageWidth: number;
  pageHeight: number;
  itemWidth: number;
  itemHeight: number;
  angle: number;
  gapX: number;
  gapY: number;
}): Array<{ x: number; y: number }> {
  const rad = (params.angle * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const bboxW = params.itemWidth * cos + params.itemHeight * sin;
  const bboxH = params.itemWidth * sin + params.itemHeight * cos;
  const stepX = Math.max(48, bboxW * (1 + params.gapX));
  const stepY = Math.max(48, bboxH * (1 + params.gapY));

  const centers: Array<{ x: number; y: number }> = [];
  for (let y = stepY / 2; y < params.pageHeight + stepY / 2; y += stepY) {
    for (let x = stepX / 2; x < params.pageWidth + stepX / 2; x += stepX) {
      centers.push({ x, y });
    }
  }
  return centers;
}

/**
 * BentoPDF Add Watermark Engine (centered rotation trigonometry + optional tiling).
 */
export async function bentoAddTextWatermark(
  pdfBytes: Uint8Array,
  options: BentoTextWatermarkOptions,
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const pdfDoc = await loadPdfDocumentWithBento(pdfBytes);
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();
  const text = options.text.trim() || 'CONFIDENTIAL';
  const color = parseHexRgb(options.colorHex || '#E5322D');
  const posX = options.x ?? 0.5;
  const posY = options.y ?? 0.5;
  const textWidth = font.widthOfTextAtSize(text, options.fontSize);
  const textHeight = options.fontSize * 0.72;
  const rad = (options.rotation * Math.PI) / 180;
  const halfW = textWidth / 2;
  const halfH = textHeight / 2;
  const targetIndices = options.pageIndices ?? pages.map((_, i) => i);

  for (let idxPos = 0; idxPos < targetIndices.length; idxPos++) {
    const pageIdx = targetIndices[idxPos];
    const page = pages[pageIdx];
    if (!page) continue;
    const { width, height } = page.getSize();
    const centers = options.tile
      ? computeTileCenters({
          pageWidth: width,
          pageHeight: height,
          itemWidth: textWidth,
          itemHeight: textHeight,
          angle: options.rotation,
          gapX: options.tileGapX ?? 0.25,
          gapY: options.tileGapY ?? 0.75,
        })
      : [{ x: posX * width, y: posY * height }];

    for (const { x: cx, y: cy } of centers) {
      page.drawText(text, {
        x: cx - Math.cos(rad) * halfW + Math.sin(rad) * halfH,
        y: cy - Math.sin(rad) * halfW - Math.cos(rad) * halfH,
        size: options.fontSize,
        font,
        color: rgb(color.r, color.g, color.b),
        opacity: options.opacity,
        rotate: degrees(options.rotation),
      });
    }
    onProgress?.(Math.round(((idxPos + 1) / Math.max(1, targetIndices.length)) * 100));
  }

  pdfDoc.setProducer('BentoPDF Watermark Engine');
  const bytes = new Uint8Array(await pdfDoc.save({ useObjectStreams: true }));
  return { bytes, pageCount: pages.length };
}

/**
 * BentoPDF Crop PDF Engine (CropBox & MediaBox margin trimming).
 */
export async function bentoCropPdf(
  pdfBytes: Uint8Array,
  margins: { top: number; right: number; bottom: number; left: number },
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const pdfDoc = await loadPdfDocumentWithBento(pdfBytes);
  const pages = pdfDoc.getPages();

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const { width, height } = page.getSize();
    const cropWidth = width - margins.left - margins.right;
    const cropHeight = height - margins.top - margins.bottom;
    if (cropWidth <= 12 || cropHeight <= 12) {
      throw new Error('Crop margins exceed page dimensions.');
    }
    page.setCropBox(margins.left, margins.bottom, cropWidth, cropHeight);
    page.setMediaBox(margins.left, margins.bottom, cropWidth, cropHeight);
    onProgress?.(Math.round(((i + 1) / Math.max(1, pages.length)) * 100));
  }

  pdfDoc.setProducer('BentoPDF Crop Engine');
  const bytes = new Uint8Array(await pdfDoc.save({ useObjectStreams: true }));
  return { bytes, pageCount: pages.length };
}
