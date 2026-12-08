import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { extractReadableTextFromOfficeBytes } from '../lib/officeBuilders';
import { sanitizeOutputName } from '../lib/pdfUtils';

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

  // Optional external Gotenberg worker forwarding when configured
  const gotenbergUrl = process.env.GOTENBERG_URL;
  if (gotenbergUrl && file) {
    try {
      const form = new FormData();
      const copy = new Uint8Array(file.buffer);
      form.append('files', new Blob([copy.buffer]), file.originalname);
      const endpoint =
        operation === 'html-to-pdf'
          ? `${gotenbergUrl}/forms/chromium/convert/html`
          : `${gotenbergUrl}/forms/libreoffice/convert`;
      const workerResp = await fetch(endpoint, { method: 'POST', body: form });
      if (workerResp.ok) {
        const outBuf = Buffer.from(await workerResp.arrayBuffer());
        return {
          kind: 'pdf',
          pdfBuffer: outBuf,
          filename: sanitizeOutputName(file.originalname, 'converted'),
        };
      }
    } catch {
      // Fall through to built-in TypeScript document builder
    }
  }

  const rawBytes = file
    ? new Uint8Array(file.buffer)
    : new TextEncoder().encode(String(htmlPayload || ''));
  const filename = file?.originalname || 'document.html';
  const lines = await extractReadableTextFromOfficeBytes(rawBytes, filename);

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let page = pdfDoc.addPage([595.28, 841.89]);
  page.drawText(filename.slice(0, 64), {
    x: 48,
    y: 785,
    size: 16,
    font: bold,
    color: rgb(0.12, 0.23, 0.54),
  });
  let y = 750;

  for (const rawLine of lines) {
    const safe = rawLine.replace(/[^\x20-\x7E]/g, ' ').trim();
    if (!safe) continue;
    const chunks = safe.match(/.{1,82}(\s|$)/g) || [safe];
    for (const chunk of chunks) {
      if (y < 56) {
        page = pdfDoc.addPage([595.28, 841.89]);
        y = 785;
      }
      page.drawText(chunk.trim(), { x: 48, y, size: 10.5, font, color: rgb(0.08, 0.12, 0.2) });
      y -= 16;
    }
  }

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  return {
    kind: 'pdf',
    pdfBuffer: Buffer.from(pdfBytes),
    filename: sanitizeOutputName(filename, 'converted'),
  };
}
