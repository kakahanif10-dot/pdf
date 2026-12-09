import { mergePdfsWithBentoCpdf } from '../bentopdf';
import { sanitizeOutputName } from '../pdfUtils';
import { bytesToBlob, PageItem, ProcessResult, UploadedDocFile } from './types';

export interface MergeSource {
  id: string;
  name: string;
  bytes: Uint8Array;
}

/**
 * BentoPDF merge & organize engine using CoherentPDF Web Worker (/workers/merge.worker.js)
 * when merging full files in-browser, with pdf-lib + QPDF WASM for custom reordering/Node tests.
 */
export async function mergePdfBytes(
  sources: MergeSource[],
  orderedPages?: Array<{ docId: string; pageIndex: number; rotation?: number }>,
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number; inputBytes: number; engineLabel: string }> {
  return mergePdfsWithBentoCpdf(sources, orderedPages, onProgress);
}

export async function mergePdfDocuments(
  docs: UploadedDocFile[],
  orderedPages: PageItem[],
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const isDefaultOrder =
    orderedPages.length === 0 ||
    (docs.every((d) => d.pageCount > 0) &&
      orderedPages.length === docs.reduce((acc, d) => acc + d.pageCount, 0) &&
      (() => {
        let cursor = 0;
        for (const d of docs) {
          for (let p = 0; p < d.pageCount; p++) {
            const item = orderedPages[cursor++];
            if (!item || item.docId !== d.id || item.pageIndex !== p || (item.rotation || 0) % 360 !== 0) {
              return false;
            }
          }
        }
        return true;
      })());

  const { bytes, pageCount, inputBytes, engineLabel } = await mergePdfBytes(
    docs.map((d) => ({ id: d.id, name: d.file.name, bytes: d.bytes })),
    isDefaultOrder ? undefined : orderedPages,
    onProgress
  );

  return {
    blob: bytesToBlob(bytes, 'application/pdf'),
    filename: sanitizeOutputName(docs[0]?.file.name || 'combined', 'merged'),
    mimeType: 'application/pdf',
    inputBytes,
    outputBytes: bytes.byteLength,
    pageCount,
    engineUsed: engineLabel,
    summary: `Merged ${docs.length} document(s) into ${pageCount} page(s) via ${engineLabel}.`,
  };
}
