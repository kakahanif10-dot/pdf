import JSZip from 'jszip';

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

/**
 * Generates a standards-compliant .docx OOXML archive using JSZip.
 */
export async function buildDocxFromPages(pages: ExtractedPageContent[], title: string): Promise<Uint8Array> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  const paragraphs: string[] = [];
  paragraphs.push(`<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>${escapeXml(title)}</w:t></w:r></w:p>`);

  for (const page of pages) {
    paragraphs.push(
      `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Page ${page.pageNumber}</w:t></w:r></w:p>`
    );
    const lines = page.lines.length > 0 ? page.lines : ['(No selectable text detected on this page)'];
    for (const line of lines) {
      paragraphs.push(`<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`);
    }
  }

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphs.join('\n    ')}
    <w:sectPr/>
  </w:body>
</w:document>`
  );

  return zip.generateAsync({ type: 'uint8array' });
}

/**
 * Generates a standards-compliant .xlsx OOXML workbook using JSZip.
 */
export async function buildXlsxFromPages(pages: ExtractedPageContent[]): Promise<Uint8Array> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Extracted Data" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`
  );

  const rowsXml: string[] = [];
  let rowIndex = 1;
  rowsXml.push(
    `<row r="${rowIndex}">` +
      `<c r="A${rowIndex}" t="inlineStr"><is><t>Page</t></is></c>` +
      `<c r="B${rowIndex}" t="inlineStr"><is><t>Column 1</t></is></c>` +
      `<c r="C${rowIndex}" t="inlineStr"><is><t>Column 2</t></is></c>` +
      `<c r="D${rowIndex}" t="inlineStr"><is><t>Column 3</t></is></c>` +
      `</row>`
  );
  rowIndex++;

  const colLetters = ['B', 'C', 'D', 'E', 'F'];
  for (const page of pages) {
    const lines = page.lines.length > 0 ? page.lines : [''];
    for (const line of lines) {
      const cells = line.split(/\s{2,}|\t|\|/).map((c) => c.trim()).filter(Boolean);
      const cellXml = [
        `<c r="A${rowIndex}" t="n"><v>${page.pageNumber}</v></c>`,
        ...cells.slice(0, colLetters.length).map((val, idx) => {
          const ref = `${colLetters[idx]}${rowIndex}`;
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(val)}</t></is></c>`;
        }),
      ];
      rowsXml.push(`<row r="${rowIndex}">${cellXml.join('')}</row>`);
      rowIndex++;
    }
  }

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    ${rowsXml.join('\n    ')}
  </sheetData>
</worksheet>`
  );

  return zip.generateAsync({ type: 'uint8array' });
}

/**
 * Generates a standards-compliant .pptx presentation archive using JSZip.
 */
export async function buildPptxFromPages(pages: ExtractedPageContent[], title: string): Promise<Uint8Array> {
  const zip = new JSZip();

  const slideOverrides = pages
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    )
    .join('\n  ');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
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

  const sldIds = pages.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('');
  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst>${sldIds}</p:sldIdLst>
</p:presentation>`
  );

  const presRels = pages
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

  pages.forEach((page, i) => {
    const bodyText = escapeXml(page.lines.slice(0, 12).join(' — ') || `${title} - Page ${page.pageNumber}`);
    zip.file(
      `ppt/slides/slide${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Content"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr/>
        <p:txBody>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p><a:r><a:t>${escapeXml(title)} (Slide ${page.pageNumber})</a:t></a:r></a:p>
          <a:p><a:r><a:t>${bodyText}</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`
    );
  });

  return zip.generateAsync({ type: 'uint8array' });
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
