import { PDFDocument, rgb } from 'pdf-lib';
import {
  bentoAddPageNumbers,
  bentoAddTextWatermark,
  bentoApplyOverlays,
  bentoCompareDocumentLines,
  bentoConvertToPdfA,
  bentoCropPdf,
  bentoCryptographicSignPdf,
  bentoEnsureSearchablePdfNode,
  bentoMergePdfs,
  bentoRedactDocumentData,
  bentoRotatePdfPages,
  bentoSplitPdf,
  compressWithBentoHyper,
  decryptPdfWithBentoQpdf,
  encryptPdfWithBentoQpdf,
  loadPdfDocumentWithBento,
  parseBentoPfxCertificate,
  repairPdfWithBentoQpdf,
  type BentoMergeSource,
  type BentoOrderedPage,
  type BentoPageNumberPosition,
  type BentoSignatureOverlay,
  type BentoSplitMode,
} from '../lib/bentopdf/index.ts';
import { imagesBytesToPdf, type RawImageInput } from '../lib/pdf-engine/jpgToPdf.ts';
import { rawPixelsToPngBytes } from '../lib/pngEncoder.ts';
import { convertRichDocumentToPdf } from '../lib/richPdfRenderer.ts';
import { CompressionLevel, sanitizeOutputName } from '../lib/pdfUtils.ts';
import { detectNativeCapabilities } from './capabilities.ts';
import { renderPdfPagesToJpegZipWithGhostscript } from './engines/ghostscriptEngine.ts';
import { convertPdfToOfficeSpatialNode } from './engines/layoutReconstructionEngine.ts';
import {
  convertHtmlWithChromium,
  convertOfficeWithLibreOffice,
  convertPdfWithPythonWorker,
  ocrWithOcrmypdf,
} from './engines/nativeCommandEngine.ts';

export const SERVER_CONVERT_OPERATIONS = new Set([
  // ORGANIZE PDF (5)
  'merge-pdf',
  'split-pdf',
  'remove-pages',
  'extract-pages',
  'organize-pdf',
  // OPTIMIZE PDF (3)
  'compress-pdf',
  'repair-pdf',
  'ocr-pdf',
  // CONVERT TO PDF (5)
  'jpg-to-pdf',
  'word-to-pdf',
  'powerpoint-to-pdf',
  'excel-to-pdf',
  'html-to-pdf',
  // CONVERT FROM PDF (5)
  'pdf-to-jpg',
  'pdf-to-word',
  'pdf-to-powerpoint',
  'pdf-to-excel',
  'pdf-to-pdfa',
  // EDIT PDF (5)
  'rotate-pdf',
  'add-page-numbers',
  'watermark-pdf',
  'crop-pdf',
  'edit-pdf',
  // PDF SECURITY (5)
  'unlock-pdf',
  'protect-pdf',
  'sign-pdf',
  'redact-pdf',
  'compare-pdf',
]);

export type PipelineStage =
  | 'Uploading'
  | 'Analyzing Layout'
  | 'Reconstructing Elements'
  | 'Finalizing File'
  | 'Ready'
  | 'Failed';

export interface ConvertFilePayload {
  buffer: Uint8Array;
  originalname: string;
  mimeType?: string;
}

export interface ConvertOptions {
  files?: ConvertFilePayload[];
  compressionLevel?: CompressionLevel;
  grayscale?: boolean;
  ocrLanguage?: string;
  password?: string;
  ownerPassword?: string;
  dpi?: number;
  splitMode?: BentoSplitMode;
  rangeText?: string;
  chunkSize?: number;
  selectedPageIndices?: number[];
  orderedPages?: BentoOrderedPage[];
  rotations?: Record<number, number>;
  pageSize?: 'a4' | 'letter' | 'fit';
  orientation?: 'portrait' | 'landscape';
  margin?: number;
  pageNumPos?: BentoPageNumberPosition;
  pageNumStart?: number;
  pageNumSize?: number;
  pageNumFormat?: 'number-only' | 'page-x-of-n';
  watermarkText?: string;
  watermarkOpacity?: number;
  watermarkRotation?: number;
  watermarkSize?: number;
  watermarkColor?: string;
  watermarkTile?: boolean;
  cropMargins?: { top: number; right: number; bottom: number; left: number };
  annotations?: BentoSignatureOverlay[];
  redactTerms?: string[];
  pfxBase64?: string;
  pfxPassword?: string;
  signMeta?: { reason?: string; location?: string; contactInfo?: string; name?: string };
}

export interface ConvertOperationResult {
  kind: 'pdf' | 'binary' | 'json';
  pdfBuffer?: Buffer;
  binaryBuffer?: Buffer;
  mimeType?: string;
  filename?: string;
  pageCount?: number;
  extractedText?: string;
  engineUsed?: string;
  summary?: string;
  json?: Record<string, unknown>;
}

function tryParseJson<T>(val: unknown): T | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  if (typeof val !== 'string') return val as T;
  try {
    return JSON.parse(val) as T;
  } catch {
    return undefined;
  }
}

export function parseConvertRequestOptions(body: Record<string, unknown> | undefined): ConvertOptions {
  if (!body) return {};
  const nested = tryParseJson<Record<string, unknown>>(body.options) || {};
  const merged: Record<string, unknown> = { ...nested, ...body };

  const num = (v: unknown): number | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    const parsed = Number(v);
    return Number.isFinite(parsed) ? parsed : undefined;
  };
  const str = (v: unknown): string | undefined =>
    v !== undefined && v !== null && String(v).length > 0 ? String(v) : undefined;
  const bool = (v: unknown): boolean | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v === 'boolean') return v;
    return String(v) === 'true' || String(v) === '1';
  };

  let redactTerms = tryParseJson<string[]>(merged.redactTerms);
  if (!redactTerms && typeof merged.redactTerms === 'string' && merged.redactTerms.trim()) {
    redactTerms = merged.redactTerms
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  return {
    compressionLevel: str(merged.compressionLevel) as CompressionLevel | undefined,
    grayscale: bool(merged.grayscale),
    ocrLanguage: str(merged.ocrLanguage),
    password: str(merged.password),
    ownerPassword: str(merged.ownerPassword),
    dpi: num(merged.dpi),
    splitMode: str(merged.splitMode) as BentoSplitMode | undefined,
    rangeText: str(merged.rangeText),
    chunkSize: num(merged.chunkSize),
    selectedPageIndices: tryParseJson<number[]>(merged.selectedPageIndices),
    orderedPages: tryParseJson<BentoOrderedPage[]>(merged.orderedPages),
    rotations: tryParseJson<Record<number, number>>(merged.rotations),
    pageSize: str(merged.pageSize) as 'a4' | 'letter' | 'fit' | undefined,
    orientation: str(merged.orientation) as 'portrait' | 'landscape' | undefined,
    margin: num(merged.margin),
    pageNumPos: str(merged.pageNumPos) as BentoPageNumberPosition | undefined,
    pageNumStart: num(merged.pageNumStart),
    pageNumSize: num(merged.pageNumSize),
    pageNumFormat: str(merged.pageNumFormat) as 'number-only' | 'page-x-of-n' | undefined,
    watermarkText: str(merged.watermarkText),
    watermarkOpacity: num(merged.watermarkOpacity),
    watermarkRotation: num(merged.watermarkRotation),
    watermarkSize: num(merged.watermarkSize),
    watermarkColor: str(merged.watermarkColor),
    watermarkTile: bool(merged.watermarkTile),
    cropMargins: tryParseJson<{ top: number; right: number; bottom: number; left: number }>(
      merged.cropMargins
    ),
    annotations: tryParseJson<BentoSignatureOverlay[]>(merged.annotations),
    redactTerms,
    pfxBase64: str(merged.pfxBase64),
    pfxPassword: str(merged.pfxPassword),
    signMeta: tryParseJson<{ reason?: string; location?: string; contactInfo?: string; name?: string }>(
      merged.signMeta
    ),
  };
}

async function extractPdfLinesPerPageNode(pdfBytes: Uint8Array): Promise<Array<{ pageNumber: number; lines: string[] }>> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfBytes),
    useWorkerFetch: false,
    disableFontFace: true,
    verbosity: 0,
  });
  const doc = await loadingTask.promise;
  const pages: Array<{ pageNumber: number; lines: string[] }> = [];

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const rowBuckets = new Map<number, Array<{ x: number; text: string }>>();
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5] / 4) * 4;
      const x = item.transform[4];
      const bucket = rowBuckets.get(y) || [];
      bucket.push({ x, text: item.str });
      rowBuckets.set(y, bucket);
    }
    const sortedYs = [...rowBuckets.keys()].sort((a, b) => b - a);
    const lines = sortedYs.map((y) =>
      rowBuckets
        .get(y)!
        .sort((a, b) => a.x - b.x)
        .map((c) => c.text)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    );
    pages.push({ pageNumber: p, lines });
  }
  return pages;
}

async function normalizeServerImageInputs(files: ConvertFilePayload[]): Promise<RawImageInput[]> {
  const out: RawImageInput[] = [];
  for (const f of files) {
    const lower = f.originalname.toLowerCase();
    const raw = new Uint8Array(f.buffer);
    if (lower.endsWith('.tif') || lower.endsWith('.tiff') || f.mimeType === 'image/tiff') {
      const UTIF = await import('utif');
      const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
      const ifds = UTIF.decode(ab);
      if (ifds.length === 0) {
        throw new Error(`Unsupported or empty TIFF image: ${f.originalname}`);
      }
      UTIF.decodeImage(ab, ifds[0]);
      const rgba = UTIF.toRGBA8(ifds[0]);
      const pngBytes = await rawPixelsToPngBytes(rgba, ifds[0].width, ifds[0].height, 3);
      if (!pngBytes) throw new Error(`Failed to decode TIFF image: ${f.originalname}`);
      out.push({ name: `${f.originalname}.png`, mimeType: 'image/png', bytes: pngBytes });
      continue;
    }

    const mimeType =
      f.mimeType ||
      (lower.endsWith('.png')
        ? 'image/png'
        : /\.(jpe?g)$/i.test(lower)
          ? 'image/jpeg'
          : 'image/jpeg');
    out.push({ name: f.originalname, mimeType, bytes: raw });
  }
  return out;
}

/**
 * Unified BentoPDF Server Engine covering all 28 PDF tools:
 * - Uses BentoPDF WASM engines (@neslinesli93/qpdf-wasm, hyper-compress-wasm,
 *   zgapdfsigner, diff, utif, tesseract/hOCR) and pdf-lib across all 28 endpoints.
 * - Uses native headless tools (LibreOffice, Chromium, Python, Ghostscript, OCRmyPDF)
 *   where appropriate for heavy format conversions while keeping seamless WASM/JS engines.
 */
export async function executeServerConversion(
  operation: string,
  file: ConvertFilePayload | ConvertFilePayload[] | undefined,
  htmlPayload?: string,
  options?: ConvertOptions,
  onProgress?: (stage: PipelineStage, pct: number) => void
): Promise<ConvertOperationResult> {
  if (!SERVER_CONVERT_OPERATIONS.has(operation)) {
    throw new Error(`Unsupported operation: ${operation}`);
  }

  const inputFiles: ConvertFilePayload[] = Array.isArray(file)
    ? file
    : options?.files && options.files.length > 0
      ? options.files
      : file
        ? [file]
        : [];
  const primaryFile = inputFiles[0];
  const rawBytes = primaryFile
    ? new Uint8Array(primaryFile.buffer)
    : new TextEncoder().encode(String(htmlPayload || ''));
  const filename = primaryFile?.originalname || 'document.html';

  onProgress?.('Analyzing Layout', 25);

  // ==================== 1. ORGANIZE PDF (5 TOOLS) ====================

  if (operation === 'merge-pdf' || operation === 'organize-pdf') {
    if (inputFiles.length === 0) {
      throw new Error('Upload at least one PDF document.');
    }
    const sources: BentoMergeSource[] = inputFiles.map((f, idx) => ({
      id: `doc-${idx}`,
      name: f.originalname,
      bytes: new Uint8Array(f.buffer),
    }));
    const orderedPages =
      options?.orderedPages && options.orderedPages.length > 0 ? options.orderedPages : undefined;

    onProgress?.('Reconstructing Elements', 60);
    const merged = await bentoMergePdfs(sources, orderedPages);
    onProgress?.('Finalizing File', 94);
    const engineUsed =
      operation === 'organize-pdf'
        ? 'BentoPDF Organize + QPDF Engine'
        : 'BentoPDF Merge + QPDF Engine';
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(merged.bytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(
        sources[0].name,
        operation === 'organize-pdf' ? 'organized' : 'merged'
      ),
      pageCount: merged.pageCount,
      engineUsed,
      summary: `Combined ${sources.length} document(s) into ${merged.pageCount} page(s) via ${engineUsed}.`,
    };
  }

  if (operation === 'split-pdf' || operation === 'remove-pages' || operation === 'extract-pages') {
    if (!primaryFile) throw new Error('Upload a PDF document.');
    const mode: BentoSplitMode =
      operation === 'remove-pages'
        ? 'remove'
        : operation === 'extract-pages'
          ? 'extract'
          : options?.splitMode || 'range';
    onProgress?.('Reconstructing Elements', 60);
    const splitRes = await bentoSplitPdf(rawBytes, filename, mode, {
      rangeText: options?.rangeText,
      chunkSize: options?.chunkSize,
      selectedPageIndices:
        options?.selectedPageIndices ??
        (mode === 'remove' ? [0] : mode === 'extract' ? [0] : undefined),
    });
    onProgress?.('Finalizing File', 94);
    const isPdf = splitRes.mimeType === 'application/pdf';
    const engineUsed =
      operation === 'remove-pages'
        ? 'BentoPDF Remove Pages + QPDF Engine'
        : operation === 'extract-pages'
          ? 'BentoPDF Extract Pages + QPDF Engine'
          : 'BentoPDF Split + QPDF Engine';
    return {
      kind: isPdf ? 'pdf' : 'binary',
      ...(isPdf
        ? { pdfBuffer: Buffer.from(splitRes.bytes) }
        : { binaryBuffer: Buffer.from(splitRes.bytes) }),
      mimeType: splitRes.mimeType,
      filename: splitRes.filename,
      pageCount: splitRes.pageCount,
      engineUsed,
      summary: splitRes.summary,
    };
  }

  // ==================== 2. OPTIMIZE PDF (3 TOOLS) ====================

  if (operation === 'compress-pdf') {
    if (!primaryFile) throw new Error('Upload a PDF document to compress.');
    const level: CompressionLevel = options?.compressionLevel || 'recommended';
    onProgress?.('Reconstructing Elements', 60);
    const hyperRes = await compressWithBentoHyper(rawBytes, {
      level,
      grayscale: options?.grayscale,
      password: options?.password,
    });
    onProgress?.('Finalizing File', 94);
    const parsed = await PDFDocument.load(hyperRes.data, { ignoreEncryption: true });
    const savedPct =
      hyperRes.originalSize > 0
        ? Math.max(0, Math.round(((hyperRes.originalSize - hyperRes.compressedSize) / hyperRes.originalSize) * 100))
        : 0;
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(hyperRes.data),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'compressed'),
      pageCount: parsed.getPageCount(),
      engineUsed: hyperRes.engineLabel,
      summary: `${hyperRes.engineLabel} across ${parsed.getPageCount()} page(s) (${savedPct}% reduction).`,
    };
  }

  if (operation === 'repair-pdf') {
    if (!primaryFile) throw new Error('Upload a PDF document to repair.');
    onProgress?.('Reconstructing Elements', 65);
    let repairedBytes: Uint8Array;
    let engineUsed = 'BentoPDF QPDF WASM Structural Repair Engine';
    try {
      repairedBytes = await repairPdfWithBentoQpdf(rawBytes);
    } catch {
      const loaded = await PDFDocument.load(rawBytes, { ignoreEncryption: true, updateMetadata: false });
      const rebuilt = await PDFDocument.create();
      const indices = Array.from({ length: loaded.getPageCount() }, (_, i) => i);
      const pages = await rebuilt.copyPages(loaded, indices);
      pages.forEach((p) => rebuilt.addPage(p));
      rebuilt.setProducer('BentoPDF Structural Repair Engine');
      repairedBytes = await rebuilt.save({ useObjectStreams: true });
      engineUsed = 'BentoPDF pdf-lib Structural Repair Fallback';
    }
    onProgress?.('Finalizing File', 94);
    const parsed = await PDFDocument.load(repairedBytes, { ignoreEncryption: true });
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(repairedBytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'repaired'),
      pageCount: parsed.getPageCount(),
      engineUsed,
      summary: `Recovered ${parsed.getPageCount()} page(s) via ${engineUsed}.`,
    };
  }

  if (operation === 'ocr-pdf') {
    if (!primaryFile) throw new Error('Upload a PDF document for OCR.');
    const lang = options?.ocrLanguage || 'eng';
    const caps = await detectNativeCapabilities();
    if (caps.ocrmypdf) {
      try {
        onProgress?.('Reconstructing Elements', 68);
        const ocrRes = await ocrWithOcrmypdf(rawBytes, lang);
        if (ocrRes) {
          onProgress?.('Finalizing File', 92);
          const parsed = await PDFDocument.load(ocrRes.bytes, { ignoreEncryption: true });
          return {
            kind: 'pdf',
            pdfBuffer: Buffer.from(ocrRes.bytes),
            mimeType: 'application/pdf',
            filename: sanitizeOutputName(filename, 'ocr-searchable'),
            pageCount: parsed.getPageCount(),
            engineUsed: `BentoPDF + ${ocrRes.engineLabel}`,
            summary: `Embedded aligned OCR text layer via ${ocrRes.engineLabel}.`,
          };
        }
      } catch {
        // Fallback to BentoPDF Node OCR pipeline
      }
    }

    onProgress?.('Reconstructing Elements', 68);
    const nodeOcr = await bentoEnsureSearchablePdfNode(rawBytes, lang);
    onProgress?.('Finalizing File', 94);
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(nodeOcr.bytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'ocr-searchable'),
      pageCount: nodeOcr.pageCount,
      extractedText: nodeOcr.extractedText,
      engineUsed: nodeOcr.engineLabel,
      summary: `Processed searchable PDF across ${nodeOcr.pageCount} page(s) via ${nodeOcr.engineLabel}.`,
    };
  }

  // ==================== 3. CONVERT TO PDF (5 TOOLS) ====================

  if (operation === 'jpg-to-pdf') {
    if (inputFiles.length === 0) throw new Error('Upload at least one JPG, PNG, or TIFF image.');
    onProgress?.('Reconstructing Elements', 60);
    const normalized = await normalizeServerImageInputs(inputFiles);
    const imgRes = await imagesBytesToPdf(normalized, {
      pageSize: options?.pageSize || 'a4',
      orientation: options?.orientation || 'portrait',
      margin: options?.margin ?? 24,
    });
    onProgress?.('Finalizing File', 94);
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(imgRes.bytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'converted'),
      pageCount: imgRes.pageCount,
      engineUsed: 'BentoPDF Image-to-PDF Engine',
      summary: `Converted ${inputFiles.length} image(s) into ${imgRes.pageCount}-page PDF via BentoPDF Engine.`,
    };
  }

  const caps = await detectNativeCapabilities();

  if (operation === 'word-to-pdf' || operation === 'powerpoint-to-pdf' || operation === 'excel-to-pdf') {
    if (caps.libreoffice) {
      try {
        onProgress?.('Reconstructing Elements', 65);
        const nativeRes = await convertOfficeWithLibreOffice(rawBytes, filename);
        if (nativeRes) {
          onProgress?.('Finalizing File', 92);
          const parsed = await PDFDocument.load(nativeRes.bytes, { ignoreEncryption: true });
          return {
            kind: 'pdf',
            pdfBuffer: Buffer.from(nativeRes.bytes),
            mimeType: 'application/pdf',
            filename: sanitizeOutputName(filename, 'converted'),
            pageCount: parsed.getPageCount(),
            engineUsed: `BentoPDF + ${nativeRes.engineLabel}`,
            summary: `Converted ${filename} via ${nativeRes.engineLabel} (${parsed.getPageCount()} pages).`,
          };
        }
      } catch {
        // Fallback to OOXML layout renderer
      }
    }

    onProgress?.('Reconstructing Elements', 68);
    const pdfBytes = await convertRichDocumentToPdf(operation, rawBytes, filename);
    onProgress?.('Finalizing File', 92);
    const parsed = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(pdfBytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'converted'),
      pageCount: parsed.getPageCount(),
      engineUsed: 'BentoPDF OOXML Document-to-PDF Engine',
      summary: `Converted ${filename} into a formatted ${parsed.getPageCount()}-page PDF.`,
    };
  }

  if (operation === 'html-to-pdf') {
    const htmlStr = htmlPayload || new TextDecoder().decode(rawBytes);
    if (caps.chromium) {
      try {
        onProgress?.('Reconstructing Elements', 65);
        const nativeRes = await convertHtmlWithChromium(htmlStr);
        if (nativeRes) {
          onProgress?.('Finalizing File', 92);
          const parsed = await PDFDocument.load(nativeRes.bytes, { ignoreEncryption: true });
          return {
            kind: 'pdf',
            pdfBuffer: Buffer.from(nativeRes.bytes),
            mimeType: 'application/pdf',
            filename: sanitizeOutputName(filename, 'converted'),
            pageCount: parsed.getPageCount(),
            engineUsed: `BentoPDF + ${nativeRes.engineLabel}`,
            summary: `Rendered HTML via ${nativeRes.engineLabel}.`,
          };
        }
      } catch {
        // Fallback to HTML layout renderer
      }
    }

    onProgress?.('Reconstructing Elements', 68);
    const pdfBytes = await convertRichDocumentToPdf('html-to-pdf', rawBytes, filename);
    onProgress?.('Finalizing File', 92);
    const parsed = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(pdfBytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'converted'),
      pageCount: parsed.getPageCount(),
      engineUsed: 'BentoPDF Rich HTML-to-PDF Engine',
      summary: `Converted HTML into a formatted ${parsed.getPageCount()}-page PDF via BentoPDF Engine.`,
    };
  }

  // ==================== 4. CONVERT FROM PDF (5 TOOLS) ====================

  if (operation === 'pdf-to-word' || operation === 'pdf-to-excel' || operation === 'pdf-to-powerpoint') {
    const ext = operation === 'pdf-to-word' ? 'docx' : operation === 'pdf-to-excel' ? 'xlsx' : 'pptx';
    const suffix = operation === 'pdf-to-word' ? 'editable' : operation === 'pdf-to-excel' ? 'tables' : 'slides';
    const mimeType =
      operation === 'pdf-to-word'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : operation === 'pdf-to-excel'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

    let normalizedPdf: Uint8Array = rawBytes;
    try {
      normalizedPdf = await repairPdfWithBentoQpdf(rawBytes);
    } catch {
      normalizedPdf = rawBytes;
    }

    try {
      const pyRes = await convertPdfWithPythonWorker(operation, normalizedPdf, filename);
      if (pyRes) {
        onProgress?.('Finalizing File', 92);
        const parsedPdf = await PDFDocument.load(normalizedPdf, { ignoreEncryption: true }).catch(() => null);
        const pageCount = parsedPdf?.getPageCount();
        return {
          kind: 'binary',
          binaryBuffer: Buffer.from(pyRes.bytes),
          mimeType,
          filename: sanitizeOutputName(filename, suffix, ext),
          pageCount,
          engineUsed: `BentoPDF + ${pyRes.engineLabel}`,
          summary: `Converted ${filename}${pageCount ? ` (${pageCount} pages)` : ''} via ${pyRes.engineLabel}.`,
        };
      }
    } catch {
      // Fallback to Spatial Node layout engine
    }

    const spatial = await convertPdfToOfficeSpatialNode(operation, normalizedPdf, filename, (stage, pct) => {
      onProgress?.(stage, pct);
    });
    return {
      kind: 'binary',
      binaryBuffer: Buffer.from(spatial.bytes),
      mimeType: spatial.mimeType,
      filename: sanitizeOutputName(filename, suffix, spatial.ext),
      pageCount: spatial.pageCount,
      extractedText: spatial.extractedText,
      engineUsed: `BentoPDF QPDF + ${spatial.engineLabel}`,
      summary: `Reconstructed ${spatial.pageCount} page(s) using BentoPDF + ${spatial.engineLabel}.`,
    };
  }

  if (operation === 'pdf-to-jpg') {
    if (!caps.ghostscript) {
      throw new Error('Ghostscript is not installed; falling back to browser canvas rasterizer.');
    }
    const dpi = Number.isFinite(options?.dpi) ? Number(options?.dpi) : 150;
    onProgress?.('Reconstructing Elements', 65);
    const gsJpg = await renderPdfPagesToJpegZipWithGhostscript(rawBytes, dpi);
    onProgress?.('Finalizing File', 92);
    return {
      kind: 'binary',
      binaryBuffer: Buffer.from(gsJpg.bytes),
      mimeType: 'application/zip',
      filename: sanitizeOutputName(filename, 'jpg-pages', 'zip'),
      pageCount: gsJpg.pageCount,
      engineUsed: `BentoPDF + ${gsJpg.engineLabel}`,
      summary: `Rendered ${gsJpg.pageCount} page(s) at ${dpi} DPI via ${gsJpg.engineLabel}.`,
    };
  }

  if (operation === 'pdf-to-pdfa') {
    if (!primaryFile) throw new Error('Upload a PDF document.');
    onProgress?.('Reconstructing Elements', 68);
    const pdfa = await bentoConvertToPdfA(rawBytes, filename);
    onProgress?.('Finalizing File', 94);
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(pdfa.bytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'pdfa-2b'),
      pageCount: pdfa.pageCount,
      engineUsed: pdfa.engineLabel,
      summary: `Converted to ISO 19005-2 PDF/A-2b with sRGB ICC OutputIntent (${pdfa.pageCount} pages).`,
    };
  }

  // ==================== 5. EDIT PDF (5 TOOLS) ====================

  if (operation === 'rotate-pdf') {
    if (!primaryFile) throw new Error('Upload a PDF document.');
    onProgress?.('Reconstructing Elements', 62);
    const rotations = options?.rotations || { 0: 90 };
    const rotated = await bentoRotatePdfPages(rawBytes, rotations);
    onProgress?.('Finalizing File', 94);
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(rotated.bytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'rotated'),
      pageCount: rotated.pageCount,
      engineUsed: 'BentoPDF Rotate Engine',
      summary: `Applied rotation across ${rotated.pageCount} page(s) via BentoPDF Rotate Engine.`,
    };
  }

  if (operation === 'add-page-numbers') {
    if (!primaryFile) throw new Error('Upload a PDF document.');
    onProgress?.('Reconstructing Elements', 62);
    const res = await bentoAddPageNumbers(rawBytes, {
      position: options?.pageNumPos || 'bottom-center',
      startNumber: options?.pageNumStart ?? 1,
      fontSize: options?.pageNumSize ?? 11,
      format: options?.pageNumFormat || 'page-x-of-n',
    });
    onProgress?.('Finalizing File', 94);
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(res.bytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'numbered'),
      pageCount: res.pageCount,
      engineUsed: 'BentoPDF Page Numbering Engine',
      summary: `Stamped page numbers on ${res.pageCount} page(s) via BentoPDF Engine.`,
    };
  }

  if (operation === 'watermark-pdf') {
    if (!primaryFile) throw new Error('Upload a PDF document.');
    onProgress?.('Reconstructing Elements', 62);
    const text = options?.watermarkText || 'CONFIDENTIAL';
    const res = await bentoAddTextWatermark(rawBytes, {
      text,
      fontSize: options?.watermarkSize ?? 42,
      colorHex: options?.watermarkColor || '#E5322D',
      opacity: options?.watermarkOpacity ?? 0.35,
      rotation: options?.watermarkRotation ?? -35,
      tile: options?.watermarkTile,
    });
    onProgress?.('Finalizing File', 94);
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(res.bytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'watermarked'),
      pageCount: res.pageCount,
      engineUsed: 'BentoPDF Watermark Engine',
      summary: `Applied "${text}" watermark across ${res.pageCount} page(s) via BentoPDF Engine.`,
    };
  }

  if (operation === 'crop-pdf') {
    if (!primaryFile) throw new Error('Upload a PDF document.');
    onProgress?.('Reconstructing Elements', 62);
    const margins = options?.cropMargins || { top: 24, right: 24, bottom: 24, left: 24 };
    const res = await bentoCropPdf(rawBytes, margins);
    onProgress?.('Finalizing File', 94);
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(res.bytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'cropped'),
      pageCount: res.pageCount,
      engineUsed: 'BentoPDF Crop & QPDF Engine',
      summary: `Cropped margins across ${res.pageCount} page(s) via BentoPDF Engine.`,
    };
  }

  if (operation === 'edit-pdf') {
    if (!primaryFile) throw new Error('Upload a PDF document.');
    onProgress?.('Reconstructing Elements', 62);
    const overlays = options?.annotations || [];
    const res = await bentoApplyOverlays(rawBytes, overlays, 'edited');
    onProgress?.('Finalizing File', 94);
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(res.bytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'edited'),
      pageCount: res.pageCount,
      engineUsed: 'BentoPDF Editor & QPDF Engine',
      summary: `Applied ${overlays.length} edit element(s) via BentoPDF Engine.`,
    };
  }

  // ==================== 6. PDF SECURITY (5 TOOLS) ====================

  if (operation === 'protect-pdf') {
    if (!primaryFile) throw new Error('Upload a PDF document.');
    if (!options?.password) throw new Error('Password is required.');
    onProgress?.('Reconstructing Elements', 65);
    const encrypted = await encryptPdfWithBentoQpdf(
      rawBytes,
      options.password,
      options.ownerPassword
    );
    onProgress?.('Finalizing File', 94);
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(encrypted),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'protected'),
      engineUsed: 'BentoPDF QPDF WASM AES-256 Engine',
      summary: 'Encrypted PDF with 256-bit AES protection via BentoPDF QPDF WASM.',
    };
  }

  if (operation === 'unlock-pdf') {
    if (!primaryFile) throw new Error('Upload a PDF document.');
    if (!options?.password) throw new Error('Password is required.');
    onProgress?.('Reconstructing Elements', 65);
    const unlocked = await decryptPdfWithBentoQpdf(rawBytes, options.password);
    onProgress?.('Finalizing File', 94);
    const parsed = await PDFDocument.load(unlocked, { ignoreEncryption: true });
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(unlocked),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'unlocked'),
      pageCount: parsed.getPageCount(),
      engineUsed: 'BentoPDF QPDF Lossless Decryption Engine',
      summary: `Decrypted ${parsed.getPageCount()} page(s) losslessly via BentoPDF QPDF Engine.`,
    };
  }

  if (operation === 'sign-pdf') {
    if (!primaryFile) throw new Error('Upload a PDF document.');
    onProgress?.('Reconstructing Elements', 60);
    const overlays = options?.annotations || [];
    const visualRes = await bentoApplyOverlays(rawBytes, overlays, 'signed');
    let outBytes: Uint8Array = visualRes.bytes;
    let engineUsed = 'BentoPDF Signature & Flatten Engine';

    if (options?.pfxBase64 && options.pfxPassword !== undefined) {
      const pfxBuf = Buffer.from(options.pfxBase64, 'base64');
      const cert = parseBentoPfxCertificate(
        pfxBuf.buffer.slice(pfxBuf.byteOffset, pfxBuf.byteOffset + pfxBuf.byteLength),
        options.pfxPassword
      );
      outBytes = await bentoCryptographicSignPdf(outBytes, cert, options.signMeta);
      engineUsed = 'BentoPDF Cryptographic PKCS#12 + Visual Signature Engine';
    }

    onProgress?.('Finalizing File', 94);
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(outBytes),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'signed'),
      pageCount: visualRes.pageCount,
      engineUsed,
      summary: `Signed ${visualRes.pageCount}-page PDF via ${engineUsed}.`,
    };
  }

  if (operation === 'redact-pdf') {
    if (!primaryFile) throw new Error('Upload a PDF document.');
    onProgress?.('Reconstructing Elements', 60);
    const overlays = (options?.annotations || []).filter((a) => a.type === 'redact');
    const terms = [
      ...(options?.redactTerms || []),
      ...overlays.map((a) => a.text || '').filter(Boolean),
    ];

    let working = rawBytes;
    if (overlays.length > 0) {
      const doc = await loadPdfDocumentWithBento(working);
      const pages = doc.getPages();
      for (const ann of overlays) {
        const page = pages[ann.pageIndex];
        if (!page) continue;
        const { width, height } = page.getSize();
        const x = ann.xRatio * width;
        const w = Math.max(24, ann.wRatio * width);
        const h = Math.max(18, ann.hRatio * height);
        const y = height - ann.yRatio * height - h;
        page.drawRectangle({ x, y, width: w, height: h, color: rgb(0, 0, 0), opacity: 1 });
      }
      working = new Uint8Array(await doc.save({ useObjectStreams: true }));
    }

    const scrubbed = await bentoRedactDocumentData(working, terms);
    onProgress?.('Finalizing File', 94);
    const parsed = await PDFDocument.load(scrubbed, { ignoreEncryption: true });
    return {
      kind: 'pdf',
      pdfBuffer: Buffer.from(scrubbed),
      mimeType: 'application/pdf',
      filename: sanitizeOutputName(filename, 'redacted'),
      pageCount: parsed.getPageCount(),
      engineUsed: 'BentoPDF Permanent Redaction + QPDF Object Scrubbing Engine',
      summary: `Scrubbed ${terms.length} term(s) and applied ${overlays.length} redaction zone(s) via BentoPDF Engine.`,
    };
  }

  // compare-pdf
  if (inputFiles.length < 2) {
    throw new Error('Upload two PDF documents to compare.');
  }
  onProgress?.('Reconstructing Elements', 58);
  const leftPages = await extractPdfLinesPerPageNode(new Uint8Array(inputFiles[0].buffer));
  const rightPages = await extractPdfLinesPerPageNode(new Uint8Array(inputFiles[1].buffer));
  const diff = bentoCompareDocumentLines(leftPages, rightPages);
  const reportText = diff.entries
    .map((e) => `${e.type === 'added' ? '+ ' : e.type === 'removed' ? '- ' : '  '}${e.text}`)
    .join('\n');
  onProgress?.('Finalizing File', 94);
  return {
    kind: 'binary',
    binaryBuffer: Buffer.from(reportText, 'utf8'),
    mimeType: 'text/plain',
    filename: `diff-${sanitizeOutputName(inputFiles[0].originalname, 'vs-v2', 'txt')}`,
    pageCount: Math.max(leftPages.length, rightPages.length),
    extractedText: reportText,
    engineUsed: 'BentoPDF Needleman-Wunsch + Word Diff Engine',
    summary: `Aligned ${diff.pairs.length} page pair(s) and detected ${diff.changedWordCount} changed word(s) via BentoPDF Compare Engine.`,
  };
}
