import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import JSZip from 'jszip';
import { mergePdfBytes } from './merge';
import { splitPdfBytes } from './split';
import { rotatePdfBytes } from './rotate';
import { imagesBytesToPdf } from './jpgToPdf';

async function makePdfBytes(pageLabels: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const label of pageLabels) {
    const p = doc.addPage([595, 842]);
    p.drawText(label, { x: 50, y: 780, size: 14, font });
  }
  return doc.save();
}

// Valid 1x1 RGB PNG image bytes
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';

test('mergePdfBytes combines multiple PDFs with reordering and rotation', async () => {
  const docA = await makePdfBytes(['A1', 'A2']);
  const docB = await makePdfBytes(['B1']);

  const merged = await mergePdfBytes(
    [
      { id: 'a', name: 'docA.pdf', bytes: docA },
      { id: 'b', name: 'docB.pdf', bytes: docB },
    ],
    [
      { docId: 'b', pageIndex: 0, rotation: 90 },
      { docId: 'a', pageIndex: 1, rotation: 0 },
      { docId: 'a', pageIndex: 0, rotation: 180 },
    ]
  );

  assert.equal(merged.pageCount, 3);
  const reloaded = await PDFDocument.load(merged.bytes);
  assert.equal(reloaded.getPageCount(), 3);
  assert.equal(reloaded.getPage(0).getRotation().angle, 90);
  assert.equal(reloaded.getPage(1).getRotation().angle, 0);
  assert.equal(reloaded.getPage(2).getRotation().angle, 180);
});

test('splitPdfBytes handles range, fixed-chunk ZIP, and every-page ZIP', async () => {
  const src = await makePdfBytes(['P1', 'P2', 'P3', 'P4']);

  const rangeRes = await splitPdfBytes(src, 'report.pdf', 'range', { rangeText: '2-3' });
  assert.equal(rangeRes.mimeType, 'application/pdf');
  assert.equal(rangeRes.pageCount, 2);
  const loadedRange = await PDFDocument.load(rangeRes.bytes);
  assert.equal(loadedRange.getPageCount(), 2);

  const chunkRes = await splitPdfBytes(src, 'report.pdf', 'fixed-chunk', { chunkSize: 2 });
  assert.equal(chunkRes.mimeType, 'application/zip');
  const chunkZip = await JSZip.loadAsync(chunkRes.bytes);
  assert.equal(Object.keys(chunkZip.files).length, 2);

  const everyRes = await splitPdfBytes(src, 'report.pdf', 'every-page', {});
  assert.equal(everyRes.mimeType, 'application/zip');
  const everyZip = await JSZip.loadAsync(everyRes.bytes);
  assert.equal(Object.keys(everyZip.files).length, 4);
});

test('rotatePdfBytes normalizes positive and negative page rotations', async () => {
  const src = await makePdfBytes(['One', 'Two', 'Three']);
  const rotated = await rotatePdfBytes(src, { 0: 90, 1: -90, 2: 180 });
  assert.equal(rotated.pageCount, 3);

  const reloaded = await PDFDocument.load(rotated.bytes);
  assert.equal(reloaded.getPage(0).getRotation().angle, 90);
  assert.equal(reloaded.getPage(1).getRotation().angle, 270);
  assert.equal(reloaded.getPage(2).getRotation().angle, 180);
});

test('imagesBytesToPdf converts PNG/JPG bytes into PDF pages with selected dimensions', async () => {
  const pngBytes = Uint8Array.from(Buffer.from(TINY_PNG_BASE64, 'base64'));
  const res = await imagesBytesToPdf(
    [
      { name: 'scan-1.png', mimeType: 'image/png', bytes: pngBytes },
      { name: 'scan-2.png', mimeType: 'image/png', bytes: pngBytes },
    ],
    { pageSize: 'a4', orientation: 'landscape', margin: 24 }
  );

  assert.equal(res.pageCount, 2);
  const loaded = await PDFDocument.load(res.bytes);
  assert.equal(loaded.getPageCount(), 2);
  const size = loaded.getPage(0).getSize();
  assert.ok(size.width > size.height); // landscape A4
});

test('encryptPDF applies real cryptographic /Encrypt dictionary and rejects wrong passwords', async () => {
  const { encryptPDF } = await import('@pdfsmaller/pdf-encrypt-lite');
  const src = await makePdfBytes(['Confidential Statement', 'Page Two']);
  const encrypted = await encryptPDF(src, 'GiantSecret99!', {
    ownerPassword: 'GiantOwner99!',
    allowPrinting: true,
    allowCopying: false,
  });

  // PDFDocument.load without ignoreEncryption rejects encrypted PDFs
  await assert.rejects(async () => {
    await PDFDocument.load(encrypted);
  }, /encrypted/i);

  // Confirm raw PDF header and /Encrypt object exist
  const rawAscii = Buffer.from(encrypted).toString('latin1');
  assert.ok(rawAscii.startsWith('%PDF-'));
  assert.ok(rawAscii.includes('/Encrypt'));

  // Confirm pdfjs-dist rejects wrong password and accepts the real password
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  await assert.rejects(async () => {
    await pdfjs.getDocument({ data: encrypted.slice(), password: 'wrong-password' }).promise;
  });
  const opened = await pdfjs.getDocument({ data: encrypted.slice(), password: 'GiantSecret99!' }).promise;
  assert.equal(opened.numPages, 2);
});

test('convertRichDocumentToPdf renders Word, Excel, PowerPoint, and rich HTML into structured PDFs', async () => {
  const { convertRichDocumentToPdf } = await import('../richPdfRenderer');
  const { buildDocxFromPages, buildXlsxFromPages, buildPptxFromPages } = await import('../officeBuilders');

  const samplePages = [
    { pageNumber: 1, lines: ['Revenue | Q1 | $120,000', 'Expenses | Q1 | $45,000'] },
    { pageNumber: 2, lines: ['Closing summary and projections for Q2 2026.'] },
  ];

  // Rich HTML with headings, table, and list
  const htmlPdf = await convertRichDocumentToPdf(
    'html-to-pdf',
    new TextEncoder().encode(
      '<h1>Annual Summary</h1><p><strong>Prepared</strong> for <em>Board</em>.</p><table><tr><th>Metric</th><th>Value</th></tr><tr><td>ARR</td><td>$2.4M</td></tr></table><ul><li>Verified</li></ul>'
    ),
    'summary.html'
  );
  const loadedHtml = await PDFDocument.load(htmlPdf);
  assert.ok(loadedHtml.getPageCount() >= 1);

  // Word (.docx)
  const docxBytes = await buildDocxFromPages(samplePages, 'Board Report');
  const docxPdf = await convertRichDocumentToPdf('word-to-pdf', docxBytes, 'board-report.docx');
  const loadedDocx = await PDFDocument.load(docxPdf);
  assert.ok(loadedDocx.getPageCount() >= 1);

  // Excel (.xlsx)
  const xlsxBytes = await buildXlsxFromPages(samplePages);
  const xlsxPdf = await convertRichDocumentToPdf('excel-to-pdf', xlsxBytes, 'metrics.xlsx');
  const loadedXlsx = await PDFDocument.load(xlsxPdf);
  assert.ok(loadedXlsx.getPageCount() >= 1);

  // PowerPoint (.pptx) renders 16:9 widescreen slide pages
  const pptxBytes = await buildPptxFromPages(samplePages, 'Quarterly Deck');
  const pptxPdf = await convertRichDocumentToPdf('powerpoint-to-pdf', pptxBytes, 'deck.pptx');
  const loadedPptx = await PDFDocument.load(pptxPdf);
  assert.equal(loadedPptx.getPageCount(), 2);
  const slideSize = loadedPptx.getPage(0).getSize();
  assert.equal(slideSize.width, 960);
  assert.equal(slideSize.height, 540);
});

