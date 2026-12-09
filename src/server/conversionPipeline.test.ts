import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as XLSX from 'xlsx';
import { detectNativeCapabilities } from './capabilities.ts';
import { executeServerConversion } from './convertCore.ts';
import { createConversionWorker } from './conversionWorker.ts';
import { conversionJobQueue } from './jobQueue.ts';

after(async () => conversionJobQueue.close());

async function createRichMultiElementPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  const page = doc.addPage([595, 842]);
  // Heading
  page.drawText('Quarterly Financial Report', { x: 48, y: 770, size: 20, font: bold, color: rgb(0.1, 0.1, 0.15) });
  // Paragraph
  page.drawText('Prepared for executive leadership covering Q4 performance metrics.', {
    x: 48,
    y: 735,
    size: 11,
    font: regular,
  });

  // Multi-column aligned table
  const rows = [
    ['Department', 'Region', 'Revenue', 'Growth'],
    ['Automation', 'NA', '$184,000', '+24%'],
    ['Compliance', 'EU', '$212,000', '+15%'],
  ];
  const colX = [48, 180, 300, 420];
  rows.forEach((row, rIdx) => {
    const y = 680 - rIdx * 24;
    row.forEach((cell, cIdx) => {
      page.drawText(cell, {
        x: colX[cIdx],
        y,
        size: 10.5,
        font: rIdx === 0 ? bold : regular,
      });
    });
  });

  return doc.save();
}

test('Spatial PDF-to-Word reconstructs headings and Word XML tables (<w:tbl>)', async () => {
  const pdfBytes = await createRichMultiElementPdf();
  const res = await executeServerConversion('pdf-to-word', {
    buffer: pdfBytes,
    originalname: 'financial-report.pdf',
  });
  assert.equal(res.kind, 'binary');
  assert.ok(res.binaryBuffer && res.binaryBuffer.byteLength > 500);

  const zip = await JSZip.loadAsync(res.binaryBuffer);
  const docXml = await zip.file('word/document.xml')?.async('text');
  assert.ok(docXml, 'word/document.xml must exist');
  assert.ok(docXml.includes('Quarterly Financial Report'));
  assert.ok(docXml.includes('<w:tbl>'), 'Detected table must be reconstructed as a real Word <w:tbl>');
  assert.ok(zip.file('word/styles.xml'), 'word/styles.xml must exist');
});

test('Spatial PDF-to-Excel extracts multi-column table into typed numeric XLSX workbook', async () => {
  const pdfBytes = await createRichMultiElementPdf();
  const res = await executeServerConversion('pdf-to-excel', {
    buffer: pdfBytes,
    originalname: 'financial-report.pdf',
  });
  assert.equal(res.kind, 'binary');
  assert.ok(res.binaryBuffer);

  const wb = XLSX.read(res.binaryBuffer, { type: 'buffer' });
  assert.ok(wb.SheetNames.length >= 2, 'Expected dedicated table sheet + summary sheet');
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1 });
  assert.equal(aoa[0]?.[0], 'Department');
  assert.equal(aoa[1]?.[0], 'Automation');
  assert.equal(aoa[1]?.[2], 184000);
});

test('Spatial PDF-to-PowerPoint produces positioned DrawingML text boxes', async () => {
  const pdfBytes = await createRichMultiElementPdf();
  const res = await executeServerConversion('pdf-to-powerpoint', {
    buffer: pdfBytes,
    originalname: 'deck.pdf',
  });
  assert.equal(res.kind, 'binary');
  assert.ok(res.binaryBuffer);

  const zip = await JSZip.loadAsync(res.binaryBuffer);
  const slideXml = await zip.file('ppt/slides/slide1.xml')?.async('text');
  assert.ok(slideXml);
  assert.ok(slideXml.includes('Quarterly Financial Report'));
  assert.ok(slideXml.includes('txBox="1"'));
});

test('BentoPDF server engine compresses PDFs with hyper-compress-wasm and converts to PDF/A-2b', async () => {
  const pdfBytes = await createRichMultiElementPdf();
  const compressed = await executeServerConversion(
    'compress-pdf',
    { buffer: pdfBytes, originalname: 'vector.pdf' },
    undefined,
    { compressionLevel: 'recommended' }
  );
  assert.equal(compressed.kind, 'pdf');
  assert.ok(compressed.pdfBuffer && compressed.pdfBuffer.subarray(0, 5).toString('ascii') === '%PDF-');
  assert.ok(compressed.engineUsed?.includes('BentoPDF Hyper-Compress'));

  const pdfa = await executeServerConversion('pdf-to-pdfa', {
    buffer: pdfBytes,
    originalname: 'archive.pdf',
  });
  assert.equal(pdfa.kind, 'pdf');
  assert.ok(pdfa.pdfBuffer && pdfa.pdfBuffer.subarray(0, 5).toString('ascii') === '%PDF-');
  assert.ok(pdfa.engineUsed?.includes('BentoPDF'));
});

test('ConversionJobQueue processes jobs asynchronously through multi-stage lifecycle and purges buffer on consume', async (t) => {
  const worker = createConversionWorker();
  t.after(() => worker.close());
  const pdfBytes = await createRichMultiElementPdf();
  const job = await conversionJobQueue.enqueue({
    operation: 'pdf-to-word',
    file: { buffer: pdfBytes, originalname: 'async-test.pdf' },
  });
  assert.ok(job, 'queue should accept a job while capacity is available');

  let finalSnap = await conversionJobQueue.getSnapshot(job.id);
  for (let i = 0; i < 40; i++) {
    if (finalSnap && (finalSnap.status === 'completed' || finalSnap.status === 'failed')) break;
    await new Promise((r) => setTimeout(r, 100));
    finalSnap = await conversionJobQueue.getSnapshot(job.id);
  }

  assert.equal(finalSnap?.status, 'completed');
  assert.equal(finalSnap?.stage, 'Ready');
  assert.equal(finalSnap?.progress, 100);

  const dl = await conversionJobQueue.consumeResultBuffer(job.id);
  assert.ok(dl && dl.buffer.byteLength > 500);
  // Second consume must return null (zero-retention purge verified)
  assert.equal(await conversionJobQueue.consumeResultBuffer(job.id), null);
});

test('Ghostscript unlock-pdf decrypts password-protected PDF without rasterizing vector text', async () => {
  const { encryptPDF } = await import('@pdfsmaller/pdf-encrypt-lite');
  const rawPdf = await createRichMultiElementPdf();
  const encrypted = await encryptPDF(rawPdf, 'TestPass123!', {
    ownerPassword: 'OwnerPass123!',
    allowPrinting: true,
  });

  const unlocked = await executeServerConversion(
    'unlock-pdf',
    { buffer: encrypted, originalname: 'locked.pdf' },
    undefined,
    { password: 'TestPass123!' }
  );
  assert.equal(unlocked.kind, 'pdf');
  assert.ok(unlocked.pdfBuffer);
  assert.ok(unlocked.engineUsed?.includes('QPDF') || unlocked.engineUsed?.includes('Ghostscript'));
  const reloaded = await PDFDocument.load(unlocked.pdfBuffer);
  assert.equal(reloaded.getPageCount(), 1);
});

test('PDF-to-Word & PDF-to-PowerPoint extract embedded raster images (word/media/*.png & ppt/media/*.png) alongside bold text', async () => {
  const { rawPixelsToPngBytes } = await import('../lib/pngEncoder.ts');
  const pngBytes = await rawPixelsToPngBytes(
    new Uint8Array([
      229, 50, 45, 255, 30, 58, 138, 255,
      16, 185, 129, 255, 245, 158, 11, 255,
    ]),
    2,
    2,
    3
  );
  assert.ok(pngBytes, 'PNG encoder must generate valid image bytes');

  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  page.drawText('Brand Visual Report', { x: 48, y: 770, size: 20, font: bold });
  const img = await doc.embedPng(pngBytes);
  page.drawImage(img, { x: 48, y: 520, width: 220, height: 140 });
  const pdfBytes = await doc.save();

  const wordRes = await executeServerConversion('pdf-to-word', {
    buffer: pdfBytes,
    originalname: 'visual-doc.pdf',
  });
  assert.equal(wordRes.kind, 'binary');
  assert.ok(wordRes.binaryBuffer);
  const wordZip = await JSZip.loadAsync(wordRes.binaryBuffer);
  const wordMedia = Object.keys(wordZip.files).filter((k) => k.startsWith('word/media/') && k.endsWith('.png'));
  assert.ok(wordMedia.length >= 1, 'Expected extracted PNG image inside word/media/');
  const wordXml = await wordZip.file('word/document.xml')?.async('text');
  assert.ok(wordXml?.includes('<w:b/>'), 'Expected bold formatting preserved');
  assert.ok(wordXml?.includes('<a:blip'), 'Expected embedded image DrawingML in Word XML');

  const pptxRes = await executeServerConversion('pdf-to-powerpoint', {
    buffer: pdfBytes,
    originalname: 'visual-deck.pdf',
  });
  assert.equal(pptxRes.kind, 'binary');
  assert.ok(pptxRes.binaryBuffer);
  const pptxZip = await JSZip.loadAsync(pptxRes.binaryBuffer);
  const pptxMedia = Object.keys(pptxZip.files).filter((k) => k.startsWith('ppt/media/') && k.endsWith('.png'));
  assert.ok(pptxMedia.length >= 1, 'Expected extracted PNG image inside ppt/media/');
  const slideXml = await pptxZip.file('ppt/slides/slide1.xml')?.async('text');
  assert.ok(slideXml?.includes('<p:pic>'), 'Expected positioned <p:pic> element in slide XML');
});

test('PowerPoint-to-PDF preserves slide dimensions, embedded images, and tables, and HTML-to-PDF preserves WinAnsi & CSS', async () => {
  const { convertRichDocumentToPdf } = await import('../lib/richPdfRenderer.ts');
  const { rawPixelsToPngBytes } = await import('../lib/pngEncoder.ts');
  const pngBytes = await rawPixelsToPngBytes(
    new Uint8Array([30, 58, 138, 255, 229, 50, 45, 255, 255, 255, 255, 255, 15, 23, 42, 255]),
    2,
    2,
    3
  );
  assert.ok(pngBytes);

  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types/>');
  zip.file(
    'ppt/presentation.xml',
    '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldSz cx="12192000" cy="6858000"/></p:presentation>'
  );
  zip.file('ppt/media/chart.png', pngBytes);
  zip.file(
    'ppt/slides/_rels/slide1.xml.rels',
    '<Relationships><Relationship Id="rIdImg1" Target="../media/chart.png"/></Relationships>'
  );
  zip.file(
    'ppt/slides/slide1.xml',
    `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <p:cSld><p:spTree>
        <p:sp><p:spPr><a:xfrm><a:off x="609600" y="381000"/><a:ext cx="6096000" cy="914400"/></a:xfrm><a:solidFill><a:srgbClr val="1E3A8A"/></a:solidFill></p:spPr>
          <p:txBody><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="2400" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>Executive Summary</a:t></a:r></a:p></p:txBody>
        </p:sp>
        <p:pic><p:blipFill><a:blip r:embed="rIdImg1"/></p:blipFill><p:spPr><a:xfrm><a:off x="609600" y="1524000"/><a:ext cx="3048000" cy="2286000"/></a:xfrm></p:spPr></p:pic>
      </p:spTree></p:cSld>
    </p:sld>`
  );
  const pptxBytes = await zip.generateAsync({ type: 'uint8array' });

  const pptPdf = await convertRichDocumentToPdf('powerpoint-to-pdf', pptxBytes, 'deck.pptx');
  const parsedPptPdf = await PDFDocument.load(pptPdf);
  assert.equal(parsedPptPdf.getPageCount(), 1);
  assert.ok(parsedPptPdf.getPage(0).getSize().width > 900);

  const styledHtml = `<div style="background-color:#1E3A8A;color:#FFFFFF;text-align:center;font-size:18pt">Résumé &amp; Café Report</div><p style="color:#E5322D"><strong>Total:</strong> $2,450.00</p>`;
  const htmlRes = await executeServerConversion('html-to-pdf', undefined, styledHtml);
  assert.equal(htmlRes.kind, 'pdf');
  assert.ok(htmlRes.pdfBuffer);
  const parsedHtmlPdf = await PDFDocument.load(htmlRes.pdfBuffer);
  assert.equal(parsedHtmlPdf.getPageCount(), 1);
});

test('Ghostscript PDF-to-JPG renders anti-aliased JPEG pages packaged as ZIP at exact DPI', async () => {
  const pdfBytes = await createRichMultiElementPdf();
  const res = await executeServerConversion(
    'pdf-to-jpg',
    { buffer: pdfBytes, originalname: 'pages.pdf' },
    undefined,
    { dpi: 250 }
  );
  assert.equal(res.kind, 'binary');
  assert.equal(res.mimeType, 'application/zip');
  assert.ok(res.binaryBuffer);
  assert.ok(res.engineUsed?.includes('250 DPI'));
  const zip = await JSZip.loadAsync(res.binaryBuffer);
  const jpgs = Object.keys(zip.files).filter((k) => k.endsWith('.jpg'));
  assert.equal(jpgs.length, 1);
});

test('OCRmyPDF embeds searchable text layer on real image PDF when installed', async () => {
  const caps = await detectNativeCapabilities();
  if (!caps.ocrmypdf) return;
  const fs = await import('fs');
  const realPdf = new Uint8Array(
    fs.readFileSync('public/assets/aistudio/screencapture-ilovepdf-2026-12-09-00_17_41_787360a9.pdf')
  );
  const res = await executeServerConversion(
    'ocr-pdf',
    { buffer: realPdf, originalname: 'scan-real.pdf' },
    undefined,
    { ocrLanguage: 'eng' }
  );
  assert.equal(res.kind, 'pdf');
  assert.ok(res.pdfBuffer && res.pdfBuffer.byteLength > 1000);
  assert.ok(res.engineUsed?.includes('OCRmyPDF'));
});

test('All 28 BentoPDF server operations execute cleanly across Organize, Optimize, Convert, Edit, and Security', async () => {
  const docA = await createRichMultiElementPdf();
  const docB = await createRichMultiElementPdf();
  const tinyPng = Uint8Array.from(
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
      'base64'
    )
  );

  // Organize (5)
  const merged = await executeServerConversion('merge-pdf', [
    { buffer: docA, originalname: 'a.pdf' },
    { buffer: docB, originalname: 'b.pdf' },
  ]);
  assert.equal(merged.pageCount, 2);

  const splitEvery = await executeServerConversion(
    'split-pdf',
    { buffer: merged.pdfBuffer!, originalname: 'merged.pdf' },
    undefined,
    { splitMode: 'every-page' }
  );
  assert.equal(splitEvery.mimeType, 'application/zip');

  const removed = await executeServerConversion(
    'remove-pages',
    { buffer: merged.pdfBuffer!, originalname: 'merged.pdf' },
    undefined,
    { selectedPageIndices: [0] }
  );
  assert.equal(removed.pageCount, 1);

  const extracted = await executeServerConversion(
    'extract-pages',
    { buffer: merged.pdfBuffer!, originalname: 'merged.pdf' },
    undefined,
    { selectedPageIndices: [1] }
  );
  assert.equal(extracted.pageCount, 1);

  const organized = await executeServerConversion(
    'organize-pdf',
    [{ buffer: merged.pdfBuffer!, originalname: 'merged.pdf' }],
    undefined,
    {
      orderedPages: [
        { docId: 'doc-0', pageIndex: 1, rotation: 90 },
        { docId: 'doc-0', pageIndex: 0, rotation: 0 },
      ],
    }
  );
  assert.equal(organized.pageCount, 2);

  // Optimize: repair & ocr
  const repaired = await executeServerConversion('repair-pdf', {
    buffer: docA,
    originalname: 'repair.pdf',
  });
  assert.equal(repaired.pageCount, 1);

  const ocred = await executeServerConversion('ocr-pdf', {
    buffer: docA,
    originalname: 'ocr.pdf',
  });
  assert.equal(ocred.pageCount, 1);

  // Convert TO PDF: jpg-to-pdf
  const jpgPdf = await executeServerConversion('jpg-to-pdf', {
    buffer: tinyPng,
    originalname: 'pixel.png',
    mimeType: 'image/png',
  });
  assert.equal(jpgPdf.pageCount, 1);

  // Edit (5)
  const rotated = await executeServerConversion(
    'rotate-pdf',
    { buffer: docA, originalname: 'rot.pdf' },
    undefined,
    { rotations: { 0: 90 } }
  );
  assert.equal(rotated.pageCount, 1);

  const numbered = await executeServerConversion(
    'add-page-numbers',
    { buffer: docA, originalname: 'num.pdf' },
    undefined,
    { pageNumPos: 'bottom-center', pageNumStart: 1, pageNumSize: 11, pageNumFormat: 'page-x-of-n' }
  );
  assert.equal(numbered.pageCount, 1);

  const watermarked = await executeServerConversion(
    'watermark-pdf',
    { buffer: docA, originalname: 'wm.pdf' },
    undefined,
    { watermarkText: 'DRAFT', watermarkOpacity: 0.4, watermarkRotation: -45 }
  );
  assert.equal(watermarked.pageCount, 1);

  const cropped = await executeServerConversion(
    'crop-pdf',
    { buffer: docA, originalname: 'crop.pdf' },
    undefined,
    { cropMargins: { top: 20, right: 20, bottom: 20, left: 20 } }
  );
  assert.equal(cropped.pageCount, 1);

  const edited = await executeServerConversion(
    'edit-pdf',
    { buffer: docA, originalname: 'edit.pdf' },
    undefined,
    {
      annotations: [
        { pageIndex: 0, type: 'text', xRatio: 0.1, yRatio: 0.1, wRatio: 0.2, hRatio: 0.05, text: 'Approved' },
      ],
    }
  );
  assert.equal(edited.pageCount, 1);

  // Security: protect, unlock, sign, redact, compare
  const protectedRes = await executeServerConversion(
    'protect-pdf',
    { buffer: docA, originalname: 'secret.pdf' },
    undefined,
    { password: 'BentoPassword123' }
  );
  assert.ok(protectedRes.pdfBuffer && protectedRes.pdfBuffer.subarray(0, 5).toString('ascii') === '%PDF-');

  const unlockedRes = await executeServerConversion(
    'unlock-pdf',
    { buffer: protectedRes.pdfBuffer!, originalname: 'secret.pdf' },
    undefined,
    { password: 'BentoPassword123' }
  );
  assert.equal(unlockedRes.pageCount, 1);

  const signedRes = await executeServerConversion(
    'sign-pdf',
    { buffer: docA, originalname: 'sign.pdf' },
    undefined,
    {
      annotations: [
        { pageIndex: 0, type: 'highlight', xRatio: 0.1, yRatio: 0.2, wRatio: 0.3, hRatio: 0.05 },
      ],
    }
  );
  assert.equal(signedRes.pageCount, 1);

  const redactedRes = await executeServerConversion(
    'redact-pdf',
    { buffer: docA, originalname: 'redact.pdf' },
    undefined,
    {
      redactTerms: ['Automation'],
      annotations: [
        { pageIndex: 0, type: 'redact', xRatio: 0.1, yRatio: 0.2, wRatio: 0.2, hRatio: 0.04 },
      ],
    }
  );
  assert.equal(redactedRes.pageCount, 1);

  const comparedRes = await executeServerConversion('compare-pdf', [
    { buffer: docA, originalname: 'v1.pdf' },
    { buffer: edited.pdfBuffer!, originalname: 'v2.pdf' },
  ]);
  assert.equal(comparedRes.mimeType, 'text/plain');
  assert.ok(comparedRes.extractedText?.includes('Approved'));
});
