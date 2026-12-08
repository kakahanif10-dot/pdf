import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePageRange,
  formatBytes,
  calculateReductionPercent,
  sanitizeOutputName,
  computeImageFit,
  diffTextLines,
  validateContactInput,
} from './pdfUtils';
import { buildDocxFromPages, buildXlsxFromPages, buildPptxFromPages } from './officeBuilders';

test('parsePageRange handles single pages, ranges, and duplicates', () => {
  const res = parsePageRange('3, 1-2, 2, 5-6', 8);
  assert.equal(res.error, undefined);
  assert.deepEqual(res.indices, [0, 1, 2, 4, 5]);
});

test('parsePageRange rejects out-of-bounds and reversed ranges', () => {
  const oob = parsePageRange('1, 9', 5);
  assert.ok(oob.error?.includes('out of bounds'));

  const rev = parsePageRange('4-2', 5);
  assert.ok(rev.error?.includes('reversed'));

  const bad = parsePageRange('abc', 5);
  assert.ok(bad.error?.includes('Invalid'));
});

test('formatBytes and calculateReductionPercent return accurate tabular metrics', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(1048576), '1.00 MB');
  assert.equal(calculateReductionPercent(1000, 420), 58);
  assert.equal(calculateReductionPercent(1000, 1200), 0);
});

test('sanitizeOutputName normalizes filenames safely', () => {
  assert.equal(sanitizeOutputName('My Contract (v2).pdf', 'merged'), 'My-Contract-v2-merged.pdf');
  assert.equal(sanitizeOutputName('report.pdf', 'converted', '.docx'), 'report-converted.docx');
});

test('computeImageFit preserves aspect ratio inside margins', () => {
  const fit = computeImageFit(1000, 500, 595, 842, 40);
  assert.ok(fit.width <= 515);
  assert.ok(Math.abs(fit.width / fit.height - 2) < 0.01);
});

test('diffTextLines detects equal, removed, and added lines', () => {
  const entries = diffTextLines('Line A\nLine B', 'Line A\nLine C');
  assert.deepEqual(entries, [
    { type: 'equal', text: 'Line A' },
    { type: 'removed', text: 'Line B' },
    { type: 'added', text: 'Line C' },
  ]);
});

test('validateContactInput enforces email and minimum lengths', () => {
  const invalid = validateContactInput({ name: 'A', email: 'bad', subject: 'Hi', message: 'short' });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.email);
  assert.ok(invalid.errors.subject);
  assert.ok(invalid.errors.message);

  const valid = validateContactInput({
    name: 'Elena Vance',
    email: 'elena@company.com',
    subject: 'Enterprise Licensing',
    message: 'We need batch OCR for 50 seats.',
  });
  assert.equal(valid.valid, true);
});

test('OOXML builders produce valid non-empty ZIP archives', async () => {
  const pages = [{ pageNumber: 1, lines: ['Quarterly Revenue  $124,000  +18%'] }];
  const docx = await buildDocxFromPages(pages, 'Sample');
  const xlsx = await buildXlsxFromPages(pages);
  const pptx = await buildPptxFromPages(pages, 'Sample');
  assert.equal(docx[0], 0x50); // 'P'
  assert.equal(docx[1], 0x4b); // 'K'
  assert.equal(xlsx[0], 0x50);
  assert.equal(pptx[0], 0x50);
});

test('validateAcceptedFiles filters extensions, MIME types, and empty files', async () => {
  const { validateAcceptedFiles } = await import('./pdfUtils');
  const goodPdf = new File(['%PDF-1.4'], 'contract.pdf', { type: 'application/pdf' });
  const badTxt = new File(['hello'], 'notes.txt', { type: 'text/plain' });
  const emptyPdf = new File([], 'empty.pdf', { type: 'application/pdf' });

  const res = validateAcceptedFiles([goodPdf, badTxt, emptyPdf], '.pdf,application/pdf');
  assert.equal(res.valid.length, 1);
  assert.equal(res.valid[0].name, 'contract.pdf');
  assert.equal(res.rejectedNames.length, 2);
});

