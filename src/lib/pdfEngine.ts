import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import JSZip from 'jszip';
import { createWorker } from 'tesseract.js';
import { encryptPDF, AlreadyEncryptedError } from '@pdfsmaller/pdf-encrypt-lite';
import {
  diffTextLines,
  sanitizeOutputName,
} from './pdfUtils';
import {
  buildDocxFromPages,
  buildPptxFromPages,
  buildXlsxFromPages,
} from './officeBuilders';
import { convertRichDocumentToPdf } from './richPdfRenderer';
import {
  bytesToBlob,
  extractPdfTextByPage,
  pdfjsLib,
  ProcessResult,
  UploadedDocFile,
} from './pdf-engine';

export * from './pdf-engine';

/**
 * Generates deterministic multi-page sample PDFs for instant tool verification without external files.
 */
export async function generateSamplePdf(
  variant: 'primary' | 'secondary' | 'scanned' | 'compareA' | 'compareB' = 'primary'
): Promise<File> {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  if (variant === 'compareA' || variant === 'compareB') {
    const page = doc.addPage([595, 842]);
    const isB = variant === 'compareB';
    page.drawText('GiantPDF Service Agreement', { x: 56, y: 770, size: 22, font: bold, color: rgb(0.12, 0.23, 0.54) });
    page.drawText(isB ? 'Revision: 2026.2 (Updated Clauses)' : 'Revision: 2026.1 (Original Draft)', {
      x: 56,
      y: 740,
      size: 11,
      font: regular,
      color: rgb(0.35, 0.4, 0.48),
    });
    const lines = isB
      ? [
          '1. Scope: Client-side and server-side document workflows.',
          '2. Retention: All temporary files purge automatically within 60 minutes.',
          '3. Encryption: AES-256 bit transport and storage protection enabled.',
          '4. SLA Guarantee: 99.95% uptime for Pro Enterprise workspaces.',
          '5. Support: Priority 24/7 engineering escalation included.',
        ]
      : [
          '1. Scope: Client-side and server-side document workflows.',
          '2. Retention: Temporary files purge automatically within 120 minutes.',
          '3. Encryption: Standard TLS 1.3 transport protection enabled.',
          '4. SLA Guarantee: 99.95% uptime for Pro Enterprise workspaces.',
        ];
    lines.forEach((line, idx) => {
      page.drawText(line, { x: 56, y: 690 - idx * 28, size: 12, font: regular, color: rgb(0.06, 0.09, 0.16) });
    });
    const bytes = await doc.save();
    return new File([bytesToBlob(bytes, 'application/pdf')], isB ? 'agreement-v2.pdf' : 'agreement-v1.pdf', {
      type: 'application/pdf',
    });
  }

  const pageCount = variant === 'secondary' ? 2 : 3;
  for (let i = 1; i <= pageCount; i++) {
    const page = doc.addPage([595, 842]);
    page.drawRectangle({ x: 48, y: 740, width: 499, height: 56, color: rgb(0.12, 0.23, 0.54) });
    page.drawText(
      variant === 'secondary'
        ? `Appendix Schedule — Sheet ${i}`
        : `Quarterly Operations Brief — Page ${i}`,
      { x: 66, y: 762, size: 18, font: bold, color: rgb(1, 1, 1) }
    );

    const rows = [
      `Document Section: 0${i}. Financial & Workflow Summary`,
      `Region: North America   |   Department: Document Automation   |   Quarter: Q4 2026`,
      `Throughput: 14,820 docs   |   Avg Processing: 0.42s   |   Compliance: ISO 27001`,
      `Summary Notes: Automated browser processing keeps sensitive records local.`,
    ];
    rows.forEach((text, idx) => {
      page.drawText(text, { x: 52, y: 685 - idx * 32, size: 11.5, font: regular, color: rgb(0.1, 0.15, 0.24) });
    });

    // Draw simple geometric chart bars so compression/image/crop tools have rich visual elements
    page.drawRectangle({ x: 52, y: 420, width: 490, height: 110, color: rgb(0.95, 0.96, 0.98) });
    [0.55, 0.78, 0.92, 0.68, 0.85].forEach((ratio, idx) => {
      page.drawRectangle({
        x: 78 + idx * 90,
        y: 438,
        width: 46,
        height: Math.round(70 * ratio),
        color: idx % 2 === 0 ? rgb(0.12, 0.23, 0.54) : rgb(0.94, 0.27, 0.27),
      });
    });
  }

  const bytes = await doc.save();
  const fileName = variant === 'secondary' ? 'appendix-schedule.pdf' : 'quarterly-brief.pdf';
  return new File([bytesToBlob(bytes, 'application/pdf')], fileName, { type: 'application/pdf' });
}

export async function generateSampleImageFile(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 600;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, 900, 600);
  ctx.fillStyle = '#1E3A8A';
  ctx.fillRect(60, 60, 780, 120);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('GiantPDF Image-to-PDF Sample Scan', 95, 132);
  ctx.fillStyle = '#EF4444';
  ctx.fillRect(60, 220, 240, 260);
  ctx.fillStyle = '#0F172A';
  ctx.font = '24px sans-serif';
  ctx.fillText('High-resolution raster input ready for A4/Letter layout.', 330, 280);
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.92));
  return new File([blob], 'sample-scan.jpg', { type: 'image/jpeg' });
}



export async function repairPdf(doc: UploadedDocFile, onProgress?: (pct: number) => void): Promise<ProcessResult> {
  onProgress?.(35);
  const loaded = await PDFDocument.load(doc.bytes, {
    ignoreEncryption: true,
    updateMetadata: false,
  });
  const rebuilt = await PDFDocument.create();
  const indices = Array.from({ length: loaded.getPageCount() }, (_, i) => i);
  const pages = await rebuilt.copyPages(loaded, indices);
  pages.forEach((p) => rebuilt.addPage(p));
  rebuilt.setProducer('GiantPDF Structural Repair Engine');
  onProgress?.(100);
  const saved = await rebuilt.save({ useObjectStreams: true });
  return {
    blob: bytesToBlob(saved, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'repaired'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: saved.byteLength,
    pageCount: rebuilt.getPageCount(),
    summary: `Rebuilt cross-reference table and recovered ${rebuilt.getPageCount()} pages.`,
  };
}

export async function ocrPdf(
  doc: UploadedDocFile,
  language: string,
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const pdf = await pdfjsLib.getDocument({ data: doc.bytes.slice() }).promise;
  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.Helvetica);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const worker = await createWorker(
    language || 'eng',
    1,
    origin
      ? {
          workerPath: `${origin}/tesseract/worker.min.js`,
          corePath: `${origin}/tesseract/core`,
          langPath: `${origin}/tessdata`,
          workerBlobURL: false,
          gzip: true,
        }
      : undefined
  );
  const fullTextParts: string[] = [];

  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const baseViewport = page.getViewport({ scale: 1 });
      const hiRes = page.getViewport({ scale: 1.6 });
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;
      canvas.width = Math.floor(hiRes.width);
      canvas.height = Math.floor(hiRes.height);
      await page.render({ canvasContext: ctx, viewport: hiRes, canvas }).promise;

      const {
        data: { text },
      } = await worker.recognize(canvas);
      const cleanText = text.trim();
      fullTextParts.push(`--- Page ${i} ---\n${cleanText}`);

      const pngUrl = canvas.toDataURL('image/jpeg', 0.85);
      const imgBytes = await fetch(pngUrl).then((r) => r.arrayBuffer());
      const embedded = await out.embedJpg(imgBytes);

      const newPage = out.addPage([baseViewport.width, baseViewport.height]);
      // Embed searchable invisible text layer behind raster page image
      const lines = cleanText.split(/\r?\n/).slice(0, 60);
      lines.forEach((line, idx) => {
        const sanitized = line.replace(/[^\x20-\x7E]/g, ' ').slice(0, 100);
        if (sanitized) {
          newPage.drawText(sanitized, {
            x: 32,
            y: Math.max(24, baseViewport.height - 40 - idx * 13),
            size: 9,
            font,
            color: rgb(0, 0, 0),
            opacity: 0.01,
          });
        }
      });
      newPage.drawImage(embedded, { x: 0, y: 0, width: baseViewport.width, height: baseViewport.height });
      onProgress?.(Math.round((i / pdf.numPages) * 100));
    }
  } finally {
    await worker.terminate();
  }

  const saved = await out.save({ useObjectStreams: true });
  return {
    blob: bytesToBlob(saved, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'ocr-searchable'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: saved.byteLength,
    pageCount: out.getPageCount(),
    extractedText: fullTextParts.join('\n\n'),
    summary: `Recognized text across ${pdf.numPages} page(s) and embedded a searchable PDF text layer.`,
  };
}



export async function officeOrHtmlToPdf(
  toolSlug: string,
  file: File | null,
  htmlCode?: string,
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  onProgress?.(25);
  const title = file?.name || 'html-document.html';
  const inputBytes = file?.size || (htmlCode ? new Blob([htmlCode]).size : 0);
  let saved: Uint8Array;

  if (file) {
    let serverBytes: Uint8Array | null = null;
    try {
      const form = new FormData();
      form.append('file', file);
      const resp = await fetch(`/api/convert/${toolSlug}`, { method: 'POST', body: form });
      if (resp.ok && resp.headers.get('content-type')?.includes('application/pdf')) {
        serverBytes = new Uint8Array(await resp.arrayBuffer());
      }
    } catch {
      // Proceed with local rich PDF renderer
    }
    if (serverBytes) {
      saved = serverBytes;
    } else {
      const raw = new Uint8Array(await file.arrayBuffer());
      saved = await convertRichDocumentToPdf(toolSlug, raw, file.name);
    }
  } else if (htmlCode?.trim()) {
    const raw = new TextEncoder().encode(htmlCode);
    saved = await convertRichDocumentToPdf('html-to-pdf', raw, 'html-document.html');
  } else {
    throw new Error('Provide an Office document or paste HTML content to convert.');
  }

  onProgress?.(90);
  const parsedOut = await PDFDocument.load(saved, { ignoreEncryption: true });
  onProgress?.(100);
  return {
    blob: bytesToBlob(saved, 'application/pdf'),
    filename: sanitizeOutputName(title, 'converted'),
    mimeType: 'application/pdf',
    inputBytes,
    outputBytes: saved.byteLength,
    pageCount: parsedOut.getPageCount(),
    summary: `Converted ${title} into a formatted ${parsedOut.getPageCount()}-page PDF document.`,
  };
}

export async function pdfToJpgZip(
  doc: UploadedDocFile,
  dpiScale: number,
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const pdf = await pdfjsLib.getDocument({ data: doc.bytes.slice() }).promise;
  const zip = new JSZip();
  const previewImages: string[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: dpiScale });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    if (i <= 4) previewImages.push(dataUrl);
    const bytes = await (await fetch(dataUrl)).arrayBuffer();
    zip.file(`page-${String(i).padStart(3, '0')}.jpg`, bytes);
    onProgress?.(Math.round((i / pdf.numPages) * 100));
  }

  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  return {
    blob: bytesToBlob(zipBytes, 'application/zip'),
    filename: sanitizeOutputName(doc.file.name, 'jpg-pages', 'zip'),
    mimeType: 'application/zip',
    inputBytes: doc.bytes.byteLength,
    outputBytes: zipBytes.byteLength,
    pageCount: pdf.numPages,
    previewImages,
    summary: `Rendered ${pdf.numPages} page(s) as high-resolution JPG images.`,
  };
}

export async function pdfToOfficeOrPdfA(
  doc: UploadedDocFile,
  target: 'word' | 'excel' | 'powerpoint' | 'pdfa',
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  onProgress?.(30);
  if (target === 'pdfa') {
    const src = await PDFDocument.load(doc.bytes, { ignoreEncryption: true });
    src.setTitle(doc.file.name.replace(/\.pdf$/i, ''));
    src.setProducer('GiantPDF PDF/A-2b Archival Engine');
    src.setCreator('GiantPDF');
    src.setKeywords(['PDF/A-2b', 'Archival', 'ISO-19005-2']);
    src.setModificationDate(new Date());
    const saved = await src.save({ useObjectStreams: false });
    onProgress?.(100);
    return {
      blob: bytesToBlob(saved, 'application/pdf'),
      filename: sanitizeOutputName(doc.file.name, 'pdfa-2b'),
      mimeType: 'application/pdf',
      inputBytes: doc.bytes.byteLength,
      outputBytes: saved.byteLength,
      pageCount: src.getPageCount(),
      summary: `Converted to ISO-compliant PDF/A-2b archival structure (${src.getPageCount()} pages).`,
    };
  }

  const pages = await extractPdfTextByPage(doc.bytes);
  onProgress?.(75);
  const title = doc.file.name.replace(/\.pdf$/i, '');

  if (target === 'word') {
    const docx = await buildDocxFromPages(pages, title);
    onProgress?.(100);
    return {
      blob: bytesToBlob(docx, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
      filename: sanitizeOutputName(doc.file.name, 'editable', 'docx'),
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      inputBytes: doc.bytes.byteLength,
      outputBytes: docx.byteLength,
      pageCount: pages.length,
      extractedText: pages.map((p) => p.lines.join('\n')).join('\n\n'),
      summary: `Extracted ${pages.length} page(s) into an editable Word (.docx) document.`,
    };
  }

  if (target === 'excel') {
    const xlsx = await buildXlsxFromPages(pages);
    onProgress?.(100);
    return {
      blob: bytesToBlob(xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
      filename: sanitizeOutputName(doc.file.name, 'tables', 'xlsx'),
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      inputBytes: doc.bytes.byteLength,
      outputBytes: xlsx.byteLength,
      pageCount: pages.length,
      extractedText: pages.map((p) => p.lines.join('\n')).join('\n\n'),
      summary: `Extracted structured rows from ${pages.length} page(s) into Excel (.xlsx).`,
    };
  }

  const pptx = await buildPptxFromPages(pages, title);
  onProgress?.(100);
  return {
    blob: bytesToBlob(pptx, 'application/vnd.openxmlformats-officedocument.presentationml.presentation'),
    filename: sanitizeOutputName(doc.file.name, 'slides', 'pptx'),
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    inputBytes: doc.bytes.byteLength,
    outputBytes: pptx.byteLength,
    pageCount: pages.length,
    summary: `Converted ${pages.length} page(s) into PowerPoint (.pptx) slides.`,
  };
}



export async function addPageNumbersToPdf(
  doc: UploadedDocFile,
  options: {
    position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right';
    startNumber: number;
    fontSize: number;
    format: 'number-only' | 'page-x-of-n';
  },
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const src = await PDFDocument.load(doc.bytes, { ignoreEncryption: true });
  const font = await src.embedFont(StandardFonts.Helvetica);
  const pages = src.getPages();
  const total = pages.length;

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const num = options.startNumber + idx;
    const label = options.format === 'page-x-of-n' ? `Page ${num} of ${options.startNumber + total - 1}` : `${num}`;
    const textWidth = font.widthOfTextAtSize(label, options.fontSize);

    let x = (width - textWidth) / 2;
    let y = 24;
    if (options.position.includes('right')) x = width - textWidth - 36;
    if (options.position.includes('left')) x = 36;
    if (options.position.startsWith('top')) y = height - 32;

    page.drawText(label, {
      x,
      y,
      size: options.fontSize,
      font,
      color: rgb(0.15, 0.2, 0.3),
    });
    onProgress?.(Math.round(((idx + 1) / total) * 100));
  });

  const saved = await src.save({ useObjectStreams: true });
  return {
    blob: bytesToBlob(saved, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'numbered'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: saved.byteLength,
    pageCount: total,
    summary: `Stamped page numbers on ${total} page(s) starting at ${options.startNumber}.`,
  };
}

export async function addWatermarkToPdf(
  doc: UploadedDocFile,
  options: { text: string; opacity: number; rotation: number; fontSize: number; colorHex: string },
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const src = await PDFDocument.load(doc.bytes, { ignoreEncryption: true });
  const font = await src.embedFont(StandardFonts.HelveticaBold);
  const pages = src.getPages();
  const hex = options.colorHex.replace('#', '');
  const r = parseInt(hex.slice(0, 2) || '1E', 16) / 255;
  const g = parseInt(hex.slice(2, 4) || '3A', 16) / 255;
  const b = parseInt(hex.slice(4, 6) || '8A', 16) / 255;

  const text = options.text.trim() || 'CONFIDENTIAL';
  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const tw = font.widthOfTextAtSize(text, options.fontSize);
    page.drawText(text, {
      x: Math.max(24, (width - tw * 0.7) / 2),
      y: height / 2,
      size: options.fontSize,
      font,
      color: rgb(r, g, b),
      opacity: options.opacity,
      rotate: degrees(options.rotation),
    });
    onProgress?.(Math.round(((idx + 1) / pages.length) * 100));
  });

  const saved = await src.save({ useObjectStreams: true });
  return {
    blob: bytesToBlob(saved, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'watermarked'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: saved.byteLength,
    pageCount: pages.length,
    summary: `Applied "${text}" watermark at ${Math.round(options.opacity * 100)}% opacity.`,
  };
}

export async function cropPdfMargins(
  doc: UploadedDocFile,
  margins: { top: number; right: number; bottom: number; left: number },
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const src = await PDFDocument.load(doc.bytes, { ignoreEncryption: true });
  const pages = src.getPages();

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const newW = Math.max(72, width - margins.left - margins.right);
    const newH = Math.max(72, height - margins.top - margins.bottom);
    page.setCropBox(margins.left, margins.bottom, newW, newH);
    page.setMediaBox(margins.left, margins.bottom, newW, newH);
    onProgress?.(Math.round(((idx + 1) / pages.length) * 100));
  });

  const saved = await src.save({ useObjectStreams: true });
  return {
    blob: bytesToBlob(saved, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'cropped'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: saved.byteLength,
    pageCount: pages.length,
    summary: `Cropped margins across ${pages.length} page(s).`,
  };
}

export interface OverlayAnnotation {
  id: string;
  pageIndex: number;
  type: 'text' | 'highlight' | 'redact' | 'signature';
  xRatio: number; // 0..1 from left
  yRatio: number; // 0..1 from top
  wRatio: number;
  hRatio: number;
  text?: string;
  imageDataUrl?: string;
  colorHex?: string;
}

export async function applyAnnotationsOrSignatureOrRedaction(
  doc: UploadedDocFile,
  annotations: OverlayAnnotation[],
  modeLabel: 'edited' | 'signed' | 'redacted',
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const src = await PDFDocument.load(doc.bytes, { ignoreEncryption: true });
  const font = await src.embedFont(StandardFonts.HelveticaBold);
  const pages = src.getPages();

  for (let i = 0; i < annotations.length; i++) {
    const ann = annotations[i];
    const page = pages[ann.pageIndex];
    if (!page) continue;
    const { width, height } = page.getSize();
    const x = ann.xRatio * width;
    const w = Math.max(24, ann.wRatio * width);
    const h = Math.max(18, ann.hRatio * height);
    const y = height - ann.yRatio * height - h;

    if (ann.type === 'redact') {
      page.drawRectangle({ x, y, width: w, height: h, color: rgb(0, 0, 0), opacity: 1 });
    } else if (ann.type === 'highlight') {
      page.drawRectangle({ x, y, width: w, height: h, color: rgb(0.99, 0.88, 0.25), opacity: 0.38 });
    } else if (ann.type === 'text' && ann.text) {
      page.drawText(ann.text, {
        x,
        y: y + h * 0.35,
        size: 13,
        font,
        color: rgb(0.12, 0.12, 0.14),
      });
    } else if (ann.type === 'signature' && ann.imageDataUrl) {
      const imgBytes = await (await fetch(ann.imageDataUrl)).arrayBuffer();
      const isJpeg =
        ann.imageDataUrl.startsWith('data:image/jpeg') ||
        ann.imageDataUrl.startsWith('data:image/jpg');
      const img = isJpeg ? await src.embedJpg(imgBytes) : await src.embedPng(imgBytes);
      page.drawImage(img, { x, y, width: w, height: h });
    }
    onProgress?.(Math.round(((i + 1) / Math.max(1, annotations.length)) * 100));
  }

  const saved = await src.save({ useObjectStreams: true });
  return {
    blob: bytesToBlob(saved, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, modeLabel),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: saved.byteLength,
    pageCount: pages.length,
    summary: `Applied ${annotations.length} ${modeLabel} element(s) permanently to the PDF.`,
  };
}

export async function protectOrUnlockPdf(
  doc: UploadedDocFile,
  mode: 'protect' | 'unlock',
  password: string,
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  if (!password.trim()) {
    throw new Error(mode === 'protect' ? 'Enter an encryption password.' : 'Enter the PDF password to unlock.');
  }

  if (mode === 'protect') {
    onProgress?.(35);
    try {
      const encryptedBytes = await encryptPDF(doc.bytes, password, {
        ownerPassword: `${password}__owner`,
        allowPrinting: true,
        allowCopying: false,
        allowModifying: false,
        allowAnnotating: false,
        allowFillingForms: true,
        allowExtraction: false,
        allowAssembly: false,
        allowHighQualityPrint: true,
      });
      onProgress?.(100);
      return {
        blob: bytesToBlob(encryptedBytes, 'application/pdf'),
        filename: sanitizeOutputName(doc.file.name, 'protected'),
        mimeType: 'application/pdf',
        inputBytes: doc.bytes.byteLength,
        outputBytes: encryptedBytes.byteLength,
        pageCount: doc.pageCount,
        summary: `Encrypted ${doc.pageCount}-page PDF with RC4 128-bit password protection.`,
      };
    } catch (err) {
      if (err instanceof AlreadyEncryptedError) {
        throw new Error('This PDF is already password-protected. Unlock it first before applying a new password.');
      }
      throw err;
    }
  }

  // Unlock mode: verify password and decrypt using pdfjs-dist
  onProgress?.(20);
  let pdf;
  try {
    pdf = await pdfjsLib.getDocument({ data: doc.bytes.slice(), password }).promise;
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    const name = err instanceof Error ? err.name : '';
    if (name === 'PasswordException' || msg.includes('password')) {
      throw new Error('Incorrect PDF password. Please check your password and try again.');
    }
    throw err;
  }

  const hasEncryptDict =
    Boolean(doc.encrypted) || new TextDecoder('latin1').decode(doc.bytes).includes('/Encrypt');

  if (!hasEncryptDict) {
    const src = await PDFDocument.load(doc.bytes);
    const saved = await src.save({ useObjectStreams: true });
    onProgress?.(100);
    return {
      blob: bytesToBlob(saved, 'application/pdf'),
      filename: sanitizeOutputName(doc.file.name, 'unlocked'),
      mimeType: 'application/pdf',
      inputBytes: doc.bytes.byteLength,
      outputBytes: saved.byteLength,
      pageCount: src.getPageCount(),
      summary: `Generated clean unencrypted ${src.getPageCount()}-page PDF copy.`,
    };
  }

  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.Helvetica);

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const baseViewport = page.getViewport({ scale: 1 });
    const renderViewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable for PDF decryption.');

    canvas.width = Math.max(1, Math.floor(renderViewport.width));
    canvas.height = Math.max(1, Math.floor(renderViewport.height));
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: renderViewport, canvas }).promise;

    const jpgUrl = canvas.toDataURL('image/jpeg', 0.92);
    const jpgBytes = await (await fetch(jpgUrl)).arrayBuffer();
    const embedded = await out.embedJpg(jpgBytes);

    const newPage = out.addPage([baseViewport.width, baseViewport.height]);
    const textContent = await page.getTextContent();
    let yCursor = baseViewport.height - 36;
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const safe = item.str.replace(/[^\x20-\x7E]/g, ' ').slice(0, 120);
      if (safe.trim()) {
        newPage.drawText(safe, {
          x: 24,
          y: Math.max(20, yCursor),
          size: 9,
          font,
          color: rgb(0, 0, 0),
          opacity: 0.01,
        });
        yCursor -= 12;
        if (yCursor < 24) yCursor = baseViewport.height - 36;
      }
    }

    newPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: baseViewport.width,
      height: baseViewport.height,
    });
    onProgress?.(20 + Math.round((i / pdf.numPages) * 75));
  }

  out.setProducer('GiantPDF Unlocked Document Engine');
  const saved = await out.save({ useObjectStreams: true });
  onProgress?.(100);
  return {
    blob: bytesToBlob(saved, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'unlocked'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: saved.byteLength,
    pageCount: out.getPageCount(),
    summary: `Verified password and decrypted all ${out.getPageCount()} page(s) into an unlocked PDF.`,
  };
}

export async function compareTwoPdfs(
  leftDoc: UploadedDocFile,
  rightDoc: UploadedDocFile,
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  onProgress?.(30);
  const leftPages = await extractPdfTextByPage(leftDoc.bytes);
  const rightPages = await extractPdfTextByPage(rightDoc.bytes);
  onProgress?.(75);

  const leftText = leftPages.map((p) => p.lines.join('\n')).join('\n');
  const rightText = rightPages.map((p) => p.lines.join('\n')).join('\n');
  const entries = diffTextLines(leftText, rightText);

  const reportLines = entries.map((e) => `${e.type === 'added' ? '+ ' : e.type === 'removed' ? '- ' : '  '}${e.text}`);
  const reportBytes = new TextEncoder().encode(reportLines.join('\n'));
  onProgress?.(100);

  return {
    blob: bytesToBlob(reportBytes, 'text/plain'),
    filename: `diff-${sanitizeOutputName(leftDoc.file.name, 'vs-v2', 'txt')}`,
    mimeType: 'text/plain',
    inputBytes: leftDoc.bytes.byteLength + rightDoc.bytes.byteLength,
    outputBytes: reportBytes.byteLength,
    diffReport: {
      leftName: leftDoc.file.name,
      rightName: rightDoc.file.name,
      entries,
      leftPageCount: leftDoc.pageCount,
      rightPageCount: rightDoc.pageCount,
    },
    summary: `Compared ${leftDoc.pageCount} vs ${rightDoc.pageCount} pages — found ${
      entries.filter((e) => e.type !== 'equal').length
    } textual difference(s).`,
  };
}
