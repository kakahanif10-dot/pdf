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
  bgColorHex?: string;
  textColorHex?: string;
  images?: Array<Extract<LayoutBlock, { kind: 'image' }>>;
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
      headerCells?: TableCellBlock[];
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
        if (maybeSync !== undefined && maybeSync !== null && !settled) {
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

  // Collect cell segments per row (split where horizontal gap > max(10, 1.6 * fontSize))
  const rowSegments: Array<Array<{ left: number; right: number; text: string }>> = [];

  for (const row of rows) {
    if (/^[•\-\*◦▪‣∙]\s+/.test(row.text)) {
      return null;
    }
    const segments: Array<{ left: number; right: number; text: string }> = [];
    let cur: { left: number; right: number; text: string } | null = null;

    for (const run of row.runs) {
      if (!run.text.trim()) continue;
      const gapThreshold = Math.max(10, run.fontSize * 1.6);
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
  if (multiSegCount < 2 || multiSegCount / rows.length < 0.75) {
    return null;
  }

  // Cluster segment start X positions within 14pt tolerance
  const allLefts = rowSegments
    .flatMap((segs) => segs.map((s) => s.left))
    .sort((a, b) => a - b);

  const anchors: number[] = [];
  for (const x of allLefts) {
    const existing = anchors.find((a) => Math.abs(a - x) <= 14);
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

    interface ClipBox {
      x0: number;
      y0: number;
      x1: number;
      y1: number;
    }
    interface VectorLineSeg {
      x0: number;
      y0: number;
      x1: number;
      y1: number;
    }
    interface FilledRect {
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      hex: string;
    }

    const hSegs: VectorLineSeg[] = [];
    const vSegs: VectorLineSeg[] = [];
    const filledRects: FilledRect[] = [];

    const toHexByte = (v: number) =>
      Math.max(0, Math.min(255, Math.round(v <= 1 ? v * 255 : v)))
        .toString(16)
        .padStart(2, '0')
        .toUpperCase();

    const intersectClip = (a: ClipBox, b: ClipBox): ClipBox => ({
      x0: Math.max(a.x0, b.x0),
      y0: Math.max(a.y0, b.y0),
      x1: Math.min(a.x1, b.x1),
      y1: Math.min(a.y1, b.y1),
    });

    if (typeof page.getOperatorList === 'function') {
      try {
        const opList = await page.getOperatorList();
        const fnSet = new Set(opList.fnArray);
        if (fnSet.has(85) || fnSet.has(86) || fnSet.has(83)) {
          hasRasterImages = true;
        }
        if (fnSet.has(19) || fnSet.has(20) || fnSet.has(22) || fnSet.has(23) || fnSet.has(91)) {
          hasVectorGraphics = true;
        }

        const vpMatrix: Matrix6 =
          Array.isArray(viewport.transform) && viewport.transform.length === 6
            ? (viewport.transform as Matrix6)
            : [1, 0, 0, -1, 0, viewport.height];

        let ctm: Matrix6 = [1, 0, 0, 1, 0, 0];
        let activeClip: ClipBox = { x0: 0, y0: 0, x1: viewport.width, y1: viewport.height };
        let fillHex = 'FFFFFF';
        let pendingRects: ClipBox[] = [];
        let pendingSegs: Array<[number, number, number, number]> = [];
        let pendingClip = false;
        const stack: Array<{ ctm: Matrix6; clip: ClipBox; fillHex: string }> = [];
        const seenImageBoxes = new Set<string>();

        const isArrayLike = (v: unknown): v is ArrayLike<number> =>
          Boolean(v && typeof v === 'object' && 'length' in v);

        const transformUserBox = (ux0: number, uy0: number, ux1: number, uy1: number, mat: Matrix6): ClipBox => {
          const pts: [number, number][] = [
            applyMatrixToPoint(mat, ux0, uy0),
            applyMatrixToPoint(mat, ux1, uy0),
            applyMatrixToPoint(mat, ux0, uy1),
            applyMatrixToPoint(mat, ux1, uy1),
          ];
          const xs = pts.map((p) => p[0]);
          const ys = pts.map((p) => p[1]);
          return {
            x0: Math.min(...xs),
            y0: Math.min(...ys),
            x1: Math.max(...xs),
            y1: Math.max(...ys),
          };
        };

        const flushSegments = (segs: Array<[number, number, number, number]>) => {
          for (const [sx0, sy0, sx1, sy1] of segs) {
            const cx0 = Math.max(activeClip.x0, Math.min(activeClip.x1, Math.min(sx0, sx1)));
            const cx1 = Math.max(activeClip.x0, Math.min(activeClip.x1, Math.max(sx0, sx1)));
            const cy0 = Math.max(activeClip.y0, Math.min(activeClip.y1, Math.min(sy0, sy1)));
            const cy1 = Math.max(activeClip.y0, Math.min(activeClip.y1, Math.max(sy0, sy1)));
            if (Math.abs(sy0 - sy1) <= 1.5 && cx1 - cx0 >= 18) {
              hSegs.push({ x0: cx0, y0: (sy0 + sy1) / 2, x1: cx1, y1: (sy0 + sy1) / 2 });
            } else if (Math.abs(sx0 - sx1) <= 1.5 && cy1 - cy0 >= 12) {
              vSegs.push({ x0: (sx0 + sx1) / 2, y0: cy0, x1: (sx0 + sx1) / 2, y1: cy1 });
            }
          }
        };

        for (let i = 0; i < opList.fnArray.length; i++) {
          const fn = opList.fnArray[i];
          const rawArgs = opList.argsArray[i];
          const args = isArrayLike(rawArgs) ? (rawArgs as unknown as unknown[]) : [];

          if (fn === 10) {
            stack.push({ ctm: [...ctm], clip: { ...activeClip }, fillHex });
          } else if (fn === 11) {
            const popped = stack.pop();
            ctm = popped ? popped.ctm : [1, 0, 0, 1, 0, 0];
            activeClip = popped ? popped.clip : { x0: 0, y0: 0, x1: viewport.width, y1: viewport.height };
            fillHex = popped ? popped.fillHex : 'FFFFFF';
            pendingRects = [];
            pendingSegs = [];
            pendingClip = false;
          } else if (fn === 12 && args.length >= 6) {
            const t: Matrix6 = [
              Number(args[0]) || 0,
              Number(args[1]) || 0,
              Number(args[2]) || 0,
              Number(args[3]) || 0,
              Number(args[4]) || 0,
              Number(args[5]) || 0,
            ];
            ctm = multiplyMatrix(ctm, t);
          } else if (fn === 59 && args.length >= 1) {
            // OPS.setFillRGBColor: pdfjs-dist v5 emits "#rrggbb", older versions emit [r, g, b]
            if (typeof args[0] === 'string' && /^#[0-9a-f]{6}$/i.test(args[0])) {
              fillHex = args[0].slice(1).toUpperCase();
            } else if (args.length >= 3) {
              fillHex = `${toHexByte(Number(args[0]) || 0)}${toHexByte(Number(args[1]) || 0)}${toHexByte(Number(args[2]) || 0)}`;
            }
          } else if (fn === 19 && args.length >= 4) {
            const ux = Number(args[0]) || 0;
            const uy = Number(args[1]) || 0;
            const uw = Number(args[2]) || 0;
            const uh = Number(args[3]) || 0;
            const fullMat = multiplyMatrix(vpMatrix, ctm);
            const box = transformUserBox(ux, uy, ux + uw, uy + uh, fullMat);
            pendingRects.push(box);
            pendingSegs.push([box.x0, box.y0, box.x1, box.y0]);
            pendingSegs.push([box.x1, box.y0, box.x1, box.y1]);
            pendingSegs.push([box.x1, box.y1, box.x0, box.y1]);
            pendingSegs.push([box.x0, box.y1, box.x0, box.y0]);
          } else if (fn === 29 || fn === 30) {
            // OPS.clip / OPS.eoClip
            if (pendingRects.length > 0) {
              let comb = pendingRects[0];
              for (let rIdx = 1; rIdx < pendingRects.length; rIdx++) {
                comb = {
                  x0: Math.min(comb.x0, pendingRects[rIdx].x0),
                  y0: Math.min(comb.y0, pendingRects[rIdx].y0),
                  x1: Math.max(comb.x1, pendingRects[rIdx].x1),
                  y1: Math.max(comb.y1, pendingRects[rIdx].y1),
                };
              }
              activeClip = intersectClip(activeClip, comb);
              pendingRects = [];
              pendingSegs = [];
            } else {
              // pdfjs-dist v5 emits clip/eoClip immediately BEFORE OPS.constructPath([28, ...])
              pendingClip = true;
            }
          } else if (fn === 91) {
            const fullMat = multiplyMatrix(vpMatrix, ctm);
            if (typeof args[0] === 'number' && Array.isArray(args[1])) {
              // pdfjs-dist v5 OPS.constructPath: [paintOp, [Float32Array], minMax]
              const paintOp = args[0];
              const localSegs: Array<[number, number, number, number]> = [];
              const localRects: ClipBox[] = [];

              for (const pathArr of args[1] as Array<ArrayLike<number>>) {
                if (!isArrayLike(pathArr)) continue;
                let k = 0;
                let curX = 0;
                let curY = 0;
                let loopPts: [number, number][] = [];

                const closeLoopRect = () => {
                  if (loopPts.length >= 4) {
                    const xs = loopPts.map((p) => p[0]);
                    const ys = loopPts.map((p) => p[1]);
                    localRects.push({
                      x0: Math.min(...xs),
                      y0: Math.min(...ys),
                      x1: Math.max(...xs),
                      y1: Math.max(...ys),
                    });
                  }
                  loopPts = [];
                };

                while (k < pathArr.length) {
                  const sub = pathArr[k++];
                  if (sub === 0 && k + 1 < pathArr.length) {
                    closeLoopRect();
                    curX = Number(pathArr[k++]) || 0;
                    curY = Number(pathArr[k++]) || 0;
                    loopPts.push(applyMatrixToPoint(fullMat, curX, curY));
                  } else if (sub === 1 && k + 1 < pathArr.length) {
                    const nx = Number(pathArr[k++]) || 0;
                    const ny = Number(pathArr[k++]) || 0;
                    const p0 = applyMatrixToPoint(fullMat, curX, curY);
                    const p1 = applyMatrixToPoint(fullMat, nx, ny);
                    localSegs.push([p0[0], p0[1], p1[0], p1[1]]);
                    loopPts.push(p1);
                    curX = nx;
                    curY = ny;
                  } else if (sub === 2 && k + 5 < pathArr.length) {
                    const nx = Number(pathArr[k + 4]) || 0;
                    const ny = Number(pathArr[k + 5]) || 0;
                    k += 6;
                    curX = nx;
                    curY = ny;
                    loopPts.push(applyMatrixToPoint(fullMat, curX, curY));
                  } else if (sub === 3 && k + 3 < pathArr.length) {
                    const nx = Number(pathArr[k + 2]) || 0;
                    const ny = Number(pathArr[k + 3]) || 0;
                    k += 4;
                    curX = nx;
                    curY = ny;
                    loopPts.push(applyMatrixToPoint(fullMat, curX, curY));
                  } else if (sub === 4) {
                    closeLoopRect();
                  }
                }
                closeLoopRect();
              }

              if (pendingClip) {
                if (isArrayLike(args[2]) && (args[2] as ArrayLike<number>).length >= 4) {
                  const mm = args[2] as ArrayLike<number>;
                  const clipBox = transformUserBox(mm[0], mm[1], mm[2], mm[3], fullMat);
                  activeClip = intersectClip(activeClip, clipBox);
                } else if (localRects.length > 0) {
                  const comb = localRects.reduce((acc, r) => ({
                    x0: Math.min(acc.x0, r.x0),
                    y0: Math.min(acc.y0, r.y0),
                    x1: Math.max(acc.x1, r.x1),
                    y1: Math.max(acc.y1, r.y1),
                  }));
                  activeClip = intersectClip(activeClip, comb);
                }
                pendingClip = false;
              } else {
                const isStroke = paintOp === 20 || paintOp === 21 || paintOp === 24 || paintOp === 25 || paintOp === 26 || paintOp === 27;
                const isFill = paintOp === 22 || paintOp === 23 || paintOp === 24 || paintOp === 25 || paintOp === 26 || paintOp === 27;
                if (isFill && fillHex !== 'FFFFFF') {
                  for (const lr of localRects) {
                    const clipped = intersectClip(lr, activeClip);
                    if (clipped.x1 - clipped.x0 >= 12 && clipped.y1 - clipped.y0 >= 8) {
                      filledRects.push({ ...clipped, hex: fillHex });
                    }
                  }
                }
                if (isStroke) {
                  flushSegments(localSegs);
                }
              }
            } else if (Array.isArray(args[0]) && isArrayLike(args[1])) {
              // Legacy OPS.constructPath: [subOpArray, coordsArray]
              const ops = args[0] as number[];
              const coords = args[1] as ArrayLike<number>;
              let ci = 0;
              let curX = 0;
              let curY = 0;
              for (const subOp of ops) {
                if (subOp === 13 && ci + 1 < coords.length) {
                  curX = coords[ci++];
                  curY = coords[ci++];
                } else if (subOp === 14 && ci + 1 < coords.length) {
                  const nx = coords[ci++];
                  const ny = coords[ci++];
                  const [px0, py0] = applyMatrixToPoint(fullMat, curX, curY);
                  const [px1, py1] = applyMatrixToPoint(fullMat, nx, ny);
                  pendingSegs.push([px0, py0, px1, py1]);
                  curX = nx;
                  curY = ny;
                } else if (subOp === 19 && ci + 3 < coords.length) {
                  const ux = coords[ci++];
                  const uy = coords[ci++];
                  const uw = coords[ci++];
                  const uh = coords[ci++];
                  const box = transformUserBox(ux, uy, ux + uw, uy + uh, fullMat);
                  pendingRects.push(box);
                  pendingSegs.push([box.x0, box.y0, box.x1, box.y0]);
                  pendingSegs.push([box.x1, box.y0, box.x1, box.y1]);
                  pendingSegs.push([box.x1, box.y1, box.x0, box.y1]);
                  pendingSegs.push([box.x0, box.y1, box.x0, box.y0]);
                }
              }
            }
          } else if (fn === 20 || fn === 21 || fn === 22 || fn === 23 || fn === 24 || fn === 25 || fn === 26 || fn === 27) {
            const isStroke = fn === 20 || fn === 21 || fn === 24 || fn === 25 || fn === 26 || fn === 27;
            const isFill = fn === 22 || fn === 23 || fn === 24 || fn === 25 || fn === 26 || fn === 27;
            if (isFill && fillHex !== 'FFFFFF') {
              for (const pr of pendingRects) {
                const clipped = intersectClip(pr, activeClip);
                if (clipped.x1 - clipped.x0 >= 12 && clipped.y1 - clipped.y0 >= 8) {
                  filledRects.push({ ...clipped, hex: fillHex });
                }
              }
            }
            if (isStroke) {
              flushSegments(pendingSegs);
            }
            pendingRects = [];
            pendingSegs = [];
          } else if (fn === 74) {
            stack.push({ ctm: [...ctm], clip: { ...activeClip }, fillHex });
            if (isArrayLike(args[0]) && (args[0] as ArrayLike<number>).length >= 6) {
              const fm = args[0] as ArrayLike<number>;
              ctm = multiplyMatrix(ctm, [fm[0], fm[1], fm[2], fm[3], fm[4], fm[5]]);
            }
            if (isArrayLike(args[1]) && (args[1] as ArrayLike<number>).length >= 4) {
              const bbox = args[1] as ArrayLike<number>;
              const formBox = transformUserBox(bbox[0], bbox[1], bbox[2], bbox[3], multiplyMatrix(vpMatrix, ctm));
              activeClip = intersectClip(activeClip, formBox);
            }
          } else if (fn === 75) {
            const popped = stack.pop();
            ctm = popped ? popped.ctm : [1, 0, 0, 1, 0, 0];
            activeClip = popped ? popped.clip : { x0: 0, y0: 0, x1: viewport.width, y1: viewport.height };
            fillHex = popped ? popped.fillHex : 'FFFFFF';
            pendingClip = false;
          } else if ((fn === 85 || fn === 86) && extractedImages.length < 24) {
            const fullMatrix = multiplyMatrix(vpMatrix, ctm);
            const rawBox = transformUserBox(0, 0, 1, 1, fullMatrix);
            const centerX = (rawBox.x0 + rawBox.x1) / 2;
            const centerY = (rawBox.y0 + rawBox.y1) / 2;
            if (
              activeClip.x1 <= activeClip.x0 ||
              activeClip.y1 <= activeClip.y0 ||
              centerX < activeClip.x0 ||
              centerX > activeClip.x1 ||
              centerY < activeClip.y0 ||
              centerY > activeClip.y1
            ) {
              continue;
            }
            const clipped = intersectClip(rawBox, activeClip);
            const boxW = clipped.x1 - clipped.x0;
            const boxH = clipped.y1 - clipped.y0;
            if (boxW < 14 || boxH < 14) continue;

            const boxKey = `${Math.round(clipped.x0)}:${Math.round(clipped.y0)}:${Math.round(boxW)}:${Math.round(boxH)}`;
            if (seenImageBoxes.has(boxKey)) continue;

            let imgObj: unknown | null = null;
            if (fn === 85 && typeof args[0] === 'string') {
              const imgKey = args[0];
              const primaryStore = imgKey.startsWith('g_') ? page.commonObjs : page.objs;
              const secondaryStore = imgKey.startsWith('g_') ? page.objs : page.commonObjs;
              imgObj =
                (await resolvePdfImageObject(primaryStore, imgKey)) ??
                (await resolvePdfImageObject(secondaryStore, imgKey));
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
                left: Math.round(clipped.x0 * 10) / 10,
                top: Math.round(clipped.y0 * 10) / 10,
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

    const rawRuns: PositionedTextRun[] = [];
    for (const raw of textContent.items) {
      const item = raw as PdfTextItemLike;
      if (typeof item.str !== 'string' || !item.str) continue;
      const tr = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 48, viewport.height - 48];
      const fontSize = Math.max(6, Math.hypot(tr[0] || 0, tr[1] || 0) || Math.hypot(tr[2] || 0, tr[3] || 0) || 11);
      const x = tr[4] ?? 48;
      const baselineY = tr[5] ?? 0;
      const top = Math.max(0, viewport.height - baselineY - fontSize * 0.8);
      if (x < -4 || x > viewport.width + 4 || top < -4 || top > viewport.height + 4) continue;
      const width = typeof item.width === 'number' && item.width > 0 ? item.width : item.str.length * fontSize * 0.52;
      const height = typeof item.height === 'number' && item.height > 0 ? item.height : fontSize * 1.15;
      const flags = inferFontFlags(item.fontName || '', textContent.styles, page.commonObjs);

      rawRuns.push({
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

    // Sort top-to-bottom, then left-to-right, and deduplicate faux-bold overlapping text runs
    rawRuns.sort((a, b) => {
      const dy = a.top - b.top;
      if (Math.abs(dy) > Math.max(3, Math.min(a.fontSize, b.fontSize) * 0.45)) {
        return dy;
      }
      return a.x - b.x;
    });

    const runs: PositionedTextRun[] = [];
    for (const r of rawRuns) {
      const trimmed = r.text.trim();
      const dup = runs.slice(-16).find(
        (prev) =>
          Math.abs(prev.top - r.top) <= 2.8 &&
          Math.abs(prev.x - r.x) <= 2.8 &&
          Math.abs(prev.fontSize - r.fontSize) <= 1.8 &&
          prev.text.trim() === trimmed
      );
      if (dup) {
        dup.isBold = true;
      } else {
        runs.push(r);
      }
    }

    // Compute median body font size
    const sizeSamples = runs.filter((r) => r.text.trim().length > 0).map((r) => r.fontSize).sort((a, b) => a - b);
    const medianFontSize = sizeSamples.length > 0 ? sizeSamples[Math.floor(sizeSamples.length / 2)] : 11;

    // Detect bordered grid tables cleanly from visible stroked horizontal & vertical border segments
    interface BorderedGridTable {
      xs: number[];
      ys: number[];
      top: number;
      bottom: number;
      left: number;
      right: number;
    }
    const borderedGrids: BorderedGridTable[] = [];
    if (hSegs.length >= 3 && vSegs.length >= 3) {
      const clusterCoords = (vals: number[], tol = 4): number[] => {
        if (vals.length === 0) return [];
        const sorted = [...vals].sort((a, b) => a - b);
        const groups: number[][] = [[sorted[0]]];
        for (let k = 1; k < sorted.length; k++) {
          if (sorted[k] - groups[groups.length - 1][groups[groups.length - 1].length - 1] <= tol) {
            groups[groups.length - 1].push(sorted[k]);
          } else {
            groups.push([sorted[k]]);
          }
        }
        return groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
      };

      // Group touching horizontal segments by Y-span continuity with vertical segments
      const sortedV = [...vSegs].sort((a, b) => a.y0 - b.y0);
      const yBands: Array<{ y0: number; y1: number; x0: number; x1: number }> = [];
      for (const vs of sortedV) {
        const band = yBands.find((b) => vs.y0 <= b.y1 + 6 && vs.y1 >= b.y0 - 6);
        if (band) {
          band.y0 = Math.min(band.y0, vs.y0);
          band.y1 = Math.max(band.y1, vs.y1);
          band.x0 = Math.min(band.x0, vs.x0);
          band.x1 = Math.max(band.x1, vs.x1);
        } else {
          yBands.push({ y0: vs.y0, y1: vs.y1, x0: vs.x0, x1: vs.x1 });
        }
      }

      for (const band of yBands) {
        const bandH = hSegs.filter((h) => h.y0 >= band.y0 - 4 && h.y0 <= band.y1 + 4 && h.x1 - h.x0 > 80);
        const bandV = vSegs.filter((v) => v.y1 >= band.y0 - 4 && v.y0 <= band.y1 + 4);
        const ys = clusterCoords(bandH.map((h) => h.y0), 4);
        const xs = clusterCoords(bandV.map((v) => v.x0), 4);
        if (xs.length >= 3 && ys.length >= 3) {
          borderedGrids.push({
            xs,
            ys,
            top: ys[0],
            bottom: ys[ys.length - 1],
            left: xs[0],
            right: xs[xs.length - 1],
          });
        }
      }
    }

    // Separate runs & images inside bordered tables vs non-table flow content
    const consumedRunIdx = new Set<number>();
    const consumedImgIdx = new Set<number>();
    const blocks: LayoutBlock[] = [];

    for (const grid of borderedGrids) {
      const nRows = grid.ys.length - 1;
      const nCols = grid.xs.length - 1;
      const cellRows: TableCellBlock[][] = [];

      for (let r = 0; r < nRows; r++) {
        const ry0 = grid.ys[r];
        const ry1 = grid.ys[r + 1];
        const rowCells: TableCellBlock[] = [];

        for (let c = 0; c < nCols; c++) {
          const cx0 = grid.xs[c];
          const cx1 = grid.xs[c + 1];
          const cMidX = (cx0 + cx1) / 2;
          const cMidY = (ry0 + ry1) / 2;

          // Match text runs inside this cell
          const cellRuns: PositionedTextRun[] = [];
          runs.forEach((run, idxR) => {
            const rxMid = run.x + Math.min(run.width, 16) * 0.5;
            const ryMid = run.top + run.height * 0.5;
            if (rxMid >= cx0 - 3 && rxMid <= cx1 + 3 && ryMid >= ry0 - 3 && ryMid <= ry1 + 3) {
              cellRuns.push(run);
              consumedRunIdx.add(idxR);
            }
          });

          // Match visible images inside this cell
          const cellImgs: Array<Extract<LayoutBlock, { kind: 'image' }>> = [];
          extractedImages.forEach((im, idxI) => {
            const icx = im.left + im.width * 0.5;
            const icy = im.top + im.height * 0.5;
            if (icx >= cx0 - 2 && icx <= cx1 + 2 && icy >= ry0 - 2 && icy <= ry1 + 2) {
              cellImgs.push(im);
              consumedImgIdx.add(idxI);
            }
          });

          // Group cell runs into clean wrapped lines
          cellRuns.sort((a, b) => (Math.abs(a.top - b.top) <= 4 ? a.x - b.x : a.top - b.top));
          const cLines: LayoutLine[] = [];
          for (const cr of cellRuns) {
            const target = cLines.find((l) => Math.abs(l.top - cr.top) <= Math.max(3.5, cr.fontSize * 0.45));
            if (target) {
              target.runs.push(cr);
            } else {
              cLines.push({ top: cr.top, left: cr.x, right: cr.x + cr.width, fontSize: cr.fontSize, runs: [cr], text: '' });
            }
          }
          const cellText = cLines
            .map((cl) => {
              cl.runs.sort((a, b) => a.x - b.x);
              return cl.runs.map((z) => z.text.trim()).filter(Boolean).join(' ');
            })
            .filter(Boolean)
            .join(' ');

          // Sample filled rect background color containing cell center
          const matchingFill = [...filledRects]
            .reverse()
            .find((fr) => cMidX >= fr.x0 && cMidX <= fr.x1 && cMidY >= fr.y0 && cMidY <= fr.y1);
          const bgHex = matchingFill?.hex;
          const isDarkBg = (() => {
            if (!bgHex || bgHex.length !== 6) return false;
            const rr = parseInt(bgHex.slice(0, 2), 16);
            const gg = parseInt(bgHex.slice(2, 4), 16);
            const bb = parseInt(bgHex.slice(4, 6), 16);
            return 0.2126 * rr + 0.7152 * gg + 0.0722 * bb < 100;
          })();

          const isNum = NUMERIC_PATTERN.test(cellText.trim());
          rowCells.push({
            text: cellText.trim(),
            isBold: cellRuns.some((cr) => cr.isBold) || r === 0,
            isNumeric: isNum,
            align: isNum ? 'right' : 'left',
            bgColorHex: bgHex,
            textColorHex: isDarkBg ? 'FFFFFF' : undefined,
            images: cellImgs.length > 0 ? cellImgs : undefined,
          });
        }
        cellRows.push(rowCells);
      }

      if (cellRows.length >= 2) {
        const colWidths = Array.from({ length: nCols }, (_, ci) => Math.max(24, grid.xs[ci + 1] - grid.xs[ci]));
        const sumW = colWidths.reduce((a, b) => a + b, 0) || 1;
        blocks.push({
          kind: 'table',
          headers: cellRows[0].map((c, ci) => c.text || `Column ${ci + 1}`),
          headerCells: cellRows[0],
          rows: cellRows.slice(1),
          colWidthsRatio: colWidths.map((w) => w / sumW),
          top: grid.top,
          left: grid.left,
          width: Math.max(120, grid.right - grid.left),
          hasBorderLines: true,
        });
      }
    }

    const flowRuns = runs.filter((_, idxR) => !consumedRunIdx.has(idxR));
    const flowImages = extractedImages.filter((_, idxI) => !consumedImgIdx.has(idxI));

    // Cluster flow runs into horizontal visual lines
    const rawLines: LayoutLine[] = [];
    for (const run of flowRuns) {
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
          if (gap > Math.max(12, r.fontSize * 1.6)) {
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

    // Reconstruct non-table blocks (detecting borderless tables, headings, reflowed list items, and paragraphs)
    let idx = 0;
    while (idx < nonEmptyLines.length) {
      let tableEnd = idx;
      while (tableEnd < nonEmptyLines.length) {
        const line = nonEmptyLines[tableEnd];
        if (parseBulletPrefix(line.text).bullet) break;
        const hasMultiSeg = (() => {
          if (line.text.includes('|')) return true;
          const nonSpaceRuns = line.runs.filter((r) => r.text.trim().length > 0);
          let gaps = 0;
          for (let r = 1; r < nonSpaceRuns.length; r++) {
            const prev = nonSpaceRuns[r - 1];
            const cur = nonSpaceRuns[r];
            if (cur.x - (prev.x + prev.width) > Math.max(10, cur.fontSize * 1.6)) {
              gaps++;
            }
          }
          return gaps >= 1;
        })();

        const gapFromPrev = tableEnd > idx ? line.top - nonEmptyLines[tableEnd - 1].top : 0;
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
            headerCells: mappedRows[0],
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
        const bulletLines: LayoutLine[] = [{ ...line, text: body }];
        let bj = idx + 1;
        while (bj < nonEmptyLines.length) {
          const prevB = nonEmptyLines[bj - 1];
          const nextB = nonEmptyLines[bj];
          if (parseBulletPrefix(nextB.text).bullet) break;
          if (nextB.top - prevB.top > Math.max(20, prevB.fontSize * 1.75)) break;
          if (nextB.left < line.left - 8) break;
          bulletLines.push(nextB);
          bj++;
        }
        const mergedText = bulletLines.map((bl) => bl.text).join(' ');
        blocks.push({
          kind: 'paragraph',
          runs: [{ text: mergedText, isBold: false, isItalic: false, fontSize: line.fontSize }],
          text: mergedText,
          fontSize: line.fontSize,
          top: line.top,
          left: line.left,
          width: Math.max(40, Math.max(...bulletLines.map((b) => b.right)) - line.left),
          align: 'left',
          bullet,
          indentPt: Math.max(12, Math.round(line.left - 28)),
        });
        idx = bj;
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

    if (flowImages.length > 0) {
      blocks.push(...flowImages);
    }
    blocks.sort((a, b) => a.top - b.top);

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
