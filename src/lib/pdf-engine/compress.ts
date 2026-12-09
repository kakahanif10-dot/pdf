import { PDFDocument } from 'pdf-lib';
import { COMPRESSION_PRESETS, CompressionLevel, sanitizeOutputName } from '../pdfUtils';
import { submitServerConversionJob } from './asyncJobClient';
import { pdfjsLib } from './renderer';
import { bytesToBlob, ProcessResult, ProgressCallback, UploadedDocFile } from './types';

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Compresses a PDF via the server Ghostscript vector-preserving engine first
 * (/screen, /ebook, /printer), falling back to client-side resampling when offline.
 */
export async function compressPdf(
  doc: UploadedDocFile,
  level: CompressionLevel,
  onProgress?: ProgressCallback
): Promise<ProcessResult> {
  const preset = COMPRESSION_PRESETS[level];

  const serverJob = await submitServerConversionJob(
    {
      operation: 'compress-pdf',
      file: { bytes: doc.bytes, name: doc.file.name, mimeType: 'application/pdf' },
      options: { compressionLevel: level },
    },
    onProgress
  );

  if (serverJob) {
    return {
      blob: bytesToBlob(serverJob.bytes, 'application/pdf'),
      filename: serverJob.filename || sanitizeOutputName(doc.file.name, 'compressed'),
      mimeType: 'application/pdf',
      inputBytes: doc.bytes.byteLength,
      outputBytes: serverJob.bytes.byteLength,
      pageCount: serverJob.pageCount || doc.pageCount,
      engineUsed: serverJob.engineUsed,
      summary:
        serverJob.summary ||
        `${preset.label} applied with vector text & font preservation across ${doc.pageCount} page(s).`,
    };
  }

  // Client-side fallback
  onProgress?.(20, 'Analyzing Layout');
  const pdf = await pdfjsLib.getDocument({ data: doc.bytes.slice() }).promise;
  const out = await PDFDocument.create();

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const baseViewport = page.getViewport({ scale: 1 });
    const renderViewport = page.getViewport({ scale: preset.scale });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable for PDF compression.');

    canvas.width = Math.max(1, Math.floor(renderViewport.width));
    canvas.height = Math.max(1, Math.floor(renderViewport.height));
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: renderViewport, canvas }).promise;

    const jpgDataUrl = canvas.toDataURL('image/jpeg', preset.jpegQuality);
    const jpgBytes = dataUrlToUint8Array(jpgDataUrl);
    const jpgImage = await out.embedJpg(jpgBytes);

    const outPage = out.addPage([baseViewport.width, baseViewport.height]);
    outPage.drawImage(jpgImage, {
      x: 0,
      y: 0,
      width: baseViewport.width,
      height: baseViewport.height,
    });
    onProgress?.(25 + Math.round((i / pdf.numPages) * 65), 'Reconstructing Elements');
  }

  onProgress?.(94, 'Finalizing File');
  out.setProducer('GiantPDF Browser Optimizer');
  out.setCreator('GiantPDF');
  const rasterSaved = await out.save({ useObjectStreams: true });
  let finalBytes = rasterSaved;

  if (rasterSaved.byteLength >= doc.bytes.byteLength) {
    const src = await PDFDocument.load(doc.bytes, { ignoreEncryption: true });
    src.setProducer('GiantPDF Browser Optimizer');
    src.setCreator('GiantPDF');
    const streamSaved = await src.save({ useObjectStreams: true });
    if (streamSaved.byteLength < finalBytes.byteLength) {
      finalBytes = streamSaved;
    }
  }

  onProgress?.(100, 'Ready');

  return {
    blob: bytesToBlob(finalBytes, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'compressed'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: finalBytes.byteLength,
    pageCount: out.getPageCount(),
    engineUsed: 'Browser Raster/Object-Stream Fallback',
    summary: `${preset.label} applied across ${pdf.numPages} page(s).`,
  };
}
