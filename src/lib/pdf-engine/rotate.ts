import { bentoRotatePdfPages } from '../bentopdf';
import { sanitizeOutputName } from '../pdfUtils';
import { bytesToBlob, ProcessResult, UploadedDocFile } from './types';

/**
 * BentoPDF page rotation engine for browser and Node tests.
 */
export async function rotatePdfBytes(
  sourceBytes: Uint8Array,
  rotations: Record<number, number>,
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  return bentoRotatePdfPages(sourceBytes, rotations, onProgress);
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
    engineUsed: 'BentoPDF Rotate & QPDF Engine',
    summary:
      rotatedCount > 0
        ? `Updated orientation on ${rotatedCount} of ${pageCount} page(s) via BentoPDF Engine.`
        : `Saved ${pageCount} page(s) with current orientation via BentoPDF Engine.`,
  };
}
