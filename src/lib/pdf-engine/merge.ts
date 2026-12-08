import { PDFDocument, degrees } from 'pdf-lib';
import { sanitizeOutputName } from '../pdfUtils';
import { bytesToBlob, PageItem, ProcessResult, UploadedDocFile } from './types';

export interface MergeSource {
  id: string;
  name: string;
  bytes: Uint8Array;
}

/**
 * Pure pdf-lib merge implementation that works both in browser and Node tests.
 */
export async function mergePdfBytes(
  sources: MergeSource[],
  orderedPages: Array<{ docId: string; pageIndex: number; rotation?: number }>,
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number; inputBytes: number }> {
  if (!sources.length) {
    throw new Error('Upload at least one PDF document to merge.');
  }
  if (!orderedPages.length) {
    throw new Error('Select at least one page to include in the merged PDF.');
  }

  const outDoc = await PDFDocument.create();
  const docMap = new Map<string, PDFDocument>();
  let inputBytes = 0;

  for (const src of sources) {
    inputBytes += src.bytes.byteLength;
    docMap.set(src.id, await PDFDocument.load(src.bytes, { ignoreEncryption: true }));
  }

  const total = orderedPages.length;
  for (let i = 0; i < total; i++) {
    const item = orderedPages[i];
    const srcDoc = docMap.get(item.docId);
    if (!srcDoc) continue;
    if (item.pageIndex < 0 || item.pageIndex >= srcDoc.getPageCount()) continue;

    const [copied] = await outDoc.copyPages(srcDoc, [item.pageIndex]);
    if (item.rotation) {
      const prev = copied.getRotation().angle;
      copied.setRotation(degrees(((prev + item.rotation) % 360 + 360) % 360));
    }
    outDoc.addPage(copied);
    onProgress?.(Math.round(((i + 1) / total) * 100));
  }

  if (outDoc.getPageCount() === 0) {
    throw new Error('No valid pages found to merge.');
  }

  outDoc.setProducer('GiantPDF Merge Engine');
  outDoc.setCreator('GiantPDF');
  const bytes = await outDoc.save({ useObjectStreams: true });
  return { bytes, pageCount: outDoc.getPageCount(), inputBytes };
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
    summary: `Merged ${docs.length} document(s) into ${pageCount} page(s).`,
  };
}
