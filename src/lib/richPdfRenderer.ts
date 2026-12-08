import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';

type TextStyle = 'normal' | 'bold' | 'italic' | 'bolditalic' | 'code';

interface StyledRun {
  text: string;
  style: TextStyle;
  color?: [number, number, number];
}

type RichBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; runs: StyledRun[]; indent?: number; bullet?: string }
  | { kind: 'quote'; text: string }
  | { kind: 'code'; lines: string[] }
  | { kind: 'hr' }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'image'; bytes: Uint8Array; mime: 'png' | 'jpg' };

const A4_PORTRAIT: [number, number] = [595.28, 841.89];
const A4_LANDSCAPE: [number, number] = [841.89, 595.28];
const SLIDE_16_9: [number, number] = [960, 540];

function sanitizePdfText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '--')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function base64ToUint8Array(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function parseInlineRuns(html: string): StyledRun[] {
  const runs: StyledRun[] = [];
  const tokenRegex = /(<\/?(?:strong|b|em|i|code|br)\b[^>]*>)/gi;
  let bold = false;
  let italic = false;
  let code = false;
  let lastIdx = 0;

  for (const match of html.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > lastIdx) {
      const chunk = decodeHtmlEntities(html.slice(lastIdx, idx).replace(/<[^>]+>/g, ''));
      if (chunk) {
        const style: TextStyle = code
          ? 'code'
          : bold && italic
            ? 'bolditalic'
            : bold
              ? 'bold'
              : italic
                ? 'italic'
                : 'normal';
        runs.push({ text: chunk, style });
      }
    }
    const tag = match[0].toLowerCase();
    if (tag.startsWith('<strong') || tag.startsWith('<b')) bold = true;
    else if (tag.startsWith('</strong') || tag.startsWith('</b')) bold = false;
    else if (tag.startsWith('<em') || tag.startsWith('<i')) italic = true;
    else if (tag.startsWith('</em') || tag.startsWith('</i')) italic = false;
    else if (tag.startsWith('<code')) code = true;
    else if (tag.startsWith('</code')) code = false;
    else if (tag.startsWith('<br')) runs.push({ text: '\n', style: 'normal' });
    lastIdx = idx + match[0].length;
  }

  if (lastIdx < html.length) {
    const tail = decodeHtmlEntities(html.slice(lastIdx).replace(/<[^>]+>/g, ''));
    if (tail) {
      const style: TextStyle = code
        ? 'code'
        : bold && italic
          ? 'bolditalic'
          : bold
            ? 'bold'
            : italic
              ? 'italic'
              : 'normal';
      runs.push({ text: tail, style });
    }
  }

  return runs;
}

function parseHtmlToBlocks(rawHtml: string): RichBlock[] {
  const cleaned = rawHtml
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const blocks: RichBlock[] = [];
  const blockRegex =
    /<(h[1-6]|p|ul|ol|table|blockquote|pre|hr|img)\b([^>]*)>([\s\S]*?)<\/\1>|<(hr|img)\b([^>]*)\/?>/gi;

  let lastEnd = 0;
  for (const m of cleaned.matchAll(blockRegex)) {
    const start = m.index ?? 0;
    if (start > lastEnd) {
      const between = stripTags(cleaned.slice(lastEnd, start));
      if (between) {
        blocks.push({ kind: 'paragraph', runs: [{ text: between, style: 'normal' }] });
      }
    }
    lastEnd = start + m[0].length;

    const tagName = (m[1] || m[4] || '').toLowerCase();
    const attrs = m[2] || m[5] || '';
    const inner = m[3] || '';

    if (tagName === 'hr') {
      blocks.push({ kind: 'hr' });
    } else if (tagName === 'img') {
      const srcMatch = attrs.match(/src=["']data:image\/(png|jpeg|jpg);base64,([^"']+)["']/i);
      if (srcMatch) {
        blocks.push({
          kind: 'image',
          mime: srcMatch[1].toLowerCase() === 'png' ? 'png' : 'jpg',
          bytes: base64ToUint8Array(srcMatch[2]),
        });
      }
    } else if (tagName.startsWith('h') && tagName.length === 2) {
      const level = Number(tagName[1]);
      const text = stripTags(inner);
      if (text) blocks.push({ kind: 'heading', level, text });
    } else if (tagName === 'p') {
      // Check for embedded images inside <p>
      for (const imgMatch of inner.matchAll(/src=["']data:image\/(png|jpeg|jpg);base64,([^"']+)["']/gi)) {
        blocks.push({
          kind: 'image',
          mime: imgMatch[1].toLowerCase() === 'png' ? 'png' : 'jpg',
          bytes: base64ToUint8Array(imgMatch[2]),
        });
      }
      const runs = parseInlineRuns(inner);
      if (runs.some((r) => r.text.trim())) {
        blocks.push({ kind: 'paragraph', runs });
      }
    } else if (tagName === 'ul' || tagName === 'ol') {
      const items = Array.from(inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi));
      items.forEach((li, idx) => {
        const runs = parseInlineRuns(li[1]);
        if (runs.some((r) => r.text.trim())) {
          blocks.push({
            kind: 'paragraph',
            runs,
            indent: 18,
            bullet: tagName === 'ol' ? `${idx + 1}.` : '*',
          });
        }
      });
    } else if (tagName === 'blockquote') {
      const text = stripTags(inner);
      if (text) blocks.push({ kind: 'quote', text });
    } else if (tagName === 'pre') {
      const text = decodeHtmlEntities(inner.replace(/<[^>]+>/g, ''));
      const lines = text.split(/\r?\n/).map((l) => l.replace(/\t/g, '  '));
      if (lines.some((l) => l.trim())) blocks.push({ kind: 'code', lines });
    } else if (tagName === 'table') {
      const rowsMatch = Array.from(inner.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi));
      const parsedRows: string[][] = [];
      let hasHeaderRow = false;

      rowsMatch.forEach((tr, rIdx) => {
        const cells = Array.from(tr[1].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi));
        if (rIdx === 0 && cells.some((c) => c[1].toLowerCase() === 'th')) {
          hasHeaderRow = true;
        }
        const rowVals = cells.map((c) => stripTags(c[2]));
        if (rowVals.length > 0) parsedRows.push(rowVals);
      });

      if (parsedRows.length > 0) {
        const headers = hasHeaderRow ? parsedRows[0] : parsedRows[0];
        const bodyRows = parsedRows.slice(1);
        blocks.push({ kind: 'table', headers, rows: bodyRows });
      }
    }
  }

  if (lastEnd < cleaned.length) {
    const tail = stripTags(cleaned.slice(lastEnd));
    if (tail) {
      blocks.push({ kind: 'paragraph', runs: [{ text: tail, style: 'normal' }] });
    }
  }

  if (blocks.length === 0) {
    const plain = stripTags(rawHtml);
    if (plain) {
      plain.split(/\r?\n/).forEach((line) => {
        if (line.trim()) blocks.push({ kind: 'paragraph', runs: [{ text: line.trim(), style: 'normal' }] });
      });
    }
  }

  return blocks;
}

function wrapTextToWidth(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const safe = sanitizePdfText(text).replace(/\s+/g, ' ').trim();
  if (!safe) return [];
  const words = safe.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let slice = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(slice + ch, fontSize) > maxWidth && slice) {
            lines.push(slice);
            slice = ch;
          } else {
            slice += ch;
          }
        }
        current = slice;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function renderBlocksToPdf(
  blocks: RichBlock[],
  title: string,
  pageSize: [number, number] = A4_PORTRAIT
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(sanitizePdfText(title));
  pdfDoc.setProducer('GiantPDF Rich Layout Engine');

  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);
  const boldItalic = await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique);
  const mono = await pdfDoc.embedFont(StandardFonts.Courier);

  const fontForStyle = (style: TextStyle): PDFFont => {
    switch (style) {
      case 'bold':
        return bold;
      case 'italic':
        return italic;
      case 'bolditalic':
        return boldItalic;
      case 'code':
        return mono;
      default:
        return regular;
    }
  };

  const marginX = 48;
  const marginTop = 52;
  const marginBottom = 48;
  const [pageW, pageH] = pageSize;
  const contentW = pageW - marginX * 2;

  let page = pdfDoc.addPage(pageSize);
  let y = pageH - marginTop;

  const ensureSpace = (neededHeight: number): PDFPage => {
    if (y - neededHeight < marginBottom) {
      page = pdfDoc.addPage(pageSize);
      y = pageH - marginTop;
    }
    return page;
  };

  for (const block of blocks) {
    if (block.kind === 'hr') {
      ensureSpace(16);
      page.drawLine({
        start: { x: marginX, y: y - 4 },
        end: { x: pageW - marginX, y: y - 4 },
        thickness: 0.75,
        color: rgb(0.84, 0.84, 0.87),
      });
      y -= 16;
      continue;
    }

    if (block.kind === 'heading') {
      const size = block.level === 1 ? 20 : block.level === 2 ? 15.5 : block.level === 3 ? 13 : 11.5;
      const lineHeight = size * 1.35;
      const lines = wrapTextToWidth(block.text, bold, size, contentW);
      y -= block.level === 1 ? 4 : 8;
      for (const line of lines) {
        ensureSpace(lineHeight);
        page.drawText(line, {
          x: marginX,
          y: y - size,
          size,
          font: bold,
          color: rgb(0.16, 0.16, 0.2),
        });
        y -= lineHeight;
      }
      if (block.level === 1) {
        page.drawLine({
          start: { x: marginX, y: y + 2 },
          end: { x: pageW - marginX, y: y + 2 },
          thickness: 1.2,
          color: rgb(0.9, 0.2, 0.18),
        });
        y -= 10;
      } else {
        y -= 4;
      }
      continue;
    }

    if (block.kind === 'quote') {
      const lines = wrapTextToWidth(block.text, italic, 10.5, contentW - 24);
      const boxH = Math.max(24, lines.length * 15 + 12);
      ensureSpace(boxH + 8);
      page.drawRectangle({
        x: marginX,
        y: y - boxH,
        width: contentW,
        height: boxH,
        color: rgb(0.97, 0.97, 0.98),
      });
      page.drawRectangle({
        x: marginX,
        y: y - boxH,
        width: 3,
        height: boxH,
        color: rgb(0.9, 0.2, 0.18),
      });
      let qy = y - 16;
      for (const line of lines) {
        page.drawText(line, {
          x: marginX + 12,
          y: qy,
          size: 10.5,
          font: italic,
          color: rgb(0.32, 0.32, 0.36),
        });
        qy -= 15;
      }
      y -= boxH + 10;
      continue;
    }

    if (block.kind === 'code') {
      const safeLines = block.lines.slice(0, 40).map((l) => sanitizePdfText(l).slice(0, 95));
      const boxH = safeLines.length * 13 + 16;
      ensureSpace(Math.min(boxH, 240));
      page.drawRectangle({
        x: marginX,
        y: y - boxH,
        width: contentW,
        height: boxH,
        color: rgb(0.95, 0.95, 0.96),
        borderColor: rgb(0.85, 0.85, 0.88),
        borderWidth: 0.75,
      });
      let cy = y - 18;
      for (const line of safeLines) {
        page.drawText(line, {
          x: marginX + 10,
          y: cy,
          size: 9,
          font: mono,
          color: rgb(0.15, 0.15, 0.18),
        });
        cy -= 13;
      }
      y -= boxH + 10;
      continue;
    }

    if (block.kind === 'image') {
      try {
        const img = block.mime === 'png' ? await pdfDoc.embedPng(block.bytes) : await pdfDoc.embedJpg(block.bytes);
        const scale = Math.min(1, contentW / img.width, 280 / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        ensureSpace(drawH + 12);
        page.drawImage(img, {
          x: marginX,
          y: y - drawH,
          width: drawW,
          height: drawH,
        });
        y -= drawH + 12;
      } catch {
        // Ignore unsupported embedded image formats cleanly
      }
      continue;
    }

    if (block.kind === 'table') {
      const colCount = Math.max(
        block.headers.length,
        ...block.rows.map((r) => r.length),
        1
      );
      const colW = contentW / colCount;
      const cellPadX = 6;
      const cellPadY = 6;
      const fontSize = colCount > 6 ? 8 : 9.5;
      const lineH = fontSize * 1.3;

      const drawTableRow = (cells: string[], isHeader: boolean, rowIdx: number) => {
        const wrappedCells = Array.from({ length: colCount }, (_, ci) => {
          const val = cells[ci] ?? '';
          return wrapTextToWidth(val, isHeader ? bold : regular, fontSize, Math.max(24, colW - cellPadX * 2));
        });
        const maxLines = Math.max(1, ...wrappedCells.map((l) => l.length));
        const rowH = maxLines * lineH + cellPadY * 2;
        ensureSpace(rowH + 4);

        const bgColor = isHeader
          ? rgb(0.2, 0.2, 0.23)
          : rowIdx % 2 === 1
            ? rgb(0.97, 0.97, 0.98)
            : rgb(1, 1, 1);

        for (let ci = 0; ci < colCount; ci++) {
          const cx = marginX + ci * colW;
          page.drawRectangle({
            x: cx,
            y: y - rowH,
            width: colW,
            height: rowH,
            color: bgColor,
            borderColor: rgb(0.82, 0.82, 0.86),
            borderWidth: 0.6,
          });
          let textY = y - cellPadY - fontSize;
          for (const line of wrappedCells[ci]) {
            page.drawText(line, {
              x: cx + cellPadX,
              y: textY,
              size: fontSize,
              font: isHeader ? bold : regular,
              color: isHeader ? rgb(1, 1, 1) : rgb(0.2, 0.2, 0.23),
            });
            textY -= lineH;
          }
        }
        y -= rowH;
      };

      drawTableRow(block.headers, true, 0);
      block.rows.forEach((row, idx) => drawTableRow(row, false, idx));
      y -= 12;
      continue;
    }

    if (block.kind === 'paragraph') {
      const fontSize = 10.5;
      const lineHeight = 15.5;
      const indent = block.indent ?? 0;
      const availW = contentW - indent;

      // Flatten runs into styled words while preserving spaces
      const wordTokens: Array<{ word: string; style: TextStyle }> = [];
      for (const run of block.runs) {
        const safe = sanitizePdfText(run.text);
        if (safe === '\n') {
          wordTokens.push({ word: '\n', style: run.style });
          continue;
        }
        const parts = safe.split(/\s+/).filter(Boolean);
        for (const p of parts) {
          wordTokens.push({ word: p, style: run.style });
        }
      }

      if (wordTokens.length === 0) continue;

      let lineTokens: Array<{ word: string; style: TextStyle }> = [];
      let lineW = 0;
      let isFirstLine = true;

      const flushLine = () => {
        if (lineTokens.length === 0) return;
        ensureSpace(lineHeight);
        if (isFirstLine && block.bullet) {
          page.drawText(sanitizePdfText(block.bullet), {
            x: marginX + Math.max(0, indent - 12),
            y: y - fontSize,
            size: fontSize,
            font: bold,
            color: rgb(0.9, 0.2, 0.18),
          });
        }
        let cx = marginX + indent;
        for (let i = 0; i < lineTokens.length; i++) {
          const tok = lineTokens[i];
          const f = fontForStyle(tok.style);
          const txt = i === lineTokens.length - 1 ? tok.word : `${tok.word} `;
          page.drawText(txt, {
            x: cx,
            y: y - fontSize,
            size: fontSize,
            font: f,
            color: tok.style === 'code' ? rgb(0.7, 0.15, 0.15) : rgb(0.2, 0.2, 0.23),
          });
          cx += f.widthOfTextAtSize(txt, fontSize);
        }
        y -= lineHeight;
        isFirstLine = false;
        lineTokens = [];
        lineW = 0;
      };

      for (const tok of wordTokens) {
        if (tok.word === '\n') {
          flushLine();
          continue;
        }
        const f = fontForStyle(tok.style);
        const w = f.widthOfTextAtSize(tok.word + ' ', fontSize);
        if (lineW + w > availW && lineTokens.length > 0) {
          flushLine();
        }
        lineTokens.push(tok);
        lineW += w;
      }
      flushLine();
      y -= 6;
    }
  }

  // Stamp clean page numbers across all pages
  const allPages = pdfDoc.getPages();
  allPages.forEach((p, idx) => {
    const label = `Page ${idx + 1} of ${allPages.length}`;
    const labelW = regular.widthOfTextAtSize(label, 8.5);
    p.drawText(label, {
      x: (pageW - labelW) / 2,
      y: 22,
      size: 8.5,
      font: regular,
      color: rgb(0.45, 0.45, 0.5),
    });
  });

  return pdfDoc.save({ useObjectStreams: true });
}

export async function convertHtmlToRichPdf(html: string, title = 'document.html'): Promise<Uint8Array> {
  const blocks = parseHtmlToBlocks(html);
  return renderBlocksToPdf(blocks, title, A4_PORTRAIT);
}

export async function convertDocxToRichPdf(bytes: Uint8Array, filename: string): Promise<Uint8Array> {
  try {
    const input =
      typeof Buffer !== 'undefined'
        ? { buffer: Buffer.from(bytes) }
        : { arrayBuffer: bytes.slice().buffer };
    const result = await mammoth.convertToHtml(input);
    const html = result.value || '';
    if (html.trim()) {
      return convertHtmlToRichPdf(html, filename);
    }
  } catch {
    // Fallback if plain text or legacy binary .doc
  }

  const decoded = sanitizePdfText(new TextDecoder().decode(bytes))
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const blocks: RichBlock[] = [
    { kind: 'heading', level: 1, text: filename },
    ...(decoded.length > 0
      ? decoded.map((line) => ({ kind: 'paragraph' as const, runs: [{ text: line, style: 'normal' as const }] }))
      : [{ kind: 'paragraph' as const, runs: [{ text: `Document: ${filename}`, style: 'normal' as const }] }]),
  ];
  return renderBlocksToPdf(blocks, filename, A4_PORTRAIT);
}

export async function convertXlsxToRichPdf(bytes: Uint8Array, filename: string): Promise<Uint8Array> {
  const blocks: RichBlock[] = [{ kind: 'heading', level: 1, text: filename }];
  let maxCols = 1;

  try {
    const workbook = XLSX.read(bytes, { type: 'array' });
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
      const nonEmpty = matrix
        .map((row) => row.map((cell) => String(cell ?? '').trim()))
        .filter((row) => row.some(Boolean));

      if (nonEmpty.length === 0) continue;
      const colCount = Math.max(...nonEmpty.map((r) => r.length));
      maxCols = Math.max(maxCols, colCount);

      blocks.push({ kind: 'heading', level: 2, text: `Sheet: ${sheetName}` });
      blocks.push({
        kind: 'table',
        headers: nonEmpty[0],
        rows: nonEmpty.slice(1),
      });
    }
  } catch {
    const text = new TextDecoder().decode(bytes);
    const rows = text
      .split(/\r?\n/)
      .map((l) => l.split(',').map((c) => c.trim()))
      .filter((r) => r.some(Boolean));
    if (rows.length > 0) {
      maxCols = Math.max(...rows.map((r) => r.length));
      blocks.push({ kind: 'table', headers: rows[0], rows: rows.slice(1) });
    }
  }

  return renderBlocksToPdf(blocks, filename, maxCols > 5 ? A4_LANDSCAPE : A4_PORTRAIT);
}

export async function convertPptxToRichPdf(bytes: Uint8Array, filename: string): Promise<Uint8Array> {
  try {
    const zip = await JSZip.loadAsync(bytes);
    const slideNames = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
        const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
        return na - nb;
      });

    if (slideNames.length > 0) {
      const pdfDoc = await PDFDocument.create();
      pdfDoc.setTitle(sanitizePdfText(filename));
      pdfDoc.setProducer('GiantPDF Presentation Layout Engine');
      const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);

      for (let sIdx = 0; sIdx < slideNames.length; sIdx++) {
        const slidePath = slideNames[sIdx];
        const slideXml = await zip.files[slidePath].async('text');
        const page = pdfDoc.addPage(SLIDE_16_9);
        const [sw, sh] = SLIDE_16_9;

        // Top slide accent header bar
        page.drawRectangle({ x: 0, y: sh - 74, width: sw, height: 74, color: rgb(0.18, 0.18, 0.21) });
        page.drawRectangle({ x: 0, y: sh - 78, width: sw, height: 4, color: rgb(0.9, 0.2, 0.18) });

        // Extract shapes & paragraphs
        const paragraphs: string[] = [];
        for (const pMatch of slideXml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi)) {
          const texts = Array.from(pMatch[1].matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/gi)).map((t) =>
            decodeHtmlEntities(t[1])
          );
          const line = texts.join('').trim();
          if (line) paragraphs.push(line);
        }

        const slideTitle = paragraphs[0] || `Slide ${sIdx + 1}`;
        const bodyItems = paragraphs.slice(1);

        page.drawText(sanitizePdfText(slideTitle).slice(0, 72), {
          x: 44,
          y: sh - 46,
          size: 22,
          font: bold,
          color: rgb(1, 1, 1),
        });

        let cy = sh - 116;
        for (const item of bodyItems) {
          const lines = wrapTextToWidth(item, regular, 14, sw - 120);
          for (let li = 0; li < lines.length; li++) {
            if (cy < 54) break;
            if (li === 0) {
              page.drawCircle({ x: 52, y: cy + 5, size: 3, color: rgb(0.9, 0.2, 0.18) });
            }
            page.drawText(lines[li], {
              x: 68,
              y: cy,
              size: 14,
              font: regular,
              color: rgb(0.2, 0.2, 0.24),
            });
            cy -= 22;
          }
          cy -= 6;
        }

        // Slide footer
        page.drawLine({
          start: { x: 44, y: 38 },
          end: { x: sw - 44, y: 38 },
          thickness: 0.75,
          color: rgb(0.85, 0.85, 0.88),
        });
        page.drawText(sanitizePdfText(filename), {
          x: 44,
          y: 20,
          size: 9.5,
          font: regular,
          color: rgb(0.45, 0.45, 0.5),
        });
        const slideNum = `Slide ${sIdx + 1} of ${slideNames.length}`;
        page.drawText(slideNum, {
          x: sw - 44 - regular.widthOfTextAtSize(slideNum, 9.5),
          y: 20,
          size: 9.5,
          font: regular,
          color: rgb(0.45, 0.45, 0.5),
        });
      }

      return pdfDoc.save({ useObjectStreams: true });
    }
  } catch {
    // Fallback below if plain text sample or non-OOXML ppt
  }

  const text = sanitizePdfText(new TextDecoder().decode(bytes))
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return renderBlocksToPdf(
    [
      { kind: 'heading', level: 1, text: filename },
      ...text.map((t) => ({ kind: 'paragraph' as const, runs: [{ text: t, style: 'normal' as const }] })),
    ],
    filename,
    SLIDE_16_9
  );
}

export async function convertRichDocumentToPdf(
  operation: string,
  bytes: Uint8Array,
  filename: string
): Promise<Uint8Array> {
  const lower = filename.toLowerCase();
  if (operation === 'html-to-pdf' || lower.endsWith('.html') || lower.endsWith('.htm')) {
    return convertHtmlToRichPdf(new TextDecoder().decode(bytes), filename);
  }
  if (operation === 'excel-to-pdf' || lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    return convertXlsxToRichPdf(bytes, filename);
  }
  if (operation === 'powerpoint-to-pdf' || lower.endsWith('.pptx') || lower.endsWith('.ppt')) {
    return convertPptxToRichPdf(bytes, filename);
  }
  return convertDocxToRichPdf(bytes, filename);
}
