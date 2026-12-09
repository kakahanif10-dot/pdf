import {
  compressWithBentoGsWasm,
  compressWithBentoHyper,
  compressWithBentoPyMuPDF,
} from '../bentopdf';
import { COMPRESSION_PRESETS, CompressionLevel, sanitizeOutputName } from '../pdfUtils';
import { bytesToBlob, ProcessResult, ProgressCallback, UploadedDocFile } from './types';

/**
 * Compresses a PDF 100% client-side using BentoPDF's WASM compression engines:
 * PyMuPDF WASM -> Ghostscript WASM -> local Hyper-Compress WASM.
 */
export async function compressPdf(
  doc: UploadedDocFile,
  level: CompressionLevel,
  onProgress?: ProgressCallback
): Promise<ProcessResult> {
  const preset = COMPRESSION_PRESETS[level];
  onProgress?.(20, 'Analyzing Layout');

  let bestBytes: Uint8Array | null = null;
  let bestEngine = 'BentoPDF Hyper-Compress WASM';

  // 1. Primary BentoPDF PyMuPDF WASM engine (when running in browser)
  if (typeof window !== 'undefined' && typeof File !== 'undefined') {
    try {
      onProgress?.(40, 'Reconstructing Elements');
      const inputFile = new File([bytesToBlob(doc.bytes, 'application/pdf')], doc.file.name, {
        type: 'application/pdf',
      });
      const pymupdfBytes = await compressWithBentoPyMuPDF(inputFile, level);
      if (pymupdfBytes.byteLength > 0) {
        bestBytes = pymupdfBytes;
        bestEngine = 'BentoPDF PyMuPDF WASM';
      }
    } catch {
      // Continue to Ghostscript / Hyper-Compress WASM
    }

    // 2. For extreme/recommended levels, attempt BentoPDF Ghostscript WASM when needed
    if (!bestBytes || (level === 'extreme' && bestBytes.byteLength >= doc.bytes.byteLength * 0.9)) {
      try {
        onProgress?.(60, 'Reconstructing Elements');
        const gsPreset = level === 'extreme' ? 'screen' : level === 'less' ? 'printer' : 'ebook';
        const gsBytes = await compressWithBentoGsWasm(doc.bytes, gsPreset);
        if (gsBytes.byteLength > 0 && (!bestBytes || gsBytes.byteLength < bestBytes.byteLength)) {
          bestBytes = gsBytes;
          bestEngine = `BentoPDF Ghostscript WASM (/${gsPreset})`;
        }
      } catch {
        // Continue to local Hyper-Compress WASM
      }
    }
  }

  // 3. Always evaluate/fallback to BentoPDF local Hyper-Compress WASM
  try {
    onProgress?.(78, 'Reconstructing Elements');
    const hyperRes = await compressWithBentoHyper(doc.bytes, { level });
    if (
      hyperRes.data.byteLength > 0 &&
      (!bestBytes || hyperRes.data.byteLength < bestBytes.byteLength)
    ) {
      bestBytes = hyperRes.data;
      bestEngine = hyperRes.engineLabel;
    }
  } catch (err) {
    if (!bestBytes) {
      throw err;
    }
  }

  const outBytes = bestBytes || doc.bytes;
  onProgress?.(95, 'Finalizing File');
  onProgress?.(100, 'Ready');

  return {
    blob: bytesToBlob(outBytes, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'compressed'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: outBytes.byteLength,
    pageCount: doc.pageCount,
    engineUsed: bestEngine,
    summary: `${preset.label} applied via ${bestEngine} across ${doc.pageCount} page(s).`,
  };
}
