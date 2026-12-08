import test from 'node:test';
import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'http';
import healthHandler from '../../api/health';
import contactHandler from '../../api/contact';
import { executeServerConversion } from './convertCore';

function createMockRes() {
  const headers: Record<string, string> = {};
  let body = '';
  const res = {
    statusCode: 200,
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = String(v);
    },
    end(chunk?: unknown) {
      if (chunk !== undefined) body += String(chunk);
    },
  };
  return {
    res: res as unknown as ServerResponse,
    read: () => ({ statusCode: res.statusCode, headers, body }),
  };
}

test('Vercel health endpoint returns ok JSON', () => {
  const mock = createMockRes();
  healthHandler({ method: 'GET' } as IncomingMessage, mock.res);
  const out = mock.read();
  assert.equal(out.statusCode, 200);
  const parsed = JSON.parse(out.body);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.service, 'giantpdf');
});

test('Vercel contact endpoint validates input and returns ticketId', async () => {
  const bad = createMockRes();
  await contactHandler(
    { method: 'POST', body: { name: 'A', email: 'bad', subject: 'Hi', message: 'short' } } as unknown as IncomingMessage,
    bad.res
  );
  assert.equal(bad.read().statusCode, 400);

  const good = createMockRes();
  await contactHandler(
    {
      method: 'POST',
      body: {
        name: 'Alex Mercer',
        email: 'alex@company.com',
        subject: 'Vercel API Check',
        message: 'Testing contact route validation and ticket creation.',
      },
    } as unknown as IncomingMessage,
    good.res
  );
  const out = good.read();
  assert.equal(out.statusCode, 200);
  const parsed = JSON.parse(out.body);
  assert.equal(parsed.ok, true);
  assert.ok(String(parsed.ticketId).startsWith('GP-'));
});

test('Shared server conversion helper builds valid PDF bytes for HTML, Word, Excel, and PowerPoint', async () => {
  const { buildDocxFromPages, buildXlsxFromPages, buildPptxFromPages } = await import('../lib/officeBuilders');
  const pages = [{ pageNumber: 1, lines: ['Col A | Col B', 'Val 1 | Val 2'] }];

  const htmlRes = await executeServerConversion(
    'html-to-pdf',
    undefined,
    '<html><body><h1>GiantPDF Vercel Check</h1><table><tr><th>Item</th><th>Status</th></tr><tr><td>Build</td><td>OK</td></tr></table></body></html>'
  );
  assert.equal(htmlRes.kind, 'pdf');
  assert.ok(htmlRes.pdfBuffer && htmlRes.pdfBuffer.byteLength > 200);
  assert.equal(htmlRes.pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');

  const docxRes = await executeServerConversion('word-to-pdf', {
    buffer: await buildDocxFromPages(pages, 'Test Doc'),
    originalname: 'test.docx',
  });
  assert.equal(docxRes.kind, 'pdf');
  assert.equal(docxRes.pdfBuffer?.subarray(0, 5).toString('ascii'), '%PDF-');

  const xlsxRes = await executeServerConversion('excel-to-pdf', {
    buffer: await buildXlsxFromPages(pages),
    originalname: 'sheet.xlsx',
  });
  assert.equal(xlsxRes.kind, 'pdf');
  assert.equal(xlsxRes.pdfBuffer?.subarray(0, 5).toString('ascii'), '%PDF-');

  const pptxRes = await executeServerConversion('powerpoint-to-pdf', {
    buffer: await buildPptxFromPages(pages, 'Deck'),
    originalname: 'deck.pptx',
  });
  assert.equal(pptxRes.kind, 'pdf');
  assert.equal(pptxRes.pdfBuffer?.subarray(0, 5).toString('ascii'), '%PDF-');
});

