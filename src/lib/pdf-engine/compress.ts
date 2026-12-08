import { PDFDocument } from 'pdf-lib';
import { COMPRESSION_PRESETS, CompressionLevel, sanitizeOutputName } from '../pdfUtils';
import { pdfjsLib } from './renderer';
import { bytesToBlob, ProcessResult, UploadedDocFile } from './types';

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
 * Compresses a PDF in the browser using pdfjs-dist rasterization + JPEG re-encoding
 * coupled with pdf-lib object stream optimization, picking the smaller valid output
 * when lossless stream compaction beats rasterization on vector-only PDFs.
 */
export async function compressPdf(
  doc: UploadedDocFile,
  level: CompressionLevel,
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const preset = COMPRESSION_PRESETS[level];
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
    onProgress?.(Math.round((i / pdf.numPages) * 92));
  }

  out.setProducer('GiantPDF Browser Optimizer');
  out.setCreator('GiantPDF');
  const rasterSaved = await out.save({ useObjectStreams: true });
  let finalBytes = rasterSaved;

  // On clean vector PDFs (especially in 'less' mode), structural object-stream optimization can be smaller
  if (rasterSaved.byteLength >= doc.bytes.byteLength) {
    const src = await PDFDocument.load(doc.bytes, { ignoreEncryption: true });
    src.setProducer('GiantPDF Browser Optimizer');
    src.setCreator('GiantPDF');
    const streamSaved = await src.save({ useObjectStreams: true });
    if (streamSaved.byteLength < finalBytes.byteLength) {
      finalBytes = streamSaved;
    }
  }

  onProgress?.(100);

  return {
    blob: bytesToBlob(finalBytes, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'compressed'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: finalBytes.byteLength,
    pageCount: out.getPageCount(),
    summary: `${preset.label} applied across ${pdf.numPages} page(s).`,
  };
}
