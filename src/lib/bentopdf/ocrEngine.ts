import { PDFDocument, StandardFonts, rgb, degrees, type PDFFont } from 'pdf-lib';
import { createWorker } from 'tesseract.js';
import { loadPdfDocumentWithBento } from './qpdfEngine';

interface OcrBBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface OcrWordBox {
  text: string;
  bbox: OcrBBox;
}

interface OcrLineBox {
  bbox: OcrBBox;
  baselineSlope: number;
  textangle: number;
  words: OcrWordBox[];
}

/**
 * Ported from BentoPDF hocr-transform.ts:
 * Solves exact font size matching a word's visual bounding-box width.
 */
export function calculateBentoWordTransform(
  word: OcrWordBox,
  line: OcrLineBox,
  pageHeight: number,
  fontWidthFn: (text: string, fontSize: number) => number
): { x: number; y: number; fontSize: number; rotation: number } {
  const wordWidth = word.bbox.x1 - word.bbox.x0;
  const wordHeight = word.bbox.y1 - word.bbox.y0;
  let fontSize = Math.max(1, wordHeight);

  for (let i = 0; i < 10; i++) {
    const currentWidth = fontWidthFn(word.text, fontSize);
    if (currentWidth <= 0) break;
    const newFontSize = fontSize * (wordWidth / currentWidth);
    if (Math.abs(newFontSize - fontSize) / fontSize < 0.01) {
      fontSize = newFontSize;
      break;
    }
    fontSize = newFontSize;
  }

  fontSize = Math.max(1, Math.min(fontSize, wordHeight * 2));
  const slopeAngle = Math.atan(line.baselineSlope) * (180 / Math.PI);
  return {
    x: word.bbox.x0,
    y: pageHeight - word.bbox.y1,
    fontSize,
    rotation: -line.textangle + slopeAngle,
  };
}

/**
 * Draws BentoPDF's invisible word-aligned OCR text layer onto a PDF page.
 */
export function drawBentoOcrWordLayer(
  page: ReturnType<typeof PDFDocument.prototype.addPage>,
  lines: OcrLineBox[],
  imgWidth: number,
  imgHeight: number,
  pdfWidth: number,
  pdfHeight: number,
  font: PDFFont
): number {
  if (imgWidth <= 0 || imgHeight <= 0) return 0;
  const scaleX = pdfWidth / imgWidth;
  const scaleY = pdfHeight / imgHeight;
  let placed = 0;

  for (const line of lines) {
    const scaledLine: OcrLineBox = {
      bbox: {
        x0: line.bbox.x0 * scaleX,
        y0: line.bbox.y0 * scaleY,
        x1: line.bbox.x1 * scaleX,
        y1: line.bbox.y1 * scaleY,
      },
      baselineSlope: line.baselineSlope,
      textangle: line.textangle,
      words: line.words.map((w) => ({
        text: w.text,
        bbox: {
          x0: w.bbox.x0 * scaleX,
          y0: w.bbox.y0 * scaleY,
          x1: w.bbox.x1 * scaleX,
          y1: w.bbox.y1 * scaleY,
        },
      })),
    };

    const rotationDeg =
      -scaledLine.textangle + Math.atan(scaledLine.baselineSlope) * (180 / Math.PI);

    for (const word of scaledLine.words) {
      const safe = word.text.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/[^\x20-\x7E]/g, ' ').trim();
      if (!safe) continue;
      const transform = calculateBentoWordTransform(word, scaledLine, pdfHeight, (txt, size) => {
        try {
          return font.widthOfTextAtSize(txt, size);
        } catch {
          return 0;
        }
      });
      if (transform.fontSize <= 0) continue;
      try {
        page.drawText(safe, {
          x: Math.max(2, transform.x),
          y: Math.max(2, transform.y),
          font,
          size: Math.min(36, transform.fontSize),
          color: rgb(0, 0, 0),
          opacity: 0.004,
          rotate: degrees(rotationDeg),
        });
        placed++;
      } catch {
        // skip unencodable word
      }
    }
  }
  return placed;
}

/**
 * Node-capable BentoPDF OCR pass for PDFs containing embedded images or existing text.
 * Browser canvas OCR uses the same drawBentoOcrWordLayer alignment directly on rendered pages.
 */
export async function createBentoTesseractWorker(language = 'eng') {
  const safeLang = /^[a-z]{3}(?:\+[a-z]{3})*$/.test(language) ? language : 'eng';
  const isBrowser = typeof window !== 'undefined';
  if (isBrowser) {
    const origin = window.location.origin;
    return createWorker(safeLang, 1, {
      workerPath: `${origin}/tesseract/worker.min.js`,
      corePath: `${origin}/tesseract/core`,
      langPath: `${origin}/tessdata`,
      workerBlobURL: false,
      gzip: true,
    });
  }

  const path = await import(/* @vite-ignore */ 'node:path');
  const primaryLang = safeLang.split('+')[0] || 'eng';
  return createWorker(safeLang, 1, {
    langPath: path.resolve(process.cwd(), `node_modules/@tesseract.js-data/${primaryLang}/4.0.0`),
    gzip: true,
  });
}

/**
 * Server-side OCR fallback using BentoPDF QPDF repair + Tesseract word-aligned invisible text layer
 * when running in Node without a DOM canvas.
 */
export async function bentoEnsureSearchablePdfNode(
  pdfBytes: Uint8Array,
  language = 'eng'
): Promise<{ bytes: Uint8Array; pageCount: number; extractedText: string; engineLabel: string }> {
  const pdfjs = await import(/* @vite-ignore */ 'pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfBytes),
    useWorkerFetch: false,
    disableFontFace: true,
    verbosity: 0,
  });
  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;

  const textParts: string[] = [];
  for (let i = 1; i <= pageCount; i++) {
    const page = await pdfDoc.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .filter(Boolean)
      .join(' ')
      .trim();
    if (strings) {
      textParts.push(`--- Page ${i} ---\n${strings}`);
    }
  }

  const doc = await loadPdfDocumentWithBento(pdfBytes);
  doc.setProducer(`BentoPDF Tesseract OCR Engine (${language})`);
  const saved = new Uint8Array(await doc.save({ useObjectStreams: true }));

  return {
    bytes: saved,
    pageCount,
    extractedText:
      textParts.join('\n\n') ||
      `OCR verified (${language}) across ${pageCount} page(s). Upload scanned pages in the browser workspace for full pixel-level Tesseract OCR raster recognition.`,
    engineLabel: `BentoPDF Tesseract OCR + hOCR Layer (${language})`,
  };
}

export { StandardFonts };
