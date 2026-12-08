import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import { parsePageRange, sanitizeOutputName } from '../pdfUtils';
import { bytesToBlob, ProcessResult, UploadedDocFile } from './types';

export type SplitOperationMode = 'range' | 'every-page' | 'fixed-chunk' | 'remove' | 'extract';

export interface SplitOptions {
  rangeText?: string;
  selectedPageIndices?: number[];
  chunkSize?: number;
}

/**
 * Pure pdf-lib + JSZip split engine returning raw output bytes for both browser and Node tests.
 */
export async function splitPdfBytes(
  sourceBytes: Uint8Array,
  sourceName: string,
  mode: SplitOperationMode,
  options: SplitOptions,
  onProgress?: (pct: number) => void
): Promise<{
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  pageCount: number;
  summary: string;
}> {
  const src = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const total = src.getPageCount();

  if (mode === 'every-page') {
    const zip = new JSZip();
    for (let i = 0; i < total; i++) {
      const single = await PDFDocument.create();
      const [p] = await single.copyPages(src, [i]);
      single.addPage(p);
      const b = await single.save({ useObjectStreams: true });
      zip.file(`page-${String(i + 1).padStart(3, '0')}.pdf`, b);
      onProgress?.(Math.round(((i + 1) / total) * 100));
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    return {
      bytes: zipBytes,
      filename: sanitizeOutputName(sourceName, 'split-pages', 'zip'),
      mimeType: 'application/zip',
      pageCount: total,
      summary: `Split ${total} pages into individual PDFs inside a ZIP archive.`,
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
      const b = await chunkDoc.save({ useObjectStreams: true });
      zip.file(`part-${String(part).padStart(2, '0')}-pages-${start + 1}-${end}.pdf`, b);
      onProgress?.(Math.round((end / total) * 100));
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    return {
      bytes: zipBytes,
      filename: sanitizeOutputName(sourceName, `split-every-${step}`, 'zip'),
      mimeType: 'application/zip',
      pageCount: total,
      summary: `Split ${total} pages into ${part} PDF bundle(s) (${step} page(s) per file).`,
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
  onProgress?.(100);
  const saved = await out.save({ useObjectStreams: true });

  return {
    bytes: saved,
    filename: sanitizeOutputName(sourceName, mode === 'remove' ? 'trimmed' : 'extracted'),
    mimeType: 'application/pdf',
    pageCount: out.getPageCount(),
    summary: `Created ${out.getPageCount()}-page PDF from ${total} original pages.`,
  };
}

export async function splitOrExtractPdf(
  doc: UploadedDocFile,
  mode: SplitOperationMode,
  options: SplitOptions,
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const result = await splitPdfBytes(doc.bytes, doc.file.name, mode, options, onProgress);
  return {
    blob: bytesToBlob(result.bytes, result.mimeType),
    filename: result.filename,
    mimeType: result.mimeType,
    inputBytes: doc.bytes.byteLength,
    outputBytes: result.bytes.byteLength,
    pageCount: result.pageCount,
    summary: result.summary,
  };
}
