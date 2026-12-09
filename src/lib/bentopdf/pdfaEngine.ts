import { PDFArray, PDFName, PDFString } from 'pdf-lib';
import { compressWithBentoHyper } from './hyperCompressEngine';
import { loadPdfDocumentWithBento } from './qpdfEngine';

async function loadSrgbIccBytes(): Promise<Uint8Array | null> {
  try {
    if (typeof window === 'undefined') {
      const fs = await import(/* @vite-ignore */ 'node:fs');
      const path = await import(/* @vite-ignore */ 'node:path');
      const iccPath = path.resolve(process.cwd(), 'public/sRGB_IEC61966-2-1_no_black_scaling.icc');
      if (fs.existsSync(iccPath)) {
        return new Uint8Array(fs.readFileSync(iccPath));
      }
      return null;
    }
    const resp = await fetch('/sRGB_IEC61966-2-1_no_black_scaling.icc');
    if (!resp.ok) return null;
    return new Uint8Array(await resp.arrayBuffer());
  } catch {
    return null;
  }
}

/**
 * BentoPDF PDF/A-2b archival converter:
 * Repairs structure via QPDF, optimizes streams via hyper-compress-wasm,
 * embeds sRGB IEC61966-2-1 OutputIntent profile, and writes ISO 19005-2 XMP metadata.
 */
export async function bentoConvertToPdfA(
  pdfBytes: Uint8Array,
  title = 'Archived Document'
): Promise<{ bytes: Uint8Array; pageCount: number; engineLabel: string }> {
  const src = await loadPdfDocumentWithBento(pdfBytes);
  src.setTitle(title.replace(/\.pdf$/i, ''));
  src.setProducer('BentoPDF PDF/A-2b Archival Engine');
  src.setCreator('BentoPDF');
  src.setKeywords(['PDF/A-2b', 'Archival', 'ISO-19005-2']);
  src.setModificationDate(new Date());

  const iccBytes = await loadSrgbIccBytes();
  if (iccBytes) {
    const iccStream = src.context.stream(iccBytes, { N: 3 });
    const iccRef = src.context.register(iccStream);
    const outputIntent = src.context.obj({
      Type: PDFName.of('OutputIntent'),
      S: PDFName.of('GTS_PDFA1'),
      OutputConditionIdentifier: PDFString.of('sRGB IEC61966-2.1'),
      RegistryName: PDFString.of('http://www.color.org'),
      Info: PDFString.of('sRGB IEC61966-2.1'),
      DestOutputProfile: iccRef,
    });
    const outputIntents = PDFArray.withContext(src.context);
    outputIntents.push(outputIntent);
    src.catalog.set(PDFName.of('OutputIntents'), outputIntents);
  }

  const xmpXml = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
      <pdfaid:part>2</pdfaid:part>
      <pdfaid:conformance>B</pdfaid:conformance>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
  const xmpStream = src.context.stream(new TextEncoder().encode(xmpXml), {
    Type: PDFName.of('Metadata'),
    Subtype: PDFName.of('XML'),
  });
  src.catalog.set(PDFName.of('Metadata'), src.context.register(xmpStream));

  const saved = new Uint8Array(await src.save({ useObjectStreams: false }));

  try {
    const packed = await compressWithBentoHyper(saved, { preset: 'lossless' });
    return {
      bytes: packed.data,
      pageCount: src.getPageCount(),
      engineLabel: 'BentoPDF Hyper-Compress + ISO 19005-2 PDF/A-2b Engine',
    };
  } catch {
    return {
      bytes: saved,
      pageCount: src.getPageCount(),
      engineLabel: 'BentoPDF ISO 19005-2 PDF/A-2b Archival Engine',
    };
  }
}
