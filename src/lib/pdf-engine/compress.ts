import { PDFDict, PDFDocument, PDFName, PDFSignature } from 'pdf-lib';
import { sanitizeOutputName } from '../pdfUtils';
import { bytesToBlob, ProcessResult, UploadedDocFile } from './types';

export async function compressPdf(
  doc: UploadedDocFile,
  onProgress?: (pct: number) => void
): Promise<ProcessResult> {
  onProgress?.(10);
  const pdf = await PDFDocument.load(doc.bytes.slice(), { updateMetadata: false });
  const acroForm = pdf.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  const hasXfa = acroForm?.has(PDFName.of('XFA')) ?? false;
  const hasSignatureField = !hasXfa && !!acroForm &&
    pdf.getForm().getFields().some((field) => field instanceof PDFSignature);
  const hasByteRange = /\/ByteRange\s*\[/.test(new TextDecoder('latin1').decode(doc.bytes));

  let output = doc.bytes;
  let summary = 'This PDF is already optimized; the original file was retained.';

  if (hasSignatureField || hasByteRange) {
    summary = 'The original file was retained to avoid invalidating a digital signature.';
  } else if (hasXfa) {
    summary = 'The original file was retained to preserve its XFA form.';
  } else {
    onProgress?.(40);
    const optimized = await pdf.save({ useObjectStreams: true, updateFieldAppearances: false });
    if (optimized.byteLength < doc.bytes.byteLength) {
      output = optimized;
      summary = 'PDF structure optimized without rasterizing text or images.';
    }
  }

  onProgress?.(100);
  return {
    blob: bytesToBlob(output, 'application/pdf'),
    filename: sanitizeOutputName(doc.file.name, 'compressed'),
    mimeType: 'application/pdf',
    inputBytes: doc.bytes.byteLength,
    outputBytes: output.byteLength,
    pageCount: pdf.getPageCount(),
    summary,
  };
}
