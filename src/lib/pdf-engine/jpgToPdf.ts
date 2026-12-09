import { PDFDocument } from 'pdf-lib';
import { computeImageFit, sanitizeOutputName } from '../pdfUtils';
import { bytesToBlob, ProcessResult } from './types';

export interface ImagePdfOptions {
  pageSize: 'a4' | 'letter' | 'fit';
  orientation: 'portrait' | 'landscape';
  margin: number;
}

export interface RawImageInput {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}

/**
 * BentoPDF JPG/PNG/TIFF/WEBP -> PDF engine working in both browser and Node tests.
 */
export async function imagesBytesToPdf(
  inputs: RawImageInput[],
  options: ImagePdfOptions,
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number; inputBytes: number }> {
  if (!inputs.length) {
    throw new Error('Upload at least one JPG, PNG, or WEBP image.');
  }

  const out = await PDFDocument.create();
  let inputBytes = 0;

  for (let i = 0; i < inputs.length; i++) {
    const item = inputs[i];
    inputBytes += item.bytes.byteLength;

    const isPng = item.mimeType === 'image/png' || item.name.toLowerCase().endsWith('.png');
    const embedded = isPng ? await out.embedPng(item.bytes) : await out.embedJpg(item.bytes);

    let pageW = embedded.width;
    let pageH = embedded.height;
    if (options.pageSize === 'a4') {
      pageW = options.orientation === 'portrait' ? 595.28 : 841.89;
      pageH = options.orientation === 'portrait' ? 841.89 : 595.28;
    } else if (options.pageSize === 'letter') {
      pageW = options.orientation === 'portrait' ? 612 : 792;
      pageH = options.orientation === 'portrait' ? 792 : 612;
    }

    const fit = computeImageFit(embedded.width, embedded.height, pageW, pageH, options.margin);
    const page = out.addPage([pageW, pageH]);
    page.drawImage(embedded, fit);
    onProgress?.(Math.round(((i + 1) / inputs.length) * 100));
  }

  out.setProducer('BentoPDF Image-to-PDF Engine');
  out.setCreator('BentoPDF');
  const bytes = new Uint8Array(await out.save({ useObjectStreams: true }));
  return { bytes, pageCount: out.getPageCount(), inputBytes };
}

async function normalizeImageFile(file: File): Promise<RawImageInput> {
  const raw = new Uint8Array(await file.arrayBuffer());
  const lower = file.name.toLowerCase();
  if (
    file.type === 'image/png' ||
    lower.endsWith('.png') ||
    file.type === 'image/jpeg' ||
    file.type === 'image/jpg' ||
    /\.(jpe?g)$/i.test(lower)
  ) {
    return { name: file.name, mimeType: file.type, bytes: raw };
  }

  // TIFF decoding via BentoPDF UTIF engine
  if (lower.endsWith('.tif') || lower.endsWith('.tiff') || file.type === 'image/tiff') {
    const UTIF = await import('utif');
    const ifds = UTIF.decode(raw.buffer);
    if (ifds.length > 0) {
      UTIF.decodeImage(raw.buffer, ifds[0]);
      const rgba = UTIF.toRGBA8(ifds[0]);
      const canvas = document.createElement('canvas');
      canvas.width = ifds[0].width;
      canvas.height = ifds[0].height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const imgData = new ImageData(new Uint8ClampedArray(rgba), ifds[0].width, ifds[0].height);
        ctx.putImageData(imgData, 0, 0);
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('TIFF conversion failed.'))), 'image/png')
        );
        return {
          name: `${file.name}.png`,
          mimeType: 'image/png',
          bytes: new Uint8Array(await blob.arrayBuffer()),
        };
      }
    }
  }

  // Decode WEBP/BMP/GIF via browser canvas into PNG bytes
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable for image normalization.');
  ctx.drawImage(bitmap, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image conversion failed.'))), 'image/png')
  );
  return {
    name: `${file.name}.png`,
    mimeType: 'image/png',
    bytes: new Uint8Array(await blob.arrayBuffer()),
  };
}

export async function imagesToPdf(
  files: File[],
  options: ImagePdfOptions,
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const normalized: RawImageInput[] = [];
  for (let i = 0; i < files.length; i++) {
    normalized.push(await normalizeImageFile(files[i]));
    onProgress?.(Math.round(((i + 1) / Math.max(1, files.length)) * 35));
  }

  const { bytes, pageCount, inputBytes } = await imagesBytesToPdf(normalized, options, (pct) => {
    onProgress?.(35 + Math.round(pct * 0.65));
  });

  return {
    blob: bytesToBlob(bytes, 'application/pdf'),
    filename: sanitizeOutputName(files[0]?.name || 'images', 'converted'),
    mimeType: 'application/pdf',
    inputBytes,
    outputBytes: bytes.byteLength,
    pageCount,
    engineUsed: 'BentoPDF Image-to-PDF Engine',
    summary: `Converted ${files.length} image(s) into a ${pageCount}-page PDF via BentoPDF Engine.`,
  };
}
