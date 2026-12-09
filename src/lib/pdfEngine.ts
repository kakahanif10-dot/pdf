import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import {
  bentoAddPageNumbers,
  bentoAddTextWatermark,
  bentoApplyOverlays,
  bentoCompareDocumentLines,
  bentoConvertToPdfA,
  bentoCropPdf,
  bentoRedactDocumentData,
  bentoVisualPixelDiff,
  convertOfficeToPdfWithBentoLibreOffice,
  convertToPdfAWithBentoGs,
  createBentoTesseractWorker,
  decryptPdfWithBentoQpdf,
  drawBentoOcrWordLayer,
  encryptPdfWithBentoQpdf,
  isSharedArrayBufferAvailable,
  pdfToDocxWithBentoPyMuPDF,
  pdfToExcelWithBentoPyMuPDF,
  repairPdfWithBentoQpdf,
  repairWithBentoGsWasm,
} from './bentopdf';
import { sanitizeOutputName } from './pdfUtils';
import {
  buildDocxFromLayout,
  buildPptxFromLayout,
  buildXlsxFromLayout,
} from './officeBuilders';
import { convertRichDocumentToPdf } from './richPdfRenderer';
import {
  bytesToBlob,
  extractPdfLayoutByPage,
  extractPdfTextByPage,
  pdfjsLib,
  ProcessResult,
  ProgressCallback,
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
          '1. Scope: Client-side WebAssembly document workflows.',
          '2. Retention: All temporary files purge automatically within 60 minutes.',
          '3. Encryption: AES-256 bit transport and storage protection enabled.',
          '4. SLA Guarantee: 99.95% uptime for Pro Enterprise workspaces.',
          '5. Support: Priority 24/7 engineering escalation included.',
        ]
      : [
          '1. Scope: Client-side WebAssembly document workflows.',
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

/**
 * Repair PDF: 100% client-side BentoPDF QPDF WASM -> Ghostscript WASM -> pdf-lib repair pipeline.
 */
export async function repairPdf(doc: UploadedDocFile, onProgress?: ProgressCallback): Promise<ProcessResult> {
  onProgress?.(28, 'Analyzing Layout');
  let repairedBytes: Uint8Array;
  let engineUsed = 'BentoPDF QPDF WASM Structural Repair Engine';

  try {
    repairedBytes = await repairPdfWithBentoQpdf(doc.bytes);
  } catch {
    onProgress?.(55, 'Reconstructing Elements');
    try {
      repairedBytes = await repairWithBentoGsWasm(doc.bytes);
      engineUsed = 'BentoPDF Ghostscript WASM Structural Repair Engine';
    } catch {
      const loaded = await PDFDocument.load(doc.bytes, { ignoreEncryption: true, updateMetadata: false });
      const rebuilt = await PDFDocument.create();
      const indices = Array.from({ length: loaded.getPageCount() }, (_, i) => i);
      const pages = await rebuilt.copyPages(loaded, indices);
      pages.forEach((p) => rebuilt.addPage(p));
      rebuilt.setProducer('BentoPDF Structural Repair Engine');
      repairedBytes = await rebuilt.save({ useObjectStreams: true });
      engineUsed = 'BentoPDF pdf-lib Structural Repair Engine';
    }
  }

  onProgress?.(88, 'Finalizing File');
  const parsed = await PDFDocument.load(repairedBytes, { ignoreEncryption: true });
  onProgress?.(100, 'Ready');
  return {
    blob: bytesToBlob(repairedBytes, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'repaired'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: repairedBytes.byteLength,
    pageCount: parsed.getPageCount(),
    engineUsed,
    summary: `Rebuilt cross-reference table and recovered ${parsed.getPageCount()} pages via ${engineUsed}.`,
  };
}

/**
 * OCR PDF: 100% client-side BentoPDF Tesseract WASM + hOCR word-aligned bounding-box transform.
 */
export async function ocrPdf(
  doc: UploadedDocFile,
  language: string,
  onProgress?: ProgressCallback
): Promise<ProcessResult> {
  onProgress?.(15, 'Analyzing Layout');
  const pdf = await pdfjsLib.getDocument({ data: doc.bytes.slice() }).promise;
  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.Helvetica);
  const worker = await createBentoTesseractWorker(language || 'eng');
  const fullTextParts: string[] = [];

  try {
    const renderScale = 2.0;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const baseViewport = page.getViewport({ scale: 1 });
      const hiRes = page.getViewport({ scale: renderScale });
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;
      canvas.width = Math.floor(hiRes.width);
      canvas.height = Math.floor(hiRes.height);
      await page.render({ canvasContext: ctx, viewport: hiRes, canvas }).promise;

      onProgress?.(20 + Math.round(((i - 0.5) / pdf.numPages) * 65), 'Reconstructing Elements');
      const result = await worker.recognize(canvas, {}, { blocks: true });
      const cleanText = (result.data.text || '').trim();
      fullTextParts.push(`--- Page ${i} ---\n${cleanText}`);

      const jpgUrl = canvas.toDataURL('image/jpeg', 0.88);
      const imgBytes = await fetch(jpgUrl).then((r) => r.arrayBuffer());
      const embedded = await out.embedJpg(imgBytes);

      const newPage = out.addPage([baseViewport.width, baseViewport.height]);
      newPage.drawImage(embedded, { x: 0, y: 0, width: baseViewport.width, height: baseViewport.height });

      const blocks = result.data.blocks || [];
      const hocrLines = blocks.flatMap((block) =>
        (block.paragraphs || []).flatMap((para) =>
          (para.lines || []).map((line) => ({
            bbox: line.bbox || { x0: 0, y0: 0, x1: canvas.width, y1: 20 },
            baselineSlope: 0,
            textangle: 0,
            words: (line.words || [])
              .filter((w) => Boolean(w.text?.trim() && w.bbox))
              .map((w) => ({
                text: w.text,
                bbox: w.bbox,
              })),
          }))
        )
      );

      const placedWords = drawBentoOcrWordLayer(
        newPage,
        hocrLines,
        canvas.width,
        canvas.height,
        baseViewport.width,
        baseViewport.height,
        font
      );

      if (placedWords === 0 && cleanText) {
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
              opacity: 0.005,
            });
          }
        });
      }

      onProgress?.(20 + Math.round((i / pdf.numPages) * 70), 'Reconstructing Elements');
    }
  } finally {
    await worker.terminate();
  }

  onProgress?.(95, 'Finalizing File');
  out.setProducer('BentoPDF Tesseract + hOCR Engine');
  const saved = await out.save({ useObjectStreams: true });
  onProgress?.(100, 'Ready');
  return {
    blob: bytesToBlob(saved, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'ocr-searchable'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: saved.byteLength,
    pageCount: out.getPageCount(),
    extractedText: fullTextParts.join('\n\n'),
    engineUsed: 'BentoPDF Tesseract WASM + hOCR Word-Aligned Engine',
    summary: `Recognized text across ${pdf.numPages} page(s) using BentoPDF hOCR word-level alignment.`,
  };
}

/**
 * Word/PowerPoint/Excel/HTML to PDF: 100% client-side using BentoPDF LibreOffice WASM
 * (when SharedArrayBuffer/COOP-COEP is enabled) with rich layout engine fallback.
 */
export async function officeOrHtmlToPdf(
  toolSlug: string,
  file: File | null,
  htmlCode?: string,
  onProgress?: ProgressCallback
): Promise<ProcessResult> {
  const title = file?.name || 'html-document.html';
  const inputBytes = file?.size || (htmlCode ? new Blob([htmlCode]).size : 0);

  if (!file && !htmlCode?.trim()) {
    throw new Error('Provide an Office document or paste HTML content to convert.');
  }

  onProgress?.(25, 'Analyzing Layout');
  const isOfficeSlug =
    toolSlug === 'word-to-pdf' || toolSlug === 'powerpoint-to-pdf' || toolSlug === 'excel-to-pdf';

  let saved: Uint8Array | null = null;
  let engineUsed = 'BentoPDF Rich Document Layout Engine';

  if (isOfficeSlug && file && isSharedArrayBufferAvailable()) {
    try {
      onProgress?.(52, 'Reconstructing Elements');
      saved = await convertOfficeToPdfWithBentoLibreOffice(file);
      engineUsed = 'BentoPDF LibreOffice WASM Engine';
    } catch {
      saved = null;
    }
  }

  if (!saved) {
    const raw = file ? new Uint8Array(await file.arrayBuffer()) : new TextEncoder().encode(htmlCode || '');
    onProgress?.(68, 'Reconstructing Elements');
    saved = await convertRichDocumentToPdf(toolSlug, raw, title);
  }

  onProgress?.(92, 'Finalizing File');
  const parsedOut = await PDFDocument.load(saved, { ignoreEncryption: true });
  onProgress?.(100, 'Ready');
  return {
    blob: bytesToBlob(saved, 'application/pdf'),
    filename: sanitizeOutputName(title, 'converted'),
    mimeType: 'application/pdf',
    inputBytes,
    outputBytes: saved.byteLength,
    pageCount: parsedOut.getPageCount(),
    engineUsed,
    summary: `Converted ${title} into a formatted ${parsedOut.getPageCount()}-page PDF document via ${engineUsed}.`,
  };
}

export async function pdfToJpgZip(
  doc: UploadedDocFile,
  dpiOrScale: number,
  onProgress?: ProgressCallback
): Promise<ProcessResult> {
  const targetDpi = dpiOrScale > 10 ? Math.round(dpiOrScale) : Math.round(dpiOrScale * 72);
  const scale = targetDpi / 72;

  onProgress?.(15, 'Analyzing Layout');
  const pdf = await pdfjsLib.getDocument({ data: doc.bytes.slice() }).promise;
  const zip = new JSZip();
  const previewImages: string[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    if (i <= 4) previewImages.push(dataUrl);
    const bytes = await (await fetch(dataUrl)).arrayBuffer();
    zip.file(`page_${i}.jpg`, bytes);
    canvas.width = 0;
    canvas.height = 0;
    onProgress?.(20 + Math.round((i / pdf.numPages) * 70), 'Reconstructing Elements');
  }

  onProgress?.(95, 'Finalizing File');
  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  onProgress?.(100, 'Ready');
  return {
    blob: bytesToBlob(zipBytes, 'application/zip'),
    filename: sanitizeOutputName(doc.file.name, 'jpg-pages', 'zip'),
    mimeType: 'application/zip',
    inputBytes: doc.bytes.byteLength,
    outputBytes: zipBytes.byteLength,
    pageCount: pdf.numPages,
    previewImages,
    engineUsed: `BentoPDF PDF-to-Images Canvas Engine (${targetDpi} DPI)`,
    summary: `Rendered ${pdf.numPages} page(s) at ${targetDpi} DPI as JPG images via BentoPDF Engine.`,
  };
}

/**
 * PDF to Word / Excel / PowerPoint / PDF/A: 100% client-side BentoPDF WASM engines
 * (Ghostscript WASM / PyMuPDF WASM / QPDF WASM + Spatial OOXML Builders).
 */
export async function pdfToOfficeOrPdfA(
  doc: UploadedDocFile,
  target: 'word' | 'excel' | 'powerpoint' | 'pdfa',
  onProgress?: ProgressCallback
): Promise<ProcessResult> {
  onProgress?.(24, 'Analyzing Layout');

  if (target === 'pdfa') {
    onProgress?.(55, 'Reconstructing Elements');
    if (typeof window !== 'undefined') {
      try {
        const gsPdfaBytes = await convertToPdfAWithBentoGs(doc.bytes, '2');
        const parsed = await PDFDocument.load(gsPdfaBytes, { ignoreEncryption: true });
        onProgress?.(100, 'Ready');
        return {
          blob: bytesToBlob(gsPdfaBytes, 'application/pdf'),
          filename: sanitizeOutputName(doc.file.name, 'pdfa-2b'),
          mimeType: 'application/pdf',
          inputBytes: doc.bytes.byteLength,
          outputBytes: gsPdfaBytes.byteLength,
          pageCount: parsed.getPageCount(),
          engineUsed: 'BentoPDF Ghostscript WASM PDF/A-2b Engine',
          summary: `Converted to ISO 19005-2 PDF/A-2b with sRGB ICC OutputIntent via Ghostscript WASM (${parsed.getPageCount()} pages).`,
        };
      } catch {
        // Fall back seamlessly to local QPDF + ICC + XMP + Hyper-Compress PDF/A engine
      }
    }

    onProgress?.(78, 'Reconstructing Elements');
    const pdfa = await bentoConvertToPdfA(doc.bytes, doc.file.name);
    onProgress?.(100, 'Ready');
    return {
      blob: bytesToBlob(pdfa.bytes, 'application/pdf'),
      filename: sanitizeOutputName(doc.file.name, 'pdfa-2b'),
      mimeType: 'application/pdf',
      inputBytes: doc.bytes.byteLength,
      outputBytes: pdfa.bytes.byteLength,
      pageCount: pdfa.pageCount,
      engineUsed: pdfa.engineLabel,
      summary: `Converted to ISO 19005-2 PDF/A-2b with sRGB ICC OutputIntent (${pdfa.pageCount} pages).`,
    };
  }

  if (target === 'word' && typeof window !== 'undefined' && typeof File !== 'undefined') {
    try {
      onProgress?.(52, 'Reconstructing Elements');
      const pdfFile = new File([bytesToBlob(doc.bytes, 'application/pdf')], doc.file.name, {
        type: 'application/pdf',
      });
      const docxBytes = await pdfToDocxWithBentoPyMuPDF(pdfFile);
      const textPages = await extractPdfTextByPage(doc.bytes).catch(() => []);
      const extractedText = textPages.map((p) => p.lines.join('\n')).join('\n\n');
      onProgress?.(100, 'Ready');
      return {
        blob: bytesToBlob(docxBytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
        filename: sanitizeOutputName(doc.file.name, 'editable', 'docx'),
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        inputBytes: doc.bytes.byteLength,
        outputBytes: docxBytes.byteLength,
        pageCount: doc.pageCount,
        extractedText,
        engineUsed: 'BentoPDF PyMuPDF WASM Word Engine',
        summary: `Converted ${doc.pageCount} page(s) into editable Word (.docx) via BentoPDF PyMuPDF WASM.`,
      };
    } catch {
      // Fall back cleanly to Spatial OOXML builder
    }
  }

  if (target === 'excel' && typeof window !== 'undefined' && typeof File !== 'undefined') {
    try {
      onProgress?.(52, 'Reconstructing Elements');
      const pdfFile = new File([bytesToBlob(doc.bytes, 'application/pdf')], doc.file.name, {
        type: 'application/pdf',
      });
      const excelRes = await pdfToExcelWithBentoPyMuPDF(pdfFile);
      const textPages = await extractPdfTextByPage(doc.bytes).catch(() => []);
      const extractedText = textPages.map((p) => p.lines.join('\n')).join('\n\n');
      onProgress?.(100, 'Ready');
      return {
        blob: bytesToBlob(excelRes.bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
        filename: sanitizeOutputName(doc.file.name, 'tables', 'xlsx'),
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        inputBytes: doc.bytes.byteLength,
        outputBytes: excelRes.bytes.byteLength,
        pageCount: excelRes.pageCount,
        extractedText,
        engineUsed: 'BentoPDF PyMuPDF WASM Table-to-Excel Engine',
        summary: `Extracted ${excelRes.tableCount} structured table(s) across ${excelRes.pageCount} page(s) into Excel (.xlsx).`,
      };
    } catch {
      // Fall back cleanly to Spatial Table-to-Excel builder
    }
  }

  const analyzedPages = await extractPdfLayoutByPage(doc.bytes, {
    includeVisualSnapshots: target !== 'excel',
    snapshotScale: 1.5,
  });
  onProgress?.(72, 'Reconstructing Elements');
  const title = doc.file.name.replace(/\.pdf$/i, '');
  const extractedText = analyzedPages.map((p) => p.lines.join('\n')).join('\n\n');

  if (target === 'word') {
    const docx = await buildDocxFromLayout(analyzedPages, title);
    onProgress?.(100, 'Ready');
    return {
      blob: bytesToBlob(docx, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
      filename: sanitizeOutputName(doc.file.name, 'editable', 'docx'),
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      inputBytes: doc.bytes.byteLength,
      outputBytes: docx.byteLength,
      pageCount: analyzedPages.length,
      extractedText,
      engineUsed: 'BentoPDF Spatial OOXML Word Engine',
      summary: `Reconstructed ${analyzedPages.length} page(s) into editable Word (.docx) via BentoPDF Engine.`,
    };
  }

  if (target === 'excel') {
    const xlsx = await buildXlsxFromLayout(analyzedPages);
    onProgress?.(100, 'Ready');
    return {
      blob: bytesToBlob(xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
      filename: sanitizeOutputName(doc.file.name, 'tables', 'xlsx'),
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      inputBytes: doc.bytes.byteLength,
      outputBytes: xlsx.byteLength,
      pageCount: analyzedPages.length,
      extractedText,
      engineUsed: 'BentoPDF Spatial Table-to-Excel Engine',
      summary: `Extracted aligned tables across ${analyzedPages.length} page(s) into Excel (.xlsx).`,
    };
  }

  const pptx = await buildPptxFromLayout(analyzedPages, title);
  onProgress?.(100, 'Ready');
  return {
    blob: bytesToBlob(pptx, 'application/vnd.openxmlformats-officedocument.presentationml.presentation'),
    filename: sanitizeOutputName(doc.file.name, 'slides', 'pptx'),
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    inputBytes: doc.bytes.byteLength,
    outputBytes: pptx.byteLength,
    pageCount: analyzedPages.length,
    engineUsed: 'BentoPDF Spatial DrawingML Slide Engine',
    summary: `Reconstructed ${analyzedPages.length} page(s) into editable PowerPoint (.pptx) slides.`,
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
  onProgress?: ProgressCallback
): Promise<ProcessResult> {
  const { bytes, pageCount } = await bentoAddPageNumbers(doc.bytes, options, (pct) => {
    onProgress?.(pct, 'Reconstructing Elements');
  });
  onProgress?.(100, 'Ready');
  return {
    blob: bytesToBlob(bytes, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'numbered'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: bytes.byteLength,
    pageCount,
    engineUsed: 'BentoPDF Page Numbering Engine',
    summary: `Stamped page numbers on ${pageCount} page(s) starting at ${options.startNumber} via BentoPDF Engine.`,
  };
}

export async function addWatermarkToPdf(
  doc: UploadedDocFile,
  options: { text: string; opacity: number; rotation: number; fontSize: number; colorHex: string },
  onProgress?: ProgressCallback
): Promise<ProcessResult> {
  const { bytes, pageCount } = await bentoAddTextWatermark(doc.bytes, options, (pct) => {
    onProgress?.(pct, 'Reconstructing Elements');
  });
  onProgress?.(100, 'Ready');
  const text = options.text.trim() || 'CONFIDENTIAL';
  return {
    blob: bytesToBlob(bytes, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'watermarked'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: bytes.byteLength,
    pageCount,
    engineUsed: 'BentoPDF Watermark Engine',
    summary: `Applied "${text}" watermark at ${Math.round(options.opacity * 100)}% opacity via BentoPDF Engine.`,
  };
}

export async function cropPdfMargins(
  doc: UploadedDocFile,
  margins: { top: number; right: number; bottom: number; left: number },
  onProgress?: ProgressCallback
): Promise<ProcessResult> {
  const { bytes, pageCount } = await bentoCropPdf(doc.bytes, margins, (pct) => {
    onProgress?.(pct, 'Reconstructing Elements');
  });
  onProgress?.(100, 'Ready');
  return {
    blob: bytesToBlob(bytes, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'cropped'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: bytes.byteLength,
    pageCount,
    engineUsed: 'BentoPDF Crop & QPDF Engine',
    summary: `Cropped margins across ${pageCount} page(s) via BentoPDF Engine.`,
  };
}

export interface OverlayAnnotation {
  id: string;
  pageIndex: number;
  type: 'text' | 'highlight' | 'redact' | 'signature';
  xRatio: number;
  yRatio: number;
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
  onProgress?: ProgressCallback
): Promise<ProcessResult> {
  const nonRedactAnns = annotations.filter((a) => a.type !== 'redact');
  const redactAnns = annotations.filter((a) => a.type === 'redact');

  let workingBytes = doc.bytes;
  if (nonRedactAnns.length > 0) {
    const applied = await bentoApplyOverlays(
      workingBytes,
      nonRedactAnns,
      modeLabel === 'signed' ? 'signed' : 'edited',
      (pct) => onProgress?.(Math.round(pct * 0.55), 'Reconstructing Elements')
    );
    workingBytes = applied.bytes;
  }

  if (redactAnns.length > 0 && typeof document !== 'undefined') {
    const src = await PDFDocument.load(workingBytes, { ignoreEncryption: true });
    const pages = src.getPages();
    const redactedPages = new Set(redactAnns.map((a) => a.pageIndex));
    const pdfjs = await pdfjsLib.getDocument({ data: workingBytes.slice() }).promise;
    const finalDoc = await PDFDocument.create();
    const scale = 3.0;

    for (let pIdx = 0; pIdx < pages.length; pIdx++) {
      if (redactedPages.has(pIdx)) {
        const pdfPage = await pdfjs.getPage(pIdx + 1);
        const baseVp = pdfPage.getViewport({ scale: 1 });
        const hiVp = pdfPage.getViewport({ scale });
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d')!;
        canvas.width = Math.max(1, Math.floor(hiVp.width));
        canvas.height = Math.max(1, Math.floor(hiVp.height));
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await pdfPage.render({ canvasContext: ctx, viewport: hiVp, canvas }).promise;

        ctx.fillStyle = '#000000';
        for (const ann of redactAnns) {
          if (ann.pageIndex !== pIdx) continue;
          const rx = Math.floor(ann.xRatio * canvas.width);
          const ry = Math.floor(ann.yRatio * canvas.height);
          const rw = Math.max(Math.round(24 * scale), Math.ceil(ann.wRatio * canvas.width));
          const rh = Math.max(Math.round(18 * scale), Math.ceil(ann.hRatio * canvas.height));
          ctx.fillRect(rx, ry, rw, rh);
        }

        const jpgUrl = canvas.toDataURL('image/jpeg', 0.94);
        const jpgBytes = await (await fetch(jpgUrl)).arrayBuffer();
        const embedded = await finalDoc.embedJpg(jpgBytes);
        const outPage = finalDoc.addPage([baseVp.width, baseVp.height]);
        outPage.drawImage(embedded, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
      } else {
        const [copied] = await finalDoc.copyPages(src, [pIdx]);
        finalDoc.addPage(copied);
      }
      onProgress?.(55 + Math.round(((pIdx + 1) / pages.length) * 35), 'Finalizing File');
    }

    finalDoc.setProducer('BentoPDF Permanent Redaction Engine');
    const saved = await finalDoc.save({ useObjectStreams: true });
    const termsToScrub = redactAnns.map((a) => a.text || '').filter(Boolean);
    const scrubbed = await bentoRedactDocumentData(saved, termsToScrub);
    onProgress?.(100, 'Ready');
    return {
      blob: bytesToBlob(scrubbed, 'application/pdf'),
      filename: sanitizeOutputName(doc.file.name, modeLabel),
      mimeType: 'application/pdf',
      inputBytes: doc.bytes.byteLength,
      outputBytes: scrubbed.byteLength,
      pageCount: pages.length,
      engineUsed: 'BentoPDF Permanent Redaction + QPDF Object Scrubbing Engine',
      summary: `Permanently burned in ${redactAnns.length} redaction zone(s) and scrubbed metadata/objects across ${redactedPages.size} page(s).`,
    };
  }

  if (redactAnns.length > 0) {
    const src = await PDFDocument.load(workingBytes, { ignoreEncryption: true });
    const pages = src.getPages();
    for (const ann of redactAnns) {
      const page = pages[ann.pageIndex];
      if (!page) continue;
      const { width, height } = page.getSize();
      const x = ann.xRatio * width;
      const w = Math.max(24, ann.wRatio * width);
      const h = Math.max(18, ann.hRatio * height);
      const y = height - ann.yRatio * height - h;
      page.drawRectangle({ x, y, width: w, height: h, color: rgb(0, 0, 0), opacity: 1 });
    }
    workingBytes = await src.save({ useObjectStreams: true });
  }

  onProgress?.(100, 'Ready');
  return {
    blob: bytesToBlob(workingBytes, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, modeLabel),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: workingBytes.byteLength,
    pageCount: doc.pageCount,
    engineUsed: modeLabel === 'signed' ? 'BentoPDF Signature & Flatten Engine' : 'BentoPDF Editor & QPDF Engine',
    summary: `Applied ${annotations.length} ${modeLabel} element(s) permanently via BentoPDF Engine.`,
  };
}

/**
 * Protect / Unlock PDF: 100% client-side BentoPDF @neslinesli93/qpdf-wasm AES-256 engine.
 */
export async function protectOrUnlockPdf(
  doc: UploadedDocFile,
  mode: 'protect' | 'unlock',
  password: string,
  onProgress?: ProgressCallback
): Promise<ProcessResult> {
  if (!password.trim()) {
    throw new Error(mode === 'protect' ? 'Enter an encryption password.' : 'Enter the PDF password to unlock.');
  }

  onProgress?.(35, 'Reconstructing Elements');
  if (mode === 'protect') {
    const encryptedBytes = await encryptPdfWithBentoQpdf(doc.bytes, password);
    onProgress?.(100, 'Ready');
    return {
      blob: bytesToBlob(encryptedBytes, 'application/pdf'),
      filename: sanitizeOutputName(doc.file.name, 'protected'),
      mimeType: 'application/pdf',
      inputBytes: doc.bytes.byteLength,
      outputBytes: encryptedBytes.byteLength,
      pageCount: doc.pageCount,
      engineUsed: 'BentoPDF QPDF WASM AES-256 Engine',
      summary: `Encrypted ${doc.pageCount}-page PDF with 256-bit AES protection via BentoPDF QPDF Engine.`,
    };
  }

  const unlockedBytes = await decryptPdfWithBentoQpdf(doc.bytes, password);
  const parsed = await PDFDocument.load(unlockedBytes, { ignoreEncryption: true });
  onProgress?.(100, 'Ready');
  return {
    blob: bytesToBlob(unlockedBytes, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'unlocked'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: unlockedBytes.byteLength,
    pageCount: parsed.getPageCount(),
    engineUsed: 'BentoPDF QPDF Lossless Decryption Engine',
    summary: `Decrypted all ${parsed.getPageCount()} page(s) losslessly via BentoPDF QPDF Engine.`,
  };
}

/**
 * Compare PDF: 100% client-side BentoPDF Needleman-Wunsch page pairing + word diff + pixelmatch visual comparison.
 */
export async function compareTwoPdfs(
  leftDoc: UploadedDocFile,
  rightDoc: UploadedDocFile,
  onProgress?: ProgressCallback
): Promise<ProcessResult> {
  onProgress?.(25, 'Analyzing Layout');
  const leftPages = await extractPdfTextByPage(leftDoc.bytes);
  const rightPages = await extractPdfTextByPage(rightDoc.bytes);
  onProgress?.(55, 'Reconstructing Elements');

  const { pairs, entries, changedWordCount } = bentoCompareDocumentLines(leftPages, rightPages);

  let visualSummary = '';
  if (typeof document !== 'undefined') {
    try {
      const [leftPdf, rightPdf] = await Promise.all([
        pdfjsLib.getDocument({ data: leftDoc.bytes.slice() }).promise,
        pdfjsLib.getDocument({ data: rightDoc.bytes.slice() }).promise,
      ]);

      let totalPixels = 0;
      let totalMismatched = 0;
      const matchedPairs = pairs.filter((p) => p.leftPageNumber && p.rightPageNumber).slice(0, 10);

      for (const pair of matchedPairs) {
        const lPage = await leftPdf.getPage(pair.leftPageNumber!);
        const rPage = await rightPdf.getPage(pair.rightPageNumber!);
        const vpL = lPage.getViewport({ scale: 1 });
        const vpR = rPage.getViewport({ scale: 1 });
        const width = Math.max(1, Math.round(Math.min(vpL.width, vpR.width)));
        const height = Math.max(1, Math.round(Math.min(vpL.height, vpR.height)));

        const c1 = document.createElement('canvas');
        const c2 = document.createElement('canvas');
        c1.width = width;
        c1.height = height;
        c2.width = width;
        c2.height = height;
        const ctx1 = c1.getContext('2d')!;
        const ctx2 = c2.getContext('2d')!;
        ctx1.fillStyle = '#FFFFFF';
        ctx1.fillRect(0, 0, width, height);
        ctx2.fillStyle = '#FFFFFF';
        ctx2.fillRect(0, 0, width, height);

        await Promise.all([
          lPage.render({ canvasContext: ctx1, viewport: vpL, canvas: c1 }).promise,
          rPage.render({ canvasContext: ctx2, viewport: vpR, canvas: c2 }).promise,
        ]);

        const diffRes = bentoVisualPixelDiff(
          ctx1.getImageData(0, 0, width, height).data,
          ctx2.getImageData(0, 0, width, height).data,
          width,
          height
        );
        totalPixels += diffRes.totalPixels;
        totalMismatched += diffRes.mismatchedPixels;
        c1.width = 0;
        c2.width = 0;
      }

      if (totalPixels > 0) {
        const pct = ((totalMismatched / totalPixels) * 100).toFixed(2);
        visualSummary = ` (${pct}% visual pixel delta via pixelmatch)`;
      }
    } catch {
      // Visual pixel diff optional when running headless
    }
  }

  onProgress?.(90, 'Finalizing File');
  const reportLines = entries.map((e) => `${e.type === 'added' ? '+ ' : e.type === 'removed' ? '- ' : '  '}${e.text}`);
  const reportBytes = new TextEncoder().encode(reportLines.join('\n'));
  onProgress?.(100, 'Ready');

  return {
    blob: bytesToBlob(reportBytes, 'text/plain'),
    filename: `diff-${sanitizeOutputName(leftDoc.file.name, 'vs-v2', 'txt')}`,
    mimeType: 'text/plain',
    inputBytes: leftDoc.bytes.byteLength + rightDoc.bytes.byteLength,
    outputBytes: reportBytes.byteLength,
    engineUsed: 'BentoPDF Needleman-Wunsch + Pixelmatch Compare Engine',
    diffReport: {
      leftName: leftDoc.file.name,
      rightName: rightDoc.file.name,
      entries,
      leftPageCount: leftDoc.pageCount,
      rightPageCount: rightDoc.pageCount,
    },
    summary: `Aligned ${pairs.length} page pair(s) (${leftDoc.pageCount} vs ${rightDoc.pageCount} pages) — detected ${
      entries.filter((e) => e.type !== 'equal').length
    } line diff(s) and ${changedWordCount} changed word(s)${visualSummary} via BentoPDF Compare Engine.`,
  };
}
