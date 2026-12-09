import { compressWithBentoHyper } from '../bentopdf';
import { COMPRESSION_PRESETS, CompressionLevel, sanitizeOutputName } from '../pdfUtils';
import { submitServerConversionJob } from './asyncJobClient';
import { bytesToBlob, ProcessResult, ProgressCallback, UploadedDocFile } from './types';

/**
 * Compresses a PDF using BentoPDF's hyper-compress-wasm engine (server job first,
 * with direct local hyper-compress-wasm WASM execution fallback in browser).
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
        `${preset.label} applied via BentoPDF Hyper-Compress WASM across ${doc.pageCount} page(s).`,
    };
  }

  onProgress?.(30, 'Analyzing Layout');
  onProgress?.(65, 'Reconstructing Elements');
  const hyperRes = await compressWithBentoHyper(doc.bytes, { level });
  onProgress?.(94, 'Finalizing File');

  const outBytes = hyperRes.data;
  onProgress?.(100, 'Ready');

  return {
    blob: bytesToBlob(outBytes, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'compressed'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: outBytes.byteLength,
    pageCount: doc.pageCount,
    engineUsed: hyperRes.engineLabel,
    summary: `${preset.label} applied via ${hyperRes.engineLabel} across ${doc.pageCount} page(s).`,
  };
}
