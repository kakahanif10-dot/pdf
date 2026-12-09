import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, StandardFonts, rgb } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { compressPdf } from './compress';
import type { UploadedDocFile } from './types';

async function input(bytes: Uint8Array): Promise<UploadedDocFile> {
  return {
    id: 'test',
    file: new File([bytes.slice().buffer], 'document.pdf', { type: 'application/pdf' }),
    bytes,
    pageCount: 1,
    thumbnails: [],
  };
}

async function documentBytes(objectStreams: boolean) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([300, 400]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText('Selectable text stays selectable', { x: 30, y: 350, size: 14, font });
  page.drawRectangle({ x: 30, y: 250, width: 100, height: 50, color: rgb(0, 0, 0) });
  return pdf.save({ useObjectStreams: objectStreams });
}

async function content(bytes: Uint8Array) {
  const task = getDocument({ data: bytes.slice(), useSystemFonts: true });
  const pdf = await task.promise;
  const page = await pdf.getPage(1);
  const text = await page.getTextContent();
  const operators = await page.getOperatorList();
  const value = {
    text: text.items.map((item) => 'str' in item ? item.str : '').join(''),
    operators: operators.fnArray,
    size: page.view,
  };
  await task.destroy();
  return value;
}

test('compression preserves selectable text, vector operators and page dimensions', async () => {
  const source = await documentBytes(false);
  const result = await compressPdf(await input(source));
  const output = new Uint8Array(await result.blob.arrayBuffer());
  assert.ok(output.byteLength <= source.byteLength);
  assert.deepEqual(await content(output), await content(source));
});

test('compression keeps an already optimized file when rewriting is no smaller', async () => {
  const source = await documentBytes(true);
  const result = await compressPdf(await input(source));
  assert.deepEqual(new Uint8Array(await result.blob.arrayBuffer()), source);
  assert.match(result.summary, /original file was retained/);
});

test('compression retains XFA forms unchanged', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  pdf.catalog.set(PDFName.of('AcroForm'), pdf.context.obj({ Fields: [], XFA: [] }));
  const source = await pdf.save({ useObjectStreams: false });
  const result = await compressPdf(await input(source));
  assert.deepEqual(new Uint8Array(await result.blob.arrayBuffer()), source);
  assert.match(result.summary, /XFA form/);
});

test('compression retains a PDF with a signature byte range unchanged', async () => {
  const original = await documentBytes(false);
  const marker = new TextEncoder().encode('\n% /ByteRange [0 1 2 3]\n');
  const source = new Uint8Array(original.length + marker.length);
  source.set(original);
  source.set(marker, original.length);
  const result = await compressPdf(await input(source));
  assert.deepEqual(new Uint8Array(await result.blob.arrayBuffer()), source);
  assert.match(result.summary, /digital signature/);
});
