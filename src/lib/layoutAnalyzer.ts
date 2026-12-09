import { rawPixelsToPngBytes } from './pngEncoder';

export interface PositionedTextRun {
  text: string;
  x: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
  isBold: boolean;
  isItalic: boolean;
}

export interface LayoutLine {
  top: number;
  left: number;
  right: number;
  fontSize: number;
  runs: PositionedTextRun[];
  text: string;
}

export interface TableCellBlock {
  text: string;
  isBold: boolean;
  isNumeric: boolean;
  align: 'left' | 'center' | 'right';
}

export type LayoutBlock =
  | {
      kind: 'heading';
      level: 1 | 2 | 3;
      text: string;
      fontSize: number;
      top: number;
      left: number;
      width: number;
      align: 'left' | 'center' | 'right';
    }
  | {
      kind: 'paragraph';
      runs: Array<{ text: string; isBold: boolean; isItalic: boolean; fontSize: number }>;
      text: string;
      fontSize: number;
      top: number;
      left: number;
      width: number;
      align: 'left' | 'center' | 'right';
      bullet?: string;
      indentPt?: number;
    }
  | {
      kind: 'table';
      headers: string[];
      rows: TableCellBlock[][];
      colWidthsRatio: number[];
      top: number;
      left: number;
      width: number;
      hasBorderLines: boolean;
    }
  | {
      kind: 'image';
      bytes: Uint8Array;
      mime: 'png' | 'jpg';
      top: number;
      left: number;
      width: number;
      height: number;
    };

export interface AnalyzedPageLayout {
  pageNumber: number;
  width: number;
  height: number;
  medianFontSize: number;
  hasVectorGraphics: boolean;
  hasRasterImages: boolean;
  blocks: LayoutBlock[];
  lines: string[];
  rawLines: LayoutLine[];
  snapshotDataUrl?: string;
}

interface PdfTextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  fontName?: string;
  hasEOL?: boolean;
}

interface PdfObjStoreLike {
  has?: (id: string) => boolean;
  get?: (id: string, callback?: (data: unknown) => void) => unknown;
}

interface PdfPageLike {
  getViewport: (opts: { scale: number }) => {
    width: number;
    height: number;
    transform?: number[];
  };
  getTextContent: () => Promise<{
    items: unknown[];
    styles?: Record<string, { fontFamily?: string }>;
  }>;
  getOperatorList?: () => Promise<{ fnArray: number[]; argsArray: unknown[] }>;
  commonObjs?: PdfObjStoreLike;
  objs?: PdfObjStoreLike;
}

interface PdfDocumentLike {
  numPages: number;
  getPage: (pageNum: number) => Promise<PdfPageLike>;
}

const NUMERIC_PATTERN = /^[+-]?[$€£¥]?\s*\d{1,3}(?:[,.]\d{3})*(?:[.,]\d+)?%?$/;

function inferFontFlags(
  fontId: string,
  styles?: Record<string, { fontFamily?: string }>,
  commonObjs?: { has?: (id: string) => boolean; get?: (id: string) => unknown }
): { fontFamily: string; isBold: boolean; isItalic: boolean } {
  const styleFamily = styles?.[fontId]?.fontFamily || '';
  let objBold = false;
  let objItalic = false;
  let objName = '';

  if (fontId && commonObjs && typeof commonObjs.has === 'function' && typeof commonObjs.get === 'function') {
    try {
      if (commonObjs.has(fontId)) {
        const fontObj = commonObjs.get(fontId) as {
          bold?: boolean;
          black?: boolean;
          italic?: boolean;
          name?: string;
          loadedName?: string;
          fallbackName?: string;
        } | null;
        if (fontObj) {
          objBold = Boolean(fontObj.bold || fontObj.black);
          objItalic = Boolean(fontObj.italic);
          objName = fontObj.name || fontObj.loadedName || fontObj.fallbackName || '';
        }
      }
    } catch {
      // Ignore uninitialized font objects
    }
  }

  const combined = `${fontId} ${styleFamily} ${objName}`.toLowerCase();
  const isBold = objBold || /bold|black|heavy|demi|semibold|700|800|900/.test(combined);
  const isItalic = objItalic || /italic|oblique|slant/.test(combined);
  return {
    fontFamily: objName || styleFamily || fontId || 'Helvetica',
    isBold,
    isItalic,
  };
}

type Matrix6 = [number, number, number, number, number, number];

function multiplyMatrix(m: Matrix6, t: Matrix6): Matrix6 {
  return [
    m[0] * t[0] + m[2] * t[1],
    m[1] * t[0] + m[3] * t[1],
    m[0] * t[2] + m[2] * t[3],
    m[1] * t[2] + m[3] * t[3],
    m[0] * t[4] + m[2] * t[5] + m[4],
    m[1] * t[4] + m[3] * t[5] + m[5],
  ];
}

function applyMatrixToPoint(m: Matrix6, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

async function resolvePdfImageObject(
  objs: PdfObjStoreLike | undefined,
  imgId: string
): Promise<unknown | null> {
  if (!objs || typeof objs.get !== 'function') return null;
  try {
    if (typeof objs.has === 'function' && objs.has(imgId)) {
      return objs.get(imgId);
    }
    return await new Promise<unknown | null>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, 250);
      try {
        const maybeSync = objs.get!(imgId, (data) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(data ?? null);
          }
        });
        if (maybeSync !== undefined && !settled) {
          settled = true;
          clearTimeout(timer);
          resolve(maybeSync);
        }
      } catch {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      }
    });
  } catch {
    return null;
  }
}

async function pdfImageObjToPngBytes(imgObj: unknown): Promise<Uint8Array | null> {
  if (!imgObj || typeof imgObj !== 'object') return null;
  const candidate = imgObj as {
    width?: number;
    height?: number;
    kind?: number;
    data?: Uint8Array | Uint8ClampedArray;
    bitmap?: CanvasImageSource & { width?: number; height?: number };
  };

  const w = Number(candidate.width || candidate.bitmap?.width || 0);
  const h = Number(candidate.height || candidate.bitmap?.height || 0);
  if (w <= 0 || h <= 0) return null;

  if (candidate.data && candidate.data.length > 0) {
    const inferredKind =
      typeof candidate.kind === 'number'
        ? candidate.kind
        : candidate.data.length >= w * h * 4
          ? 3
          : candidate.data.length >= w * h * 3
            ? 2
            : 1;
    const png = await rawPixelsToPngBytes(candidate.data, w, h, inferredKind);
    if (png) return png;
  }

  if (candidate.bitmap && typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(candidate.bitmap, 0, 0, w, h);
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
        if (blob) return new Uint8Array(await blob.arrayBuffer());
      }
    } catch {
      return null;
    }
  }

  return null;
}

function clusterXColumns(rows: LayoutLine[]): number[] | null {
  if (rows.length < 2) return null;

  // Collect cell segments per row (split where horizontal gap > 1.35 * fontSize)
  const rowSegments: Array<Array<{ left: number; right: number; text: string }>> = [];

  for (const row of rows) {
    const segments: Array<{ left: number; right: number; text: string }> = [];
    let cur: { left: number; right: number; text: string } | null = null;

    for (const run of row.runs) {
      if (!run.text.trim()) continue;
      const gapThreshold = Math.max(8, run.fontSize * 1.35);
      if (!cur) {
        cur = { left: run.x, right: run.x + run.width, text: run.text };
      } else if (run.x - cur.right > gapThreshold || run.text.includes('|')) {
        segments.push(cur);
        cur = { left: run.x, right: run.x + run.width, text: run.text };
      } else {
        const needsSpace = run.x - cur.right > Math.max(1.2, run.fontSize * 0.14);
        cur.text += (needsSpace && !cur.text.endsWith(' ') && !run.text.startsWith(' ') ? ' ' : '') + run.text;
        cur.right = Math.max(cur.right, run.x + run.width);
      }
    }
    if (cur) segments.push(cur);

    // Also support pipe-delimited rows
    if (segments.length === 1 && segments[0].text.includes('|')) {
      const parts = segments[0].text.split('|').map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 2) {
        const segW = (segments[0].right - segments[0].left) / parts.length;
        rowSegments.push(
          parts.map((p, idx) => ({
            left: segments[0].left + idx * segW,
            right: segments[0].left + (idx + 1) * segW,
            text: p,
          }))
        );
        continue;
      }
    }

    rowSegments.push(segments);
  }

  const multiSegCount = rowSegments.filter((s) => s.length >= 2).length;
  if (multiSegCount < 2 || multiSegCount / rows.length < 0.6) {
    return null;
  }

  // Cluster segment start X positions within 16pt tolerance
  const allLefts = rowSegments
    .flatMap((segs) => segs.map((s) => s.left))
    .sort((a, b) => a - b);

  const anchors: number[] = [];
  for (const x of allLefts) {
    const existing = anchors.find((a) => Math.abs(a - x) <= 18);
    if (existing === undefined) {
      anchors.push(x);
    }
  }

  if (anchors.length < 2 || anchors.length > 14) return null;
  return anchors.sort((a, b) => a - b);
}

function mapRowToColumns(
  row: LayoutLine,
  anchors: number[]
): TableCellBlock[] {
  const cells: TableCellBlock[] = anchors.map(() => ({
    text: '',
    isBold: false,
    isNumeric: false,
    align: 'left',
  }));

  // Pipe-separated quick path
  if (row.text.includes('|') && row.runs.length <= 2) {
    const parts = row.text.split('|').map((p) => p.trim());
    parts.forEach((p, idx) => {
      if (idx < cells.length) {
        const isNum = NUMERIC_PATTERN.test(p);
        cells[idx] = {
          text: p,
          isBold: row.runs.every((r) => r.isBold),
          isNumeric: isNum,
          align: isNum ? 'right' : 'left',
        };
      }
    });
    return cells;
  }

  // Group runs into horizontal segments first
  const segments: Array<{ left: number; text: string; isBold: boolean }> = [];
  let cur: { left: number; right: number; text: string; boldVotes: number; totalVotes: number } | null = null;

  for (const run of row.runs) {
    if (!run.text.trim()) continue;
    const gapThreshold = Math.max(8, run.fontSize * 1.35);
    if (!cur) {
      cur = {
        left: run.x,
        right: run.x + run.width,
        text: run.text.trim(),
        boldVotes: run.isBold ? 1 : 0,
        totalVotes: 1,
      };
    } else if (run.x - cur.right > gapThreshold) {
      segments.push({
        left: cur.left,
        text: cur.text.trim(),
        isBold: cur.boldVotes > cur.totalVotes / 2,
      });
      cur = {
        left: run.x,
        right: run.x + run.width,
        text: run.text.trim(),
        boldVotes: run.isBold ? 1 : 0,
        totalVotes: 1,
      };
    } else {
      const needsSpace = run.x - cur.right > Math.max(1.2, run.fontSize * 0.14);
      cur.text += (needsSpace ? ' ' : '') + run.text.trim();
      cur.right = Math.max(cur.right, run.x + run.width);
      cur.boldVotes += run.isBold ? 1 : 0;
      cur.totalVotes += 1;
    }
  }
  if (cur) {
    segments.push({
      left: cur.left,
      text: cur.text.trim(),
      isBold: cur.boldVotes > cur.totalVotes / 2,
    });
  }

  for (const seg of segments) {
    let bestCol = 0;
    let bestDist = Infinity;
    for (let c = 0; c < anchors.length; c++) {
      const dist = Math.abs(seg.left - anchors[c]);
      if (dist < bestDist) {
        bestDist = dist;
        bestCol = c;
      }
    }
    const existing = cells[bestCol].text;
    const merged = existing ? `${existing} ${seg.text}` : seg.text;
    const isNum = NUMERIC_PATTERN.test(merged.trim());
    cells[bestCol] = {
      text: merged.trim(),
      isBold: cells[bestCol].isBold || seg.isBold,
      isNumeric: isNum,
      align: isNum ? 'right' : 'left',
    };
  }

  return cells;
}

function inferAlignment(
  left: number,
  right: number,
  pageWidth: number
): 'left' | 'center' | 'right' {
  const center = (left + right) / 2;
  const pageCenter = pageWidth / 2;
  if (Math.abs(center - pageCenter) <= 24 && left > pageWidth * 0.16 && right < pageWidth * 0.84) {
    return 'center';
  }
  if (left > pageWidth * 0.55 && right > pageWidth * 0.82) {
    return 'right';
  }
  return 'left';
}

function parseBulletPrefix(text: string): { bullet?: string; body: string } {
  const bulletMatch = text.match(/^([•\-\*◦▪])\s+(.+)$/);
  if (bulletMatch) {
    return { bullet: bulletMatch[1], body: bulletMatch[2] };
  }
  const numMatch = text.match(/^(\d{1,3}[.)]|[a-zA-Z][.)])\s+(.+)$/);
  if (numMatch) {
    return { bullet: numMatch[1], body: numMatch[2] };
  }
  return { body: text };
}

/**
 * Analyzes spatial layout across all pages of a PDFDocumentProxy from pdfjs-dist,
 * extracting headings, reflowable styled paragraphs, lists, and aligned multi-column tables.
 */
export async function analyzePdfDocumentLayout(
  pdf: PdfDocumentLike
): Promise<AnalyzedPageLayout[]> {
  const pages: AnalyzedPageLayout[] = [];

  for (let pNum = 1; pNum <= pdf.numPages; pNum++) {
    const page = await pdf.getPage(pNum);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    let hasVectorGraphics = false;
    let hasRasterImages = false;
    const extractedImages: Array<Extract<LayoutBlock, { kind: 'image' }>> = [];

    if (typeof page.getOperatorList === 'function') {
      try {
        const opList = await page.getOperatorList();
        const fnSet = new Set(opList.fnArray);
        if (fnSet.has(85) || fnSet.has(86) || fnSet.has(82)) {
          hasRasterImages = true;
        }
        if (fnSet.has(19) || fnSet.has(20) || fnSet.has(22) || fnSet.has(23) || fnSet.has(91)) {
          hasVectorGraphics = true;
        }

        // Walk operator list CTM stack to capture exact position & dimensions of embedded images
        const vpMatrix: Matrix6 =
          Array.isArray(viewport.transform) && viewport.transform.length === 6
            ? (viewport.transform as Matrix6)
            : [1, 0, 0, -1, 0, viewport.height];

        let ctm: Matrix6 = [1, 0, 0, 1, 0, 0];
        const stack: Matrix6[] = [];
        const seenImageBoxes = new Set<string>();

        for (let i = 0; i < opList.fnArray.length; i++) {
          const fn = opList.fnArray[i];
          const args = Array.isArray(opList.argsArray[i]) ? (opList.argsArray[i] as unknown[]) : [];

          if (fn === 10) {
            // OPS.save
            stack.push([...ctm]);
          } else if (fn === 11) {
            // OPS.restore
            ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
          } else if (fn === 12 && args.length >= 6) {
            // OPS.transform
            const t: Matrix6 = [
              Number(args[0]) || 0,
              Number(args[1]) || 0,
              Number(args[2]) || 0,
              Number(args[3]) || 0,
              Number(args[4]) || 0,
              Number(args[5]) || 0,
            ];
            ctm = multiplyMatrix(ctm, t);
          } else if (fn === 74) {
            // OPS.paintFormXObjectBegin
            stack.push([...ctm]);
            if (Array.isArray(args[0]) && args[0].length >= 6) {
              const fm = args[0] as number[];
              ctm = multiplyMatrix(ctm, [fm[0], fm[1], fm[2], fm[3], fm[4], fm[5]]);
            }
          } else if (fn === 75) {
            // OPS.paintFormXObjectEnd
            ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
          } else if ((fn === 85 || fn === 86) && extractedImages.length < 24) {
            const fullMatrix = multiplyMatrix(vpMatrix, ctm);
            const corners: [number, number][] = [
              applyMatrixToPoint(fullMatrix, 0, 0),
              applyMatrixToPoint(fullMatrix, 1, 0),
              applyMatrixToPoint(fullMatrix, 0, 1),
              applyMatrixToPoint(fullMatrix, 1, 1),
            ];
            const xs = corners.map((c) => c[0]);
            const ys = corners.map((c) => c[1]);
            const minX = Math.max(0, Math.min(...xs));
            const maxX = Math.min(viewport.width, Math.max(...xs));
            const minY = Math.max(0, Math.min(...ys));
            const maxY = Math.min(viewport.height, Math.max(...ys));
            const boxW = maxX - minX;
            const boxH = maxY - minY;

            // Skip tiny 1px spacer glyphs or degenerate transforms
            if (boxW < 14 || boxH < 14) continue;

            const boxKey = `${Math.round(minX)}:${Math.round(minY)}:${Math.round(boxW)}:${Math.round(boxH)}`;
            if (seenImageBoxes.has(boxKey)) continue;

            let imgObj: unknown | null = null;
            if (fn === 85 && typeof args[0] === 'string') {
              imgObj = await resolvePdfImageObject(page.objs, args[0]);
            } else if (fn === 86 && args[0] && typeof args[0] === 'object') {
              imgObj = args[0];
            }

            const pngBytes = await pdfImageObjToPngBytes(imgObj);
            if (pngBytes && pngBytes.byteLength > 0) {
              seenImageBoxes.add(boxKey);
              extractedImages.push({
                kind: 'image',
                bytes: pngBytes,
                mime: 'png',
                left: Math.round(minX * 10) / 10,
                top: Math.round(minY * 10) / 10,
                width: Math.round(boxW * 10) / 10,
                height: Math.round(boxH * 10) / 10,
              });
            }
          }
        }
      } catch {
        // Optional operator inspection
      }
    }

    const runs: PositionedTextRun[] = [];
    for (const raw of textContent.items) {
      const item = raw as PdfTextItemLike;
      if (typeof item.str !== 'string' || !item.str) continue;
      const tr = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 48, viewport.height - 48];
      const fontSize = Math.max(6, Math.hypot(tr[0] || 0, tr[1] || 0) || Math.hypot(tr[2] || 0, tr[3] || 0) || 11);
      const x = tr[4] ?? 48;
      const baselineY = tr[5] ?? 0;
      const top = Math.max(0, viewport.height - baselineY - fontSize * 0.8);
      const width = typeof item.width === 'number' && item.width > 0 ? item.width : item.str.length * fontSize * 0.52;
      const height = typeof item.height === 'number' && item.height > 0 ? item.height : fontSize * 1.15;
      const flags = inferFontFlags(item.fontName || '', textContent.styles, page.commonObjs);

      runs.push({
        text: item.str,
        x,
        top,
        width,
        height,
        fontSize: Math.round(fontSize * 10) / 10,
        fontName: flags.fontFamily,
        isBold: flags.isBold,
        isItalic: flags.isItalic,
      });
    }

    // Compute median body font size
    const sizeSamples = runs.filter((r) => r.text.trim().length > 0).map((r) => r.fontSize).sort((a, b) => a - b);
    const medianFontSize = sizeSamples.length > 0 ? sizeSamples[Math.floor(sizeSamples.length / 2)] : 11;

    // Sort top-to-bottom, then left-to-right
    runs.sort((a, b) => {
      const dy = a.top - b.top;
      if (Math.abs(dy) > Math.max(3, Math.min(a.fontSize, b.fontSize) * 0.45)) {
        return dy;
      }
      return a.x - b.x;
    });

    // Cluster into horizontal visual lines
    const rawLines: LayoutLine[] = [];
    for (const run of runs) {
      if (!run.text.trim() && rawLines.length === 0) continue;
      const tol = Math.max(3.5, run.fontSize * 0.45);
      const targetLine = rawLines.find((l) => Math.abs(l.top - run.top) <= tol);
      if (targetLine) {
        targetLine.runs.push(run);
        targetLine.left = Math.min(targetLine.left, run.x);
        targetLine.right = Math.max(targetLine.right, run.x + run.width);
        targetLine.fontSize = Math.max(targetLine.fontSize, run.fontSize);
      } else if (run.text.trim()) {
        rawLines.push({
          top: run.top,
          left: run.x,
          right: run.x + run.width,
          fontSize: run.fontSize,
          runs: [run],
          text: '',
        });
      }
    }

    for (const line of rawLines) {
      line.runs.sort((a, b) => a.x - b.x);
      let built = '';
      let prevRight: number | null = null;
      for (const r of line.runs) {
        if (!r.text.trim()) continue;
        const clean = r.text;
        if (prevRight !== null) {
          const gap = r.x - prevRight;
          if (gap > Math.max(10, r.fontSize * 1.4)) {
            built += '  ';
          } else if (gap > Math.max(1.2, r.fontSize * 0.14) && !built.endsWith(' ') && !clean.startsWith(' ')) {
            built += ' ';
          }
        }
        built += clean;
        prevRight = Math.max(prevRight ?? 0, r.x + r.width);
      }
      line.text = built.trim();
    }

    const nonEmptyLines = rawLines.filter((l) => l.text.length > 0);
    nonEmptyLines.sort((a, b) => a.top - b.top);

    // Reconstruct blocks (detecting tables, headings, list items, and reflowed paragraphs)
    const blocks: LayoutBlock[] = [];
    let idx = 0;

    while (idx < nonEmptyLines.length) {
      // Look ahead for a contiguous tabular region
      let tableEnd = idx;
      while (tableEnd < nonEmptyLines.length) {
        const line = nonEmptyLines[tableEnd];
        const hasMultiSeg = (() => {
          if (line.text.includes('|')) return true;
          const nonSpaceRuns = line.runs.filter((r) => r.text.trim().length > 0);
          let gaps = 0;
          for (let r = 1; r < nonSpaceRuns.length; r++) {
            const prev = nonSpaceRuns[r - 1];
            const cur = nonSpaceRuns[r];
            if (cur.x - (prev.x + prev.width) > Math.max(8, cur.fontSize * 1.35)) {
              gaps++;
            }
          }
          return gaps >= 1;
        })();

        const gapFromPrev =
          tableEnd > idx
            ? line.top - nonEmptyLines[tableEnd - 1].top
            : 0;
        if (hasMultiSeg && gapFromPrev <= Math.max(36, medianFontSize * 3.2)) {
          tableEnd++;
        } else {
          break;
        }
      }

      if (tableEnd - idx >= 2) {
        const candidateRows = nonEmptyLines.slice(idx, tableEnd);
        const anchors = clusterXColumns(candidateRows);
        if (anchors && anchors.length >= 2) {
          const mappedRows = candidateRows.map((r) => mapRowToColumns(r, anchors));
          const headers = mappedRows[0].map((c, ci) => c.text || `Column ${ci + 1}`);
          const bodyRows = mappedRows.slice(1);
          const tableLeft = Math.min(...candidateRows.map((r) => r.left));
          const tableRight = Math.max(...candidateRows.map((r) => r.right));
          const totalW = Math.max(120, tableRight - tableLeft);

          const colWidthsRaw = anchors.map((ax, ci) => {
            const nextAx = ci < anchors.length - 1 ? anchors[ci + 1] : tableRight;
            return Math.max(36, nextAx - ax);
          });
          const sumW = colWidthsRaw.reduce((a, b) => a + b, 0) || 1;

          blocks.push({
            kind: 'table',
            headers,
            rows: bodyRows,
            colWidthsRatio: colWidthsRaw.map((w) => w / sumW),
            top: candidateRows[0].top,
            left: tableLeft,
            width: totalW,
            hasBorderLines: hasVectorGraphics,
          });
          idx = tableEnd;
          continue;
        }
      }

      const line = nonEmptyLines[idx];
      const allBold = line.runs.filter((r) => r.text.trim()).every((r) => r.isBold);
      const isHeading =
        (line.fontSize >= medianFontSize * 1.28 && line.text.length <= 160) ||
        (allBold && line.text.length <= 95 && (idx === 0 || line.top - nonEmptyLines[idx - 1].top > line.fontSize * 1.5));

      if (isHeading) {
        const level: 1 | 2 | 3 =
          line.fontSize >= medianFontSize * 1.55
            ? 1
            : line.fontSize >= medianFontSize * 1.25
              ? 2
              : 3;
        blocks.push({
          kind: 'heading',
          level,
          text: line.text,
          fontSize: line.fontSize,
          top: line.top,
          left: line.left,
          width: Math.max(40, line.right - line.left),
          align: inferAlignment(line.left, line.right, viewport.width),
        });
        idx++;
        continue;
      }

      const { bullet, body } = parseBulletPrefix(line.text);
      if (bullet) {
        blocks.push({
          kind: 'paragraph',
          runs: [{ text: body, isBold: allBold, isItalic: false, fontSize: line.fontSize }],
          text: body,
          fontSize: line.fontSize,
          top: line.top,
          left: line.left,
          width: Math.max(40, line.right - line.left),
          align: 'left',
          bullet,
          indentPt: Math.max(12, Math.round(line.left - 48)),
        });
        idx++;
        continue;
      }

      // Reflow wrapped lines belonging to the same paragraph
      const paraLines: LayoutLine[] = [line];
      let j = idx + 1;
      while (j < nonEmptyLines.length) {
        const prev = nonEmptyLines[j - 1];
        const next = nonEmptyLines[j];
        const verticalGap = next.top - prev.top;
        const similarSize = Math.abs(next.fontSize - prev.fontSize) <= 1.5;
        const similarMargin = Math.abs(next.left - line.left) <= 18;
        const nextBullet = parseBulletPrefix(next.text).bullet;
        const prevLooksComplete = /[.!?:"')\]»]$/.test(prev.text) && prev.right < viewport.width * 0.72;
        const nextIsHeading = next.fontSize >= medianFontSize * 1.28;

        if (
          !nextBullet &&
          !nextIsHeading &&
          similarSize &&
          similarMargin &&
          !prevLooksComplete &&
          verticalGap <= Math.max(20, prev.fontSize * 1.75)
        ) {
          paraLines.push(next);
          j++;
        } else {
          break;
        }
      }

      const mergedRuns: Array<{ text: string; isBold: boolean; isItalic: boolean; fontSize: number }> = [];
      for (let pi = 0; pi < paraLines.length; pi++) {
        const pl = paraLines[pi];
        for (let ri = 0; ri < pl.runs.length; ri++) {
          const r = pl.runs[ri];
          if (!r.text) continue;
          const prefixSpace =
            mergedRuns.length > 0 &&
            ri === 0 &&
            !mergedRuns[mergedRuns.length - 1].text.endsWith(' ') &&
            !r.text.startsWith(' ')
              ? ' '
              : '';
          const last = mergedRuns[mergedRuns.length - 1];
          if (
            last &&
            last.isBold === r.isBold &&
            last.isItalic === r.isItalic &&
            Math.abs(last.fontSize - r.fontSize) < 0.5
          ) {
            last.text += prefixSpace + r.text;
          } else {
            mergedRuns.push({
              text: prefixSpace + r.text,
              isBold: r.isBold,
              isItalic: r.isItalic,
              fontSize: r.fontSize,
            });
          }
        }
      }

      const minLeft = Math.min(...paraLines.map((l) => l.left));
      const maxRight = Math.max(...paraLines.map((l) => l.right));

      blocks.push({
        kind: 'paragraph',
        runs: mergedRuns,
        text: paraLines.map((l) => l.text).join(' '),
        fontSize: line.fontSize,
        top: line.top,
        left: minLeft,
        width: Math.max(40, maxRight - minLeft),
        align: paraLines.length === 1 ? inferAlignment(minLeft, maxRight, viewport.width) : 'left',
      });
      idx = j;
    }

    if (extractedImages.length > 0) {
      blocks.push(...extractedImages);
      blocks.sort((a, b) => a.top - b.top);
    }

    pages.push({
      pageNumber: pNum,
      width: viewport.width,
      height: viewport.height,
      medianFontSize,
      hasVectorGraphics,
      hasRasterImages,
      blocks,
      lines: nonEmptyLines.map((l) => l.text),
      rawLines: nonEmptyLines,
    });
  }

  return pages;
}
