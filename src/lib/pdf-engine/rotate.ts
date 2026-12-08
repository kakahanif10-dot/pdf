import { PDFDocument, degrees } from 'pdf-lib';
import { sanitizeOutputName } from '../pdfUtils';
import { bytesToBlob, ProcessResult, UploadedDocFile } from './types';

/**
 * Pure pdf-lib page rotation engine for browser and Node tests.
 */
export async function rotatePdfBytes(
  sourceBytes: Uint8Array,
  rotations: Record<number, number>,
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const src = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const pages = src.getPages();

  pages.forEach((page, idx) => {
    const delta = rotations[idx] || 0;
    if (delta !== 0) {
      const curr = page.getRotation().angle;
      page.setRotation(degrees(((curr + delta) % 360 + 360) % 360));
    }
    onProgress?.(Math.round(((idx + 1) / Math.max(1, pages.length)) * 100));
  });

  const bytes = await src.save({ useObjectStreams: true });
  return { bytes, pageCount: pages.length };
}

export async function rotatePdfPages(
  doc: UploadedDocFile,
  rotations: Record<number, number>,
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const { bytes, pageCount } = await rotatePdfBytes(doc.bytes, rotations, onProgress);
  const rotatedCount = Object.values(rotations).filter((deg) => ((deg % 360) + 360) % 360 !== 0).length;

  return {
    blob: bytesToBlob(bytes, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'rotated'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: bytes.byteLength,
    pageCount,
    summary:
      rotatedCount > 0
        ? `Updated orientation on ${rotatedCount} of ${pageCount} page(s).`
        : `Saved ${pageCount} page(s) with current orientation.`,
  };
}
