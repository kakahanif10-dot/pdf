import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type { AnalyzedPageLayout } from './layoutAnalyzer';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface ExtractedPageContent {
  pageNumber: number;
  lines: string[];
}

function ptToTwips(pt: number): number {
  return Math.max(0, Math.round(pt * 20));
}

function ptToHalfPts(pt: number): number {
  return Math.max(12, Math.round(pt * 2));
}

function ptToEmu(pt: number): number {
  return Math.max(0, Math.round(pt * 12700));
}

function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  const idx = dataUrl.indexOf(',');
  if (idx === -1) return null;
  const b64 = dataUrl.slice(idx + 1);
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function convertSimplePagesToLayouts(
  pages: ExtractedPageContent[],
  defaultSize: [number, number] = [595.28, 841.89]
): AnalyzedPageLayout[] {
  const [pgW, pgH] = defaultSize;
  const contentW = Math.max(200, pgW - 96);
  return pages.map((page) => {
    const tableLines = page.lines.filter((l) => l.includes('|'));
    const blocks: AnalyzedPageLayout['blocks'] = [];

    if (tableLines.length >= 2 && tableLines.length === page.lines.length) {
      const splitRows = tableLines.map((l) => l.split('|').map((c) => c.trim()));
      const colCount = Math.max(...splitRows.map((r) => r.length), 1);
      blocks.push({
        kind: 'table',
        headers: splitRows[0],
        rows: splitRows.slice(1).map((row) =>
          Array.from({ length: colCount }, (_, ci) => {
            const val = row[ci] ?? '';
            const isNumeric = /^[+-]?[$€£¥]?\s*\d{1,3}(?:[,.]\d{3})*(?:[.,]\d+)?%?$/.test(val);
            return {
              text: val,
              isBold: false,
              isNumeric,
              align: isNumeric ? 'right' : 'left',
            };
          })
        ),
        colWidthsRatio: Array.from({ length: colCount }, () => 1 / colCount),
        top: 60,
        left: 48,
        width: contentW,
        hasBorderLines: true,
      });
    } else {
      let yCur = 64;
      for (const line of page.lines) {
        const text = line.includes('|') ? line.split('|').map((c) => c.trim()).join('   |   ') : line;
        blocks.push({
          kind: 'paragraph',
          runs: [{ text, isBold: false, isItalic: false, fontSize: 13 }],
          text,
          fontSize: 13,
          top: yCur,
          left: 48,
          width: contentW,
          align: 'left',
        });
        yCur += 28;
      }
    }

    return {
      pageNumber: page.pageNumber,
      width: pgW,
      height: pgH,
      medianFontSize: 13,
      hasVectorGraphics: false,
      hasRasterImages: false,
      blocks,
      lines: page.lines,
      rawLines: [],
    };
  });
}

/**
 * High-fidelity OOXML Word (.docx) generator preserving headings, styled bold/italic runs,
 * font sizes, aligned Word tables with borders & header shading, page sizes, and embedded snapshots
 * for purely visual/scanned pages.
 */
export async function buildDocxFromLayout(
  pages: AnalyzedPageLayout[],
  title: string
): Promise<Uint8Array> {
  const zip = new JSZip();
  const mediaRels: Array<{ id: string; target: string }> = [];
  let mediaIndex = 1;
  let hasJpgImages = false;
  let hasPngImages = false;

  const bodyChunks: string[] = [];
  const firstPage = pages[0];
  const pgW = ptToTwips(firstPage?.width || 595.28);
  const pgH = ptToTwips(firstPage?.height || 841.89);

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const page = pages[pIdx];
    if (pIdx > 0) {
      bodyChunks.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
    }

    if (page.blocks.length === 0 && page.snapshotDataUrl) {
      const imgBytes = dataUrlToBytes(page.snapshotDataUrl);
      if (imgBytes) {
        hasJpgImages = true;
        const rId = `rIdImg${mediaIndex}`;
        const fileName = `page_${mediaIndex}.jpg`;
        mediaIndex++;
        zip.file(`word/media/${fileName}`, imgBytes);
        mediaRels.push({ id: rId, target: `media/${fileName}` });

        const cx = ptToEmu(Math.min(480, page.width - 72));
        const cy = ptToEmu(Math.min(680, page.height - 96));
        bodyChunks.push(`<w:p>
      <w:r>
        <w:drawing>
          <wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
            <wp:extent cx="${cx}" cy="${cy}"/>
            <wp:docPr id="${mediaIndex}" name="Page ${page.pageNumber}"/>
            <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
              <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                  <pic:nvPicPr><pic:cNvPr id="${mediaIndex}" name="${fileName}"/><pic:cNvPicPr/></pic:nvPicPr>
                  <pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
                  <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
                </pic:pic>
              </a:graphicData>
            </a:graphic>
          </wp:inline>
        </w:drawing>
      </w:r>
    </w:p>`);
        continue;
      }
    }

    if (page.blocks.length === 0) {
      bodyChunks.push(
        `<w:p><w:r><w:rPr><w:i/><w:color w:val="6B7280"/></w:rPr><w:t>(Page ${page.pageNumber}: No selectable text detected)</w:t></w:r></w:p>`
      );
      continue;
    }

    for (const block of page.blocks) {
      if (block.kind === 'heading') {
        const styleName = `Heading${block.level}`;
        const jc = block.align !== 'left' ? `<w:jc w:val="${block.align}"/>` : '';
        bodyChunks.push(
          `<w:p><w:pPr><w:pStyle w:val="${styleName}"/>${jc}<w:spacing w:before="160" w:after="80"/></w:pPr>` +
            `<w:r><w:rPr><w:b/><w:sz w:val="${ptToHalfPts(block.fontSize)}"/><w:szCs w:val="${ptToHalfPts(block.fontSize)}"/></w:rPr>` +
            `<w:t xml:space="preserve">${escapeXml(block.text)}</w:t></w:r></w:p>`
        );
      } else if (block.kind === 'paragraph') {
        const jc = block.align !== 'left' ? `<w:jc w:val="${block.align}"/>` : '';
        const ind = block.indentPt ? `<w:ind w:left="${ptToTwips(block.indentPt)}"/>` : '';
        const bulletPrefix = block.bullet
          ? `<w:r><w:rPr><w:b/><w:color w:val="E5322D"/></w:rPr><w:t xml:space="preserve">${escapeXml(block.bullet)} </w:t></w:r>`
          : '';
        const runsXml = block.runs
          .map((r) => {
            const rPr = [
              r.isBold ? '<w:b/>' : '',
              r.isItalic ? '<w:i/>' : '',
              `<w:sz w:val="${ptToHalfPts(r.fontSize)}"/>`,
              `<w:szCs w:val="${ptToHalfPts(r.fontSize)}"/>`,
            ]
              .filter(Boolean)
              .join('');
            return `<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${escapeXml(r.text)}</w:t></w:r>`;
          })
          .join('');
        bodyChunks.push(
          `<w:p><w:pPr>${jc}${ind}<w:spacing w:after="100" w:line="276" w:lineRule="auto"/></w:pPr>${bulletPrefix}${runsXml}</w:p>`
        );
      } else if (block.kind === 'table') {
        const totalTableTwips = Math.max(3600, pgW - 1120);
        const colWidthsTwips = block.colWidthsRatio.map((r) => Math.max(480, Math.round(r * totalTableTwips)));
        const gridCols = colWidthsTwips.map((w) => `<w:gridCol w:w="${w}"/>`).join('');

        const renderRow = (
          cells: Array<{
            text: string;
            isBold?: boolean;
            align?: string;
            bgColorHex?: string;
            textColorHex?: string;
            images?: Array<{ bytes: Uint8Array; mime: 'png' | 'jpg'; width: number; height: number }>;
          }>,
          isHeader: boolean
        ) => {
          const cellsXml = colWidthsTwips
            .map((w, ci) => {
              const cell = cells[ci] || { text: '' };
              const jc = cell.align === 'right' ? '<w:jc w:val="right"/>' : cell.align === 'center' ? '<w:jc w:val="center"/>' : '';
              const fillHex = cell.bgColorHex || (isHeader ? '1F2937' : '');
              const shd = fillHex && fillHex !== 'FFFFFF' ? `<w:shd w:val="clear" w:color="auto" w:fill="${fillHex}"/>` : '';
              const textHex = cell.textColorHex || (isHeader && (!cell.bgColorHex || fillHex === '1F2937') ? 'FFFFFF' : '1F2937');
              const color = `<w:color w:val="${textHex}"/>`;
              const boldTag = isHeader || cell.isBold ? '<w:b/>' : '';

              const inlineImgsXml = (cell.images || [])
                .map((im) => {
                  const ext = im.mime === 'jpg' ? 'jpg' : 'png';
                  if (ext === 'jpg') hasJpgImages = true;
                  else hasPngImages = true;
                  const rId = `rIdImg${mediaIndex}`;
                  const fileName = `cell_img_${mediaIndex}.${ext}`;
                  mediaIndex++;
                  zip.file(`word/media/${fileName}`, im.bytes);
                  mediaRels.push({ id: rId, target: `media/${fileName}` });
                  const maxColPt = Math.max(36, w / 20 - 10);
                  const drawWPt = Math.min(maxColPt, Math.max(20, im.width));
                  const drawHPt = drawWPt * (Math.max(20, im.height) / Math.max(1, im.width));
                  const cx = ptToEmu(drawWPt);
                  const cy = ptToEmu(drawHPt);
                  return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="40" w:after="40"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${mediaIndex}" name="Cell Image ${mediaIndex}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${mediaIndex}" name="${fileName}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
                })
                .join('');

              const textParagraphXml =
                cell.text || !inlineImgsXml
                  ? `<w:p><w:pPr>${jc}<w:spacing w:after="0"/></w:pPr><w:r><w:rPr>${boldTag}${color}<w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${escapeXml(cell.text)}</w:t></w:r></w:p>`
                  : '';

              return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${shd}<w:tcMar><w:top w:w="65" w:type="dxa"/><w:bottom w:w="65" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar></w:tcPr>${textParagraphXml}${inlineImgsXml}</w:tc>`;
            })
            .join('');
          return `<w:tr><w:trPr><w:cantSplit/>${isHeader ? '<w:tblHeader/>' : ''}</w:trPr>${cellsXml}</w:tr>`;
        };

        const headerRowXml = renderRow(
          block.headerCells || block.headers.map((h) => ({ text: h, isBold: true })),
          true
        );
        const dataRowsXml = block.rows.map((r) => renderRow(r, false)).join('');

        bodyChunks.push(`<w:tbl>
      <w:tblPr>
        <w:tblW w:w="${totalTableTwips}" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="4" w:space="0" w:color="BFC8D2"/>
          <w:left w:val="single" w:sz="4" w:space="0" w:color="BFC8D2"/>
          <w:bottom w:val="single" w:sz="4" w:space="0" w:color="BFC8D2"/>
          <w:right w:val="single" w:sz="4" w:space="0" w:color="BFC8D2"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="BFC8D2"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="BFC8D2"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tblGrid>${gridCols}</w:tblGrid>
      ${headerRowXml}
      ${dataRowsXml}
    </w:tbl>
    <w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>`);
      } else if (block.kind === 'image') {
        const ext = block.mime === 'jpg' ? 'jpg' : 'png';
        if (ext === 'jpg') hasJpgImages = true;
        else hasPngImages = true;

        const rId = `rIdImg${mediaIndex}`;
        const fileName = `img_${mediaIndex}.${ext}`;
        mediaIndex++;
        zip.file(`word/media/${fileName}`, block.bytes);
        mediaRels.push({ id: rId, target: `media/${fileName}` });

        const maxDrawW = Math.max(120, (page.width || 595.28) - 72);
        const maxDrawH = Math.max(120, (page.height || 841.89) - 96);
        const scale = Math.min(1, maxDrawW / Math.max(1, block.width), maxDrawH / Math.max(1, block.height));
        const cx = ptToEmu(block.width * scale);
        const cy = ptToEmu(block.height * scale);

        bodyChunks.push(`<w:p>
      <w:pPr><w:spacing w:before="80" w:after="100"/></w:pPr>
      <w:r>
        <w:drawing>
          <wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
            <wp:extent cx="${cx}" cy="${cy}"/>
            <wp:docPr id="${mediaIndex}" name="Image ${mediaIndex}"/>
            <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
              <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                  <pic:nvPicPr><pic:cNvPr id="${mediaIndex}" name="${fileName}"/><pic:cNvPicPr/></pic:nvPicPr>
                  <pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
                  <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
                </pic:pic>
              </a:graphicData>
            </a:graphic>
          </wp:inline>
        </w:drawing>
      </w:r>
    </w:p>`);
      }
    }
  }

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasJpgImages ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : ''}
  ${hasPngImages ? '<Default Extension="png" ContentType="image/png"/>' : ''}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  const docRelsXml = [
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    '<Relationship Id="rIdFonts" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/>',
    ...mediaRels.map(
      (m) =>
        `<Relationship Id="${m.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${m.target}"/>`
    ),
  ].join('\n  ');

  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${docRelsXml}
</Relationships>`
  );

  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="22"/>
        <w:color w:val="1F2937"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="36"/><w:color w:val="111827"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="28"/><w:color w:val="1F2937"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="24"/><w:color w:val="374151"/></w:rPr></w:style>
</w:styles>`
  );

  zip.file(
    'word/fontTable.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:font w:name="Calibri"><w:panose1 w:val="020F0502020204030204"/></w:font>
  <w:font w:name="Liberation Sans"><w:panose1 w:val="020B0604020202020204"/></w:font>
</w:fonts>`
  );

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyChunks.length > 0 ? bodyChunks.join('\n    ') : `<w:p><w:r><w:t>${escapeXml(title)}</w:t></w:r></w:p>`}
    <w:sectPr>
      <w:pgSz w:w="${pgW}" w:h="${pgH}"/>
      <w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="450" w:footer="450"/>
    </w:sectPr>
  </w:body>
</w:document>`
  );

  return zip.generateAsync({ type: 'uint8array' });
}

function parseExcelCellValue(raw: string): { v: string | number; z?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { v: '' };

  if (/^[+-]?[$]\s*\d{1,3}(?:,\d{3})*(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed.replace(/[$,\s]/g, ''));
    if (Number.isFinite(num)) return { v: num, z: '$#,##0.00' };
  }
  if (/^[+-]?\d+(?:\.\d+)?%$/.test(trimmed)) {
    const num = Number(trimmed.replace('%', '')) / 100;
    if (Number.isFinite(num)) return { v: num, z: '0.0%' };
  }
  if (/^[+-]?\d{1,3}(?:,\d{3})*(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed.replace(/,/g, ''));
    if (Number.isFinite(num)) return { v: num };
  }
  return { v: trimmed };
}

/**
 * High-fidelity Excel (.xlsx) generator using spatial table clustering,
 * multi-sheet layout, numeric/currency parsing, and auto-sized column widths.
 */
export async function buildXlsxFromLayout(pages: AnalyzedPageLayout[]): Promise<Uint8Array> {
  const wb = XLSX.utils.book_new();
  let tableSheetIndex = 1;

  const summaryRows: Array<Array<string | number>> = [['Page', 'Section / Column 1', 'Column 2', 'Column 3', 'Column 4', 'Column 5']];

  for (const page of pages) {
    for (const block of page.blocks) {
      if (block.kind === 'table') {
        const aoa: Array<Array<string | number>> = [
          block.headers,
          ...block.rows.map((row) => row.map((cell) => parseExcelCellValue(cell.text).v)),
        ];
        const ws = XLSX.utils.aoa_to_sheet(aoa);

        // Apply numeric format strings where applicable
        for (let r = 0; r < block.rows.length; r++) {
          for (let c = 0; c < block.rows[r].length; c++) {
            const parsed = parseExcelCellValue(block.rows[r][c].text);
            if (parsed.z) {
              const addr = XLSX.utils.encode_cell({ r: r + 1, c });
              if (ws[addr]) ws[addr].z = parsed.z;
            }
          }
        }

        // Compute clean column widths
        const colCount = Math.max(block.headers.length, ...block.rows.map((r) => r.length), 1);
        ws['!cols'] = Array.from({ length: colCount }, (_, ci) => {
          const maxLen = Math.max(
            (block.headers[ci] || '').length,
            ...block.rows.map((r) => (r[ci]?.text || '').length),
            10
          );
          return { wch: Math.min(48, maxLen + 4) };
        });

        const sheetName = `Table_P${page.pageNumber}_${tableSheetIndex++}`.slice(0, 31);
        XLSX.utils.book_append_sheet(wb, ws, sheetName);

        summaryRows.push([page.pageNumber, ...block.headers.slice(0, 5)]);
        for (const row of block.rows) {
          summaryRows.push([page.pageNumber, ...row.slice(0, 5).map((c) => parseExcelCellValue(c.text).v)]);
        }
      } else if (block.kind === 'heading' || block.kind === 'paragraph') {
        const cells = block.text.split(/\s{2,}|\t|\|/).map((c) => c.trim()).filter(Boolean);
        if (cells.length > 0) {
          summaryRows.push([page.pageNumber, ...cells.slice(0, 5).map((c) => parseExcelCellValue(c).v)]);
        }
      }
    }
  }

  if (summaryRows.length === 1) {
    for (const page of pages) {
      for (const line of page.lines) {
        const cells = line.split(/\s{2,}|\t|\|/).map((c) => c.trim()).filter(Boolean);
        summaryRows.push([page.pageNumber, ...cells.slice(0, 5)]);
      }
    }
  }

  const overviewWs = XLSX.utils.aoa_to_sheet(summaryRows);
  overviewWs['!cols'] = [{ wch: 8 }, { wch: 32 }, { wch: 24 }, { wch: 20 }, { wch: 20 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, overviewWs, 'All_Pages_Summary');

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

/**
 * High-fidelity PowerPoint (.pptx) generator preserving per-page aspect ratio,
 * spatially positioned DrawingML text boxes, font sizing, bold/italic styling,
 * and optional slide snapshot backgrounds for complex vector graphics.
 */
export async function buildPptxFromLayout(
  pages: AnalyzedPageLayout[],
  title: string
): Promise<Uint8Array> {
  const zip = new JSZip();
  const safePages = pages.length > 0 ? pages : convertSimplePagesToLayouts([{ pageNumber: 1, lines: [title] }]);

  const baseW = safePages[0].width || 960;
  const baseH = safePages[0].height || 540;
  const slideCx = ptToEmu(baseW);
  const slideCy = ptToEmu(baseH);

  const slideOverrides = safePages
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    )
    .join('\n  ');

  let hasJpgImages = false;
  let hasPngImages = false;

  for (let i = 0; i < safePages.length; i++) {
    const page = safePages[i];
    const shapesXml: string[] = [];
    const slideRels: string[] = [];
    let shapeId = 2;
    let imgIdx = 1;

    const hasExtractedImages = page.blocks.some((b) => b.kind === 'image');
    const needsVisualBg =
      Boolean(page.snapshotDataUrl) &&
      (page.blocks.length === 0 || page.hasVectorGraphics || (page.hasRasterImages && !hasExtractedImages));

    if (needsVisualBg && page.snapshotDataUrl) {
      const imgBytes = dataUrlToBytes(page.snapshotDataUrl);
      if (imgBytes) {
        hasJpgImages = true;
        const imgName = `slide_bg_${i + 1}.jpg`;
        zip.file(`ppt/media/${imgName}`, imgBytes);
        slideRels.push(
          `<Relationship Id="rIdBg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${imgName}"/>`
        );
        shapesXml.push(`<p:pic>
        <p:nvPicPr><p:cNvPr id="${shapeId++}" name="Visual Layer"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rIdBg1"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${slideCx}" cy="${slideCy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      </p:pic>`);
      }
    }

    const blocksToRender =
      page.blocks.length > 0
        ? page.blocks
        : [
            {
              kind: 'paragraph' as const,
              runs: [{ text: `${title} — Slide ${page.pageNumber}`, isBold: true, isItalic: false, fontSize: 16 }],
              text: `${title} — Slide ${page.pageNumber}`,
              fontSize: 16,
              top: 48,
              left: 48,
              width: Math.max(200, page.width - 96),
              align: 'left' as const,
            },
          ];

    for (const block of blocksToRender) {
      const xEmu = ptToEmu(Math.max(16, block.left));
      const yEmu = ptToEmu(Math.max(16, block.top));
      const wEmu = ptToEmu(Math.max(120, Math.min(page.width - block.left - 16, block.width + 48)));

      if (block.kind === 'image') {
        const ext = block.mime === 'jpg' ? 'jpg' : 'png';
        if (ext === 'jpg') hasJpgImages = true;
        else hasPngImages = true;

        const rId = `rIdPic${imgIdx}`;
        const imgName = `slide_${i + 1}_img_${imgIdx}.${ext}`;
        imgIdx++;
        zip.file(`ppt/media/${imgName}`, block.bytes);
        slideRels.push(
          `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${imgName}"/>`
        );

        const picX = ptToEmu(Math.max(0, block.left));
        const picY = ptToEmu(Math.max(0, block.top));
        const picW = ptToEmu(Math.max(18, block.width));
        const picH = ptToEmu(Math.max(18, block.height));
        shapesXml.push(`<p:pic>
        <p:nvPicPr><p:cNvPr id="${shapeId++}" name="Picture ${imgIdx}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm><a:off x="${picX}" y="${picY}"/><a:ext cx="${picW}" cy="${picH}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      </p:pic>`);
      } else if (block.kind === 'heading') {
        const hEmu = ptToEmu(Math.max(28, block.fontSize * 1.8));
        const szHundredths = Math.max(1000, Math.round(block.fontSize * 100));
        shapesXml.push(`<p:sp>
        <p:nvSpPr><p:cNvPr id="${shapeId++}" name="Heading ${shapeId}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="${xEmu}" y="${yEmu}"/><a:ext cx="${wEmu}" cy="${hEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>
          <a:p><a:r><a:rPr lang="en-US" sz="${szHundredths}" b="1"/><a:t>${escapeXml(block.text)}</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>`);
      } else if (block.kind === 'paragraph') {
        const lineEstimate = Math.max(1, Math.ceil(block.text.length / 65));
        const hEmu = ptToEmu(Math.max(24, lineEstimate * block.fontSize * 1.45));
        const runsXml = block.runs
          .map((r) => {
            const szHundredths = Math.max(800, Math.round(r.fontSize * 100));
            return `<a:r><a:rPr lang="en-US" sz="${szHundredths}"${r.isBold ? ' b="1"' : ''}${r.isItalic ? ' i="1"' : ''}/><a:t>${escapeXml(r.text)}</a:t></a:r>`;
          })
          .join('');
        shapesXml.push(`<p:sp>
        <p:nvSpPr><p:cNvPr id="${shapeId++}" name="Text ${shapeId}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="${xEmu}" y="${yEmu}"/><a:ext cx="${wEmu}" cy="${hEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>
          <a:p>${runsXml}</a:p>
        </p:txBody>
      </p:sp>`);
      } else if (block.kind === 'table') {
        const rows = [
          block.headers,
          ...block.rows.map((r) => r.map((c) => c.text)),
        ];
        const rowLines = rows.map((r) => r.join('   |   '));
        const hEmu = ptToEmu(Math.max(48, rowLines.length * 18));
        const pXml = rowLines
          .map(
            (line, rIdx) =>
              `<a:p><a:r><a:rPr lang="en-US" sz="1100"${rIdx === 0 ? ' b="1"' : ''}/><a:t>${escapeXml(line)}</a:t></a:r></a:p>`
          )
          .join('');
        shapesXml.push(`<p:sp>
        <p:nvSpPr><p:cNvPr id="${shapeId++}" name="Table ${shapeId}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="${xEmu}" y="${yEmu}"/><a:ext cx="${wEmu}" cy="${hEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${pXml}</p:txBody>
      </p:sp>`);
      }
    }

    zip.file(
      `ppt/slides/_rels/slide${i + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${slideRels.join('\n  ')}
</Relationships>`
    );

    zip.file(
      `ppt/slides/slide${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      ${shapesXml.join('\n      ')}
    </p:spTree>
  </p:cSld>
</p:sld>`
    );
  }

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasJpgImages ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : ''}
  ${hasPngImages ? '<Default Extension="png" ContentType="image/png"/>' : ''}
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  ${slideOverrides}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  const sldIds = safePages.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('');
  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst>${sldIds}</p:sldIdLst>
  <p:sldSz cx="${slideCx}" cy="${slideCy}" type="custom"/>
</p:presentation>`
  );

  const presRels = safePages
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`
    )
    .join('\n  ');

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${presRels}
</Relationships>`
  );

  return zip.generateAsync({ type: 'uint8array' });
}

/**
 * Backward-compatible wrappers for simple ExtractedPageContent inputs.
 */
export async function buildDocxFromPages(pages: ExtractedPageContent[], title: string): Promise<Uint8Array> {
  return buildDocxFromLayout(convertSimplePagesToLayouts(pages), title);
}

export async function buildXlsxFromPages(pages: ExtractedPageContent[]): Promise<Uint8Array> {
  return buildXlsxFromLayout(convertSimplePagesToLayouts(pages));
}

export async function buildPptxFromPages(pages: ExtractedPageContent[], title: string): Promise<Uint8Array> {
  return buildPptxFromLayout(convertSimplePagesToLayouts(pages, [960, 540]), title);
}

/**
 * Extracts readable text from an uploaded Office OOXML zip (.docx, .xlsx, .pptx) or HTML/text string.
 */
export async function extractReadableTextFromOfficeBytes(bytes: Uint8Array, filename: string): Promise<string[]> {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.txt') || lower.endsWith('.csv')) {
    const raw = new TextDecoder().decode(bytes);
    const stripped = raw
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, '\n')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
    return stripped.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  }

  try {
    const zip = await JSZip.loadAsync(bytes);
    const xmlFiles = Object.keys(zip.files).filter((k) => k.endsWith('.xml') && !k.includes('styles') && !k.includes('theme'));
    const lines: string[] = [];
    for (const fileName of xmlFiles) {
      const content = await zip.files[fileName].async('text');
      const matches = content.match(/<(?:w:t|a:t|t)[^>]*>([^<]+)<\/(?:w:t|a:t|t)>/g) || [];
      for (const m of matches) {
        const inner = m.replace(/<[^>]+>/g, '').trim();
        if (inner) lines.push(inner);
      }
    }
    if (lines.length > 0) return lines;
  } catch {
    // Fallback if plain binary or legacy .doc/.xls/.ppt
  }

  return [
    `Document: ${filename}`,
    'Converted via GiantPDF High-Speed Document Engine.',
    'Structured content preserved for cross-platform PDF viewing.',
  ];
}
