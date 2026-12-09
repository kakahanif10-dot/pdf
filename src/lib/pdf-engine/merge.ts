import { bentoMergePdfs } from '../bentopdf';
import { sanitizeOutputName } from '../pdfUtils';
import { bytesToBlob, PageItem, ProcessResult, UploadedDocFile } from './types';

export interface MergeSource {
  id: string;
  name: string;
  bytes: Uint8Array;
}

/**
 * BentoPDF merge & organize engine working in both browser and Node tests.
 */
export async function mergePdfBytes(
  sources: MergeSource[],
  orderedPages: Array<{ docId: string; pageIndex: number; rotation?: number }>,
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number; inputBytes: number }> {
  return bentoMergePdfs(sources, orderedPages, onProgress);
}

export async function mergePdfDocuments(
  docs: UploadedDocFile[],
  orderedPages: PageItem[],
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const { bytes, pageCount, inputBytes } = await mergePdfBytes(
    docs.map((d) => ({ id: d.id, name: d.file.name, bytes: d.bytes })),
    orderedPages,
    onProgress
  );

  return {
    blob: bytesToBlob(bytes, 'application/pdf'),
    filename: sanitizeOutputName(docs[0]?.file.name || 'combined', 'merged'),
    mimeType: 'application/pdf',
    inputBytes,
    outputBytes: bytes.byteLength,
    pageCount,
    engineUsed: 'BentoPDF Merge & QPDF Repair Engine',
    summary: `Merged ${docs.length} document(s) into ${pageCount} page(s) via BentoPDF Engine.`,
  };
}
