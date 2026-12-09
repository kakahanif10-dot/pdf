import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';

type TextStyle = 'normal' | 'bold' | 'italic' | 'bolditalic' | 'code';
type AlignMode = 'left' | 'center' | 'right';
type RgbTuple = [number, number, number];

interface StyledRun {
  text: string;
  style: TextStyle;
  color?: RgbTuple;
  fontSize?: number;
}

type RichBlock =
  | { kind: 'heading'; level: number; text: string; align?: AlignMode; color?: RgbTuple; bgColor?: RgbTuple; fontSize?: number }
  | { kind: 'paragraph'; runs: StyledRun[]; indent?: number; bullet?: string; align?: AlignMode; bgColor?: RgbTuple }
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
    .replace(/\u2026/g, '...')
    .replace(/\u20AC/g, 'EUR ')
    .replace(/\u2122/g, '(TM)')
    .replace(/\u00A0/g, ' ')
    // Preserve full WinAnsi Latin-1 range (\x20-\x7E and \xA1-\xFF)
    .replace(/[^\x20-\x7E\xA1-\xFF]/g, ' ');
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

function parseCssColor(raw?: string): RgbTuple | undefined {
  if (!raw) return undefined;
  const val = raw.trim().toLowerCase();
  if (val.startsWith('#')) {
    let hex = val.slice(1);
    if (hex.length === 3) {
      hex = hex.split('').map((c) => c + c).join('');
    }
    if (hex.length === 6 && /^[0-9a-f]{6}$/.test(hex)) {
      return [
        parseInt(hex.slice(0, 2), 16) / 255,
        parseInt(hex.slice(2, 4), 16) / 255,
        parseInt(hex.slice(4, 6), 16) / 255,
      ];
    }
  }
  const rgbMatch = val.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    return [
      Math.min(255, Number(rgbMatch[1])) / 255,
      Math.min(255, Number(rgbMatch[2])) / 255,
      Math.min(255, Number(rgbMatch[3])) / 255,
    ];
  }
  const named: Record<string, RgbTuple> = {
    black: [0, 0, 0],
    white: [1, 1, 1],
    red: [0.85, 0.16, 0.16],
    blue: [0.12, 0.25, 0.65],
    green: [0.09, 0.5, 0.24],
    gray: [0.42, 0.45, 0.5],
    grey: [0.42, 0.45, 0.5],
  };
  return named[val];
}

function parseInlineStyleAttr(attrs: string): {
  color?: RgbTuple;
  bgColor?: RgbTuple;
  align?: AlignMode;
  fontSize?: number;
  isBold?: boolean;
  isItalic?: boolean;
} {
  const styleMatch = attrs.match(/\bstyle\s*=\s*["']([^"']*)["']/i);
  if (!styleMatch) return {};
  const css = styleMatch[1];
  const colorMatch = css.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i);
  const bgMatch = css.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i);
  const alignMatch = css.match(/(?:^|;)\s*text-align\s*:\s*(left|center|right)/i);
  const sizeMatch = css.match(/(?:^|;)\s*font-size\s*:\s*(\d+(?:\.\d+)?)\s*(px|pt)/i);
  const weightMatch = css.match(/(?:^|;)\s*font-weight\s*:\s*(bold|[6-9]00)/i);
  const italicMatch = css.match(/(?:^|;)\s*font-style\s*:\s*italic/i);

  let fontSize: number | undefined;
  if (sizeMatch) {
    const rawSize = Number(sizeMatch[1]);
    fontSize = sizeMatch[2].toLowerCase() === 'px' ? rawSize * 0.75 : rawSize;
    fontSize = Math.max(7, Math.min(36, fontSize));
  }

  return {
    color: parseCssColor(colorMatch?.[1]),
    bgColor: parseCssColor(bgMatch?.[1]),
    align: alignMatch ? (alignMatch[1].toLowerCase() as AlignMode) : undefined,
    fontSize,
    isBold: Boolean(weightMatch),
    isItalic: Boolean(italicMatch),
  };
}

function parseInlineRuns(
  html: string,
  baseStyle?: { color?: RgbTuple; fontSize?: number; isBold?: boolean; isItalic?: boolean }
): StyledRun[] {
  const runs: StyledRun[] = [];
  const tokenRegex = /(<\/?(?:strong|b|em|i|code|span|br)\b[^>]*>)/gi;
  let bold = Boolean(baseStyle?.isBold);
  let italic = Boolean(baseStyle?.isItalic);
  let code = false;
  const colorStack: Array<RgbTuple | undefined> = [baseStyle?.color];
  const sizeStack: Array<number | undefined> = [baseStyle?.fontSize];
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
        runs.push({
          text: chunk,
          style,
          color: colorStack[colorStack.length - 1],
          fontSize: sizeStack[sizeStack.length - 1],
        });
      }
    }
    const rawTag = match[0];
    const tag = rawTag.toLowerCase();
    if (tag.startsWith('<strong') || tag.startsWith('<b')) bold = true;
    else if (tag.startsWith('</strong') || tag.startsWith('</b')) bold = Boolean(baseStyle?.isBold);
    else if (tag.startsWith('<em') || tag.startsWith('<i')) italic = true;
    else if (tag.startsWith('</em') || tag.startsWith('</i')) italic = Boolean(baseStyle?.isItalic);
    else if (tag.startsWith('<code')) code = true;
    else if (tag.startsWith('</code')) code = false;
    else if (tag.startsWith('<span')) {
      const st = parseInlineStyleAttr(rawTag);
      colorStack.push(st.color ?? colorStack[colorStack.length - 1]);
      sizeStack.push(st.fontSize ?? sizeStack[sizeStack.length - 1]);
      if (st.isBold) bold = true;
      if (st.isItalic) italic = true;
    } else if (tag.startsWith('</span')) {
      if (colorStack.length > 1) colorStack.pop();
      if (sizeStack.length > 1) sizeStack.pop();
    } else if (tag.startsWith('<br')) {
      runs.push({ text: '\n', style: 'normal' });
    }
    lastIdx = idx + rawTag.length;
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
      runs.push({
        text: tail,
        style,
        color: colorStack[colorStack.length - 1],
        fontSize: sizeStack[sizeStack.length - 1],
      });
    }
  }

  return runs;
}

function parseHtmlToBlocks(rawHtml: string): RichBlock[] {
  let cleaned = rawHtml
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  // Promote styled leaf <div>/<section>/<header> blocks without inner block tags into <p> so inline styles survive
  cleaned = cleaned.replace(
    /<(div|section|header|footer|article)\b([^>]*)>((?:(?!<(?:h[1-6]|p|ul|ol|table|blockquote|pre|hr|div|section)\b)[\s\S])*)<\/\1>/gi,
    '<p$2>$3</p>'
  );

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
    const st = parseInlineStyleAttr(attrs);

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
      if (text) {
        blocks.push({
          kind: 'heading',
          level,
          text,
          align: st.align,
          color: st.color,
          bgColor: st.bgColor,
          fontSize: st.fontSize,
        });
      }
    } else if (tagName === 'p') {
      for (const imgMatch of inner.matchAll(/src=["']data:image\/(png|jpeg|jpg);base64,([^"']+)["']/gi)) {
        blocks.push({
          kind: 'image',
          mime: imgMatch[1].toLowerCase() === 'png' ? 'png' : 'jpg',
          bytes: base64ToUint8Array(imgMatch[2]),
        });
      }
      const runs = parseInlineRuns(inner, st);
      if (runs.some((r) => r.text.trim())) {
        blocks.push({ kind: 'paragraph', runs, align: st.align, bgColor: st.bgColor });
      }
    } else if (tagName === 'ul' || tagName === 'ol') {
      const items = Array.from(inner.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/gi));
      items.forEach((li, idx) => {
        const liStyle = parseInlineStyleAttr(li[1]);
        const runs = parseInlineRuns(li[2], liStyle);
        if (runs.some((r) => r.text.trim())) {
          blocks.push({
            kind: 'paragraph',
            runs,
            indent: 18,
            bullet: tagName === 'ol' ? `${idx + 1}.` : '*',
            align: liStyle.align,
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

      rowsMatch.forEach((tr) => {
        const cells = Array.from(tr[1].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi));
        const rowVals = cells.map((c) => stripTags(c[2]));
        if (rowVals.length > 0) parsedRows.push(rowVals);
      });

      if (parsedRows.length > 0) {
        const headers = parsedRows[0];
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
      const size = block.fontSize ?? (block.level === 1 ? 20 : block.level === 2 ? 15.5 : block.level === 3 ? 13 : 11.5);
      const lineHeight = size * 1.35;
      const lines = wrapTextToWidth(block.text, bold, size, contentW - (block.bgColor ? 16 : 0));
      y -= block.level === 1 ? 4 : 8;

      if (block.bgColor && lines.length > 0) {
        const boxH = lines.length * lineHeight + 12;
        ensureSpace(boxH + 4);
        page.drawRectangle({
          x: marginX,
          y: y - boxH,
          width: contentW,
          height: boxH,
          color: rgb(block.bgColor[0], block.bgColor[1], block.bgColor[2]),
        });
        y -= 6;
      }

      const tc = block.color || [0.16, 0.16, 0.2];
      for (const line of lines) {
        ensureSpace(lineHeight);
        const lineW = bold.widthOfTextAtSize(line, size);
        const startX =
          block.align === 'center'
            ? marginX + Math.max(0, (contentW - lineW) / 2)
            : block.align === 'right'
              ? marginX + Math.max(0, contentW - lineW - (block.bgColor ? 8 : 0))
              : marginX + (block.bgColor ? 8 : 0);
        page.drawText(line, {
          x: startX,
          y: y - size,
          size,
          font: bold,
          color: rgb(tc[0], tc[1], tc[2]),
        });
        y -= lineHeight;
      }
      if (block.bgColor) y -= 8;
      else if (block.level === 1) {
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
        const scale = Math.min(1, contentW / img.width, 320 / img.height);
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
      const indent = block.indent ?? 0;
      const padX = block.bgColor ? 10 : 0;
      const availW = contentW - indent - padX * 2;

      const wordTokens: Array<{ word: string; style: TextStyle; color?: RgbTuple; fontSize: number }> = [];
      for (const run of block.runs) {
        const fs = run.fontSize ?? 10.5;
        const safe = sanitizePdfText(run.text);
        if (safe === '\n') {
          wordTokens.push({ word: '\n', style: run.style, color: run.color, fontSize: fs });
          continue;
        }
        const parts = safe.split(/\s+/).filter(Boolean);
        for (const p of parts) {
          wordTokens.push({ word: p, style: run.style, color: run.color, fontSize: fs });
        }
      }

      if (wordTokens.length === 0) continue;

      const linesBuilt: Array<Array<{ word: string; style: TextStyle; color?: RgbTuple; fontSize: number }>> = [];
      let curLine: Array<{ word: string; style: TextStyle; color?: RgbTuple; fontSize: number }> = [];
      let curW = 0;

      for (const tok of wordTokens) {
        if (tok.word === '\n') {
          linesBuilt.push(curLine);
          curLine = [];
          curW = 0;
          continue;
        }
        const f = fontForStyle(tok.style);
        const w = f.widthOfTextAtSize(tok.word + ' ', tok.fontSize);
        if (curW + w > availW && curLine.length > 0) {
          linesBuilt.push(curLine);
          curLine = [];
          curW = 0;
        }
        curLine.push(tok);
        curW += w;
      }
      if (curLine.length > 0) linesBuilt.push(curLine);

      const baseSize = wordTokens[0]?.fontSize ?? 10.5;
      const lineHeight = baseSize * 1.48;
      if (block.bgColor && linesBuilt.length > 0) {
        const boxH = linesBuilt.length * lineHeight + 12;
        ensureSpace(boxH + 6);
        page.drawRectangle({
          x: marginX,
          y: y - boxH,
          width: contentW,
          height: boxH,
          color: rgb(block.bgColor[0], block.bgColor[1], block.bgColor[2]),
        });
        y -= 6;
      }

      linesBuilt.forEach((lineTokens, lineIdx) => {
        ensureSpace(lineHeight);
        if (lineIdx === 0 && block.bullet) {
          page.drawText(sanitizePdfText(block.bullet), {
            x: marginX + padX + Math.max(0, indent - 12),
            y: y - baseSize,
            size: baseSize,
            font: bold,
            color: rgb(0.9, 0.2, 0.18),
          });
        }

        const totalLineW = lineTokens.reduce((acc, tok, i) => {
          const f = fontForStyle(tok.style);
          const txt = i === lineTokens.length - 1 ? tok.word : `${tok.word} `;
          return acc + f.widthOfTextAtSize(txt, tok.fontSize);
        }, 0);

        let cx = marginX + indent + padX;
        if (block.align === 'center') {
          cx = marginX + padX + Math.max(0, (availW - totalLineW) / 2);
        } else if (block.align === 'right') {
          cx = marginX + padX + Math.max(0, availW - totalLineW);
        }

        for (let i = 0; i < lineTokens.length; i++) {
          const tok = lineTokens[i];
          const f = fontForStyle(tok.style);
          const txt = i === lineTokens.length - 1 ? tok.word : `${tok.word} `;
          const tc = tok.color ?? (tok.style === 'code' ? [0.7, 0.15, 0.15] : [0.2, 0.2, 0.23]);
          page.drawText(txt, {
            x: cx,
            y: y - tok.fontSize,
            size: tok.fontSize,
            font: f,
            color: rgb(tc[0], tc[1], tc[2]),
          });
          cx += f.widthOfTextAtSize(txt, tok.fontSize);
        }
        y -= lineHeight;
      });
      y -= block.bgColor ? 10 : 6;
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

function emuToPt(emuStr?: string): number | null {
  if (!emuStr) return null;
  const n = Number(emuStr);
  if (!Number.isFinite(n)) return null;
  return n / 12700;
}

function parseHexRgb(hex?: string): RgbTuple | undefined {
  if (!hex || !/^[0-9a-fA-F]{6}$/.test(hex)) return undefined;
  return [
    parseInt(hex.slice(0, 2), 16) / 255,
    parseInt(hex.slice(2, 4), 16) / 255,
    parseInt(hex.slice(4, 6), 16) / 255,
  ];
}

function resolveSlideMediaTarget(target: string): string {
  const clean = target.replace(/^\/+/, '');
  if (clean.startsWith('../')) return `ppt/${clean.slice(3)}`;
  if (clean.startsWith('ppt/')) return clean;
  return `ppt/slides/${clean}`;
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
      let slideSize: [number, number] = SLIDE_16_9;
      const presXml = await zip.file('ppt/presentation.xml')?.async('text');
      if (presXml) {
        const sldSzMatch = presXml.match(/<p:sldSz\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/i);
        if (sldSzMatch) {
          const w = emuToPt(sldSzMatch[1]);
          const h = emuToPt(sldSzMatch[2]);
          if (w && h && w >= 200 && h >= 150) {
            slideSize = [Math.round(w * 10) / 10, Math.round(h * 10) / 10];
          }
        }
      }

      const pdfDoc = await PDFDocument.create();
      pdfDoc.setTitle(sanitizePdfText(filename));
      pdfDoc.setProducer('GiantPDF Spatial Presentation Layout Engine');
      const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const italic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);
      const boldItalic = await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique);

      const pickFont = (b: boolean, it: boolean) =>
        b && it ? boldItalic : b ? bold : it ? italic : regular;

      for (let sIdx = 0; sIdx < slideNames.length; sIdx++) {
        const slidePath = slideNames[sIdx];
        const slideXml = await zip.files[slidePath].async('text');
        const slideNumStr = slidePath.match(/slide(\d+)\.xml/i)?.[1] || String(sIdx + 1);
        const relsPath = `ppt/slides/_rels/slide${slideNumStr}.xml.rels`;
        const relMap = new Map<string, string>();
        const relsFile = zip.file(relsPath);
        if (relsFile) {
          const relsXml = await relsFile.async('text');
          for (const rm of relsXml.matchAll(/<Relationship\b[^>]*>/gi)) {
            const idM = rm[0].match(/\bId="([^"]+)"/i);
            const tgtM = rm[0].match(/\bTarget="([^"]+)"/i);
            if (idM && tgtM) {
              relMap.set(idM[1], resolveSlideMediaTarget(tgtM[1]));
            }
          }
        }

        const page = pdfDoc.addPage(slideSize);
        const [sw, sh] = slideSize;

        // Slide background fill if specified
        const bgMatch = slideXml.match(/<p:bg>[\s\S]*?<a:srgbClr\b[^>]*val="([0-9a-fA-F]{6})"/i);
        if (bgMatch) {
          const bgRgb = parseHexRgb(bgMatch[1]);
          if (bgRgb) {
            page.drawRectangle({ x: 0, y: 0, width: sw, height: sh, color: rgb(bgRgb[0], bgRgb[1], bgRgb[2]) });
          }
        }

        const spTreeMatch = slideXml.match(/<p:spTree>([\s\S]*)<\/p:spTree>/i);
        const treeXml = spTreeMatch ? spTreeMatch[1] : slideXml;

        // Collect z-ordered slide shapes: <p:pic>, <p:sp>, <p:graphicFrame>
        const elementMatches = Array.from(
          treeXml.matchAll(/<(p:pic|p:sp|p:graphicFrame)\b[^>]*>([\s\S]*?)<\/\1>/gi)
        );

        let fallbackCursorY = sh - 60;
        let renderedAny = false;

        for (const el of elementMatches) {
          const tag = el[1].toLowerCase();
          const body = el[2];

          const offMatch = body.match(/<a:off\b[^>]*x="(-?\d+)"[^>]*y="(-?\d+)"/i);
          const extMatch = body.match(/<a:ext\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/i);
          const hasCoords = Boolean(offMatch && extMatch);
          const xPt = hasCoords ? (emuToPt(offMatch![1]) ?? 44) : 48;
          const yTopPt = hasCoords ? (emuToPt(offMatch![2]) ?? 48) : (sh - fallbackCursorY);
          const wPt = hasCoords ? Math.max(24, emuToPt(extMatch![1]) ?? sw - 96) : sw - 96;
          const hPt = hasCoords ? Math.max(18, emuToPt(extMatch![2]) ?? 60) : 60;
          const pdfBottomY = sh - yTopPt - hPt;

          if (tag === 'p:pic') {
            const blipMatch = body.match(/<a:blip\b[^>]*r:embed="([^"]+)"/i);
            const mediaPath = blipMatch ? relMap.get(blipMatch[1]) : undefined;
            const mediaFile = mediaPath ? zip.file(mediaPath) : null;
            if (mediaFile) {
              try {
                const imgBytes = await mediaFile.async('uint8array');
                const lowerMedia = mediaPath!.toLowerCase();
                const img =
                  lowerMedia.endsWith('.jpg') || lowerMedia.endsWith('.jpeg')
                    ? await pdfDoc.embedJpg(imgBytes)
                    : await pdfDoc.embedPng(imgBytes);
                page.drawImage(img, {
                  x: Math.max(0, xPt),
                  y: Math.max(0, pdfBottomY),
                  width: Math.min(sw, wPt),
                  height: Math.min(sh, hPt),
                });
                renderedAny = true;
              } catch {
                // Skip unsupported image formats cleanly
              }
            }
            continue;
          }

          if (tag === 'p:graphicframe' && body.includes('<a:tbl')) {
            const trMatches = Array.from(body.matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/gi));
            const tableRows: string[][] = trMatches.map((tr) =>
              Array.from(tr[1].matchAll(/<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/gi)).map((tc) =>
                Array.from(tc[1].matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/gi))
                  .map((t) => decodeHtmlEntities(t[1]))
                  .join(' ')
                  .trim()
              )
            );
            if (tableRows.length > 0) {
              const colCount = Math.max(...tableRows.map((r) => r.length), 1);
              const colW = wPt / colCount;
              const rowH = Math.max(20, Math.min(36, hPt / tableRows.length));
              tableRows.forEach((row, rIdx) => {
                const ry = sh - yTopPt - (rIdx + 1) * rowH;
                row.forEach((cellText, cIdx) => {
                  const isHdr = rIdx === 0;
                  page.drawRectangle({
                    x: xPt + cIdx * colW,
                    y: ry,
                    width: colW,
                    height: rowH,
                    color: isHdr ? rgb(0.18, 0.2, 0.25) : rIdx % 2 === 1 ? rgb(0.96, 0.97, 0.98) : rgb(1, 1, 1),
                    borderColor: rgb(0.8, 0.82, 0.86),
                    borderWidth: 0.6,
                  });
                  const wrapped = wrapTextToWidth(cellText, isHdr ? bold : regular, 9.5, Math.max(20, colW - 8));
                  if (wrapped[0]) {
                    page.drawText(wrapped[0], {
                      x: xPt + cIdx * colW + 4,
                      y: ry + rowH / 2 - 3.5,
                      size: 9.5,
                      font: isHdr ? bold : regular,
                      color: isHdr ? rgb(1, 1, 1) : rgb(0.15, 0.17, 0.22),
                    });
                  }
                });
              });
              renderedAny = true;
            }
            continue;
          }

          if (tag === 'p:sp') {
            // Optional shape fill / border
            const spPr = body.match(/<p:spPr>([\s\S]*?)<\/p:spPr>/i)?.[1] || '';
            const fillHex = spPr.match(/<a:solidFill>[\s\S]*?<a:srgbClr\b[^>]*val="([0-9a-fA-F]{6})"/i)?.[1];
            const fillRgb = parseHexRgb(fillHex);
            if (fillRgb && hasCoords) {
              page.drawRectangle({
                x: xPt,
                y: pdfBottomY,
                width: wPt,
                height: hPt,
                color: rgb(fillRgb[0], fillRgb[1], fillRgb[2]),
              });
            }

            const pMatches = Array.from(body.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi));
            let textY = hasCoords ? sh - yTopPt - 4 : fallbackCursorY;

            for (const pm of pMatches) {
              const pBody = pm[1];
              const algn = pBody.match(/<a:pPr\b[^>]*algn="(ctr|r|l)"/i)?.[1];
              const rMatches = Array.from(pBody.matchAll(/<a:r\b[^>]*>([\s\S]*?)<\/a:r>/gi));

              if (rMatches.length === 0) {
                const plainT = Array.from(pBody.matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/gi))
                  .map((t) => decodeHtmlEntities(t[1]))
                  .join('')
                  .trim();
                if (plainT) {
                  const lines = wrapTextToWidth(plainT, regular, 13, wPt - 8);
                  for (const ln of lines) {
                    if (textY < 24) break;
                    textY -= 16;
                    page.drawText(ln, { x: xPt + 4, y: textY, size: 13, font: regular, color: rgb(0.15, 0.17, 0.22) });
                    renderedAny = true;
                  }
                }
                continue;
              }

              // Extract styled runs in this paragraph
              const pRuns: Array<{ text: string; size: number; bold: boolean; italic: boolean; color: RgbTuple }> = [];
              for (const rm of rMatches) {
                const rXml = rm[1];
                const tVal = Array.from(rXml.matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/gi))
                  .map((t) => decodeHtmlEntities(t[1]))
                  .join('');
                if (!tVal) continue;
                const rPr = rXml.match(/<a:rPr\b([^>]*)>([\s\S]*?)<\/a:rPr>|<a:rPr\b([^>]*)\/>/i);
                const rAttrs = (rPr?.[1] || rPr?.[3] || '');
                const rInner = rPr?.[2] || '';
                const szMatch = rAttrs.match(/\bsz="(\d+)"/i);
                const sizePt = szMatch ? Math.max(8, Math.min(48, Number(szMatch[1]) / 100)) : 13;
                const isB = /\bb="1"/i.test(rAttrs);
                const isI = /\bi="1"/i.test(rAttrs);
                const clrHex = rInner.match(/<a:srgbClr\b[^>]*val="([0-9a-fA-F]{6})"/i)?.[1];
                const color = parseHexRgb(clrHex) || [0.15, 0.17, 0.22];
                pRuns.push({ text: tVal, size: sizePt, bold: isB, italic: isI, color });
              }

              if (pRuns.length === 0) continue;
              const fullText = pRuns.map((r) => r.text).join('');
              const mainSize = Math.max(...pRuns.map((r) => r.size));
              const mainFont = pickFont(pRuns[0].bold, pRuns[0].italic);
              const wrapped = wrapTextToWidth(fullText, mainFont, mainSize, Math.max(40, wPt - 8));
              const lh = mainSize * 1.32;

              for (const line of wrapped) {
                if (textY - lh < 18) break;
                textY -= lh;
                const lw = mainFont.widthOfTextAtSize(line, mainSize);
                const drawX =
                  algn === 'ctr'
                    ? xPt + Math.max(0, (wPt - lw) / 2)
                    : algn === 'r'
                      ? xPt + Math.max(0, wPt - lw - 4)
                      : xPt + 4;
                page.drawText(line, {
                  x: drawX,
                  y: textY,
                  size: mainSize,
                  font: mainFont,
                  color: rgb(pRuns[0].color[0], pRuns[0].color[1], pRuns[0].color[2]),
                });
                renderedAny = true;
              }
              textY -= 4;
            }
            if (!hasCoords) fallbackCursorY = textY - 8;
          }
        }

        if (!renderedAny) {
          page.drawText(`${sanitizePdfText(filename)} - Slide ${sIdx + 1}`, {
            x: 44,
            y: sh - 60,
            size: 16,
            font: bold,
            color: rgb(0.2, 0.2, 0.24),
          });
        }

        // Clean slide number footer
        const slideNum = `Slide ${sIdx + 1} of ${slideNames.length}`;
        page.drawText(slideNum, {
          x: sw - 36 - regular.widthOfTextAtSize(slideNum, 8.5),
          y: 16,
          size: 8.5,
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
