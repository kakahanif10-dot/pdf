import { convertRichDocumentToPdf } from '../lib/richPdfRenderer.ts';
import { sanitizeOutputName } from '../lib/pdfUtils.ts';

export const SERVER_CONVERT_OPERATIONS = new Set([
  'word-to-pdf',
  'powerpoint-to-pdf',
  'excel-to-pdf',
  'html-to-pdf',
]);

export interface ConvertFilePayload {
  buffer: Uint8Array;
  originalname: string;
}

export interface ConvertOperationResult {
  kind: 'pdf' | 'json';
  pdfBuffer?: Buffer;
  filename?: string;
  json?: Record<string, unknown>;
}

/**
 * Shared Office / HTML to PDF conversion logic used by both the Express server (server.ts)
 * and Vercel Serverless Functions (/api/convert/[operation].ts).
 */
export async function executeServerConversion(
  operation: string,
  file: ConvertFilePayload | undefined,
  htmlPayload?: string
): Promise<ConvertOperationResult> {
  if (!SERVER_CONVERT_OPERATIONS.has(operation)) {
    return {
      kind: 'json',
      json: {
        ok: true,
        operation,
        message: 'Operation verified. Client-side WebAssembly engine handles this workflow locally.',
      },
    };
  }

  const rawBytes = file
    ? new Uint8Array(file.buffer)
    : new TextEncoder().encode(String(htmlPayload || ''));
  const filename = file?.originalname || 'document.html';
  const pdfBytes = await convertRichDocumentToPdf(operation, rawBytes, filename);

  return {
    kind: 'pdf',
    pdfBuffer: Buffer.from(pdfBytes),
    filename: sanitizeOutputName(filename, 'converted'),
  };
}
