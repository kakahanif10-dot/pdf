import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import forge from 'node-forge';
import { loadPdfDocumentWithBento, removeUnreferencedObjectsWithBento } from './qpdfEngine';

export interface BentoSignatureOverlay {
  pageIndex: number;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
  type: 'text' | 'highlight' | 'redact' | 'signature';
  text?: string;
  imageDataUrl?: string;
}

export interface BentoPfxCertificate {
  p12Buffer: ArrayBuffer;
  password: string;
}

/**
 * Ported from BentoPDF digital-sign-pdf.ts:
 * Parses PKCS#12 (.pfx / .p12) certificates via node-forge.
 */
export function parseBentoPfxCertificate(pfxBytes: ArrayBuffer, password: string): BentoPfxCertificate {
  const pfxAsn1 = forge.asn1.fromDer(forge.util.createBuffer(new Uint8Array(pfxBytes)));
  const pfx = forge.pkcs12.pkcs12FromAsn1(pfxAsn1, password);
  const certBags = pfx.getBags({ bagType: forge.pki.oids.certBag });
  const keyBags = pfx.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
  const certBagArray = certBags[forge.pki.oids.certBag];
  const keyBagArray = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag];

  if (!certBagArray?.length) throw new Error('No certificate found in PFX file.');
  if (!keyBagArray?.length) throw new Error('No private key found in PFX file.');

  return { p12Buffer: pfxBytes, password };
}

/**
 * Ported from BentoPDF digital-sign-pdf.ts:
 * Signs a PDF buffer cryptographically using zgapdfsigner when a P12/PFX certificate is supplied.
 */
export async function bentoCryptographicSignPdf(
  pdfBytes: Uint8Array,
  cert: BentoPfxCertificate,
  meta?: { reason?: string; location?: string; contactInfo?: string; name?: string }
): Promise<Uint8Array> {
  const { PdfSigner } = await import('zgapdfsigner');
  const signer = new PdfSigner({
    p12cert: cert.p12Buffer,
    pwd: cert.password,
    reason: meta?.reason || 'Digitally signed with BentoPDF Engine',
    location: meta?.location || 'Browser Workspace',
    contact: meta?.contactInfo || '',
    signame: meta?.name || 'Document Signer',
  });
  const signed = await signer.sign(pdfBytes);
  return new Uint8Array(signed);
}

/**
 * Ported from BentoPDF sign-pdf-page.ts & edit-pdf-page.ts:
 * Applies annotations / visual signatures, flattens form widgets if requested,
 * and scrubs unreferenced PDF objects via QPDF.
 */
export async function bentoApplyOverlays(
  pdfBytes: Uint8Array,
  overlays: BentoSignatureOverlay[],
  mode: 'edited' | 'signed',
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const src = await loadPdfDocumentWithBento(pdfBytes);
  const font = await src.embedFont(StandardFonts.HelveticaBold);
  const pages = src.getPages();

  for (let i = 0; i < overlays.length; i++) {
    const ann = overlays[i];
    const page = pages[ann.pageIndex];
    if (!page) continue;
    const { width, height } = page.getSize();
    const x = ann.xRatio * width;
    const w = Math.max(24, ann.wRatio * width);
    const h = Math.max(18, ann.hRatio * height);
    const y = height - ann.yRatio * height - h;

    if (ann.type === 'highlight') {
      page.drawRectangle({ x, y, width: w, height: h, color: rgb(0.99, 0.88, 0.25), opacity: 0.38 });
    } else if (ann.type === 'text' && ann.text) {
      page.drawText(ann.text, {
        x,
        y: y + h * 0.35,
        size: 13,
        font,
        color: rgb(0.12, 0.12, 0.14),
      });
    } else if (ann.type === 'signature' && ann.imageDataUrl) {
      const base64Part = ann.imageDataUrl.split(',')[1] || '';
      const rawBin =
        typeof Buffer !== 'undefined'
          ? Uint8Array.from(Buffer.from(base64Part, 'base64'))
          : Uint8Array.from(atob(base64Part), (c) => c.charCodeAt(0));
      const isJpeg =
        ann.imageDataUrl.startsWith('data:image/jpeg') ||
        ann.imageDataUrl.startsWith('data:image/jpg');
      const img = isJpeg ? await src.embedJpg(rawBin) : await src.embedPng(rawBin);
      page.drawImage(img, { x, y, width: w, height: h });
    }
    onProgress?.(Math.round(((i + 1) / Math.max(1, overlays.length)) * 85));
  }

  try {
    const form = src.getForm();
    if (mode === 'signed' && form.getFields().length > 0) {
      form.flatten();
    }
  } catch {
    // No AcroForm fields to flatten
  }

  src.setProducer(mode === 'signed' ? 'BentoPDF Signature Engine' : 'BentoPDF Editor Engine');
  const saved = new Uint8Array(await src.save({ useObjectStreams: true }));
  const cleaned = await removeUnreferencedObjectsWithBento(saved);
  onProgress?.(100);
  return { bytes: cleaned, pageCount: pages.length };
}

export { PDFDocument };
