import { splitPdfWithBentoCpdf, type BentoSplitMode, type BentoSplitOptions } from '../bentopdf';
import { bytesToBlob, ProcessResult, UploadedDocFile } from './types';

export type SplitOperationMode = BentoSplitMode;
export type SplitOptions = BentoSplitOptions;

/**
 * BentoPDF split, extract, and remove-pages engine using CoherentPDF + pdf-lib + QPDF.
 */
export async function splitPdfBytes(
  sourceBytes: Uint8Array,
  sourceName: string,
  mode: SplitOperationMode,
  options: SplitOptions,
  onProgress?: (pct: number) => void
): Promise<{
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  pageCount: number;
  summary: string;
  engineLabel: string;
}> {
  return splitPdfWithBentoCpdf(sourceBytes, sourceName, mode, options, onProgress);
}

export async function splitOrExtractPdf(
  doc: UploadedDocFile,
  mode: SplitOperationMode,
  options: SplitOptions,
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  const result = await splitPdfBytes(doc.bytes, doc.file.name, mode, options, onProgress);
  return {
    blob: bytesToBlob(result.bytes, result.mimeType),
    filename: result.filename,
    mimeType: result.mimeType,
    inputBytes: doc.bytes.byteLength,
    outputBytes: result.bytes.byteLength,
    pageCount: result.pageCount,
    engineUsed: result.engineLabel,
    summary: result.summary,
  };
}
