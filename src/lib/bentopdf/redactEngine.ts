import {
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFObject,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  decodePDFRawStream,
} from 'pdf-lib';
import type { PDFDocument } from 'pdf-lib';
import { loadPdfDocumentWithBento, removeUnreferencedObjectsWithBento } from './qpdfEngine';

const ANNOTATION_TEXT_KEYS = ['Contents', 'RC', 'T', 'Subj'];
const NON_TEXT_KEYS = new Set(['CreationDate', 'ModDate', 'M', 'ID'].map((key) => PDFName.of(key)));
const SIGNATURE_TYPES = new Set(['Sig', 'DocTimeStamp'].map((type) => PDFName.of(type)));
const SIGNATURE_BINARY_KEYS = new Set(['Contents', 'Cert'].map((key) => PDFName.of(key)));

function decodeText(value: PDFObject | undefined): string | null {
  if (value instanceof PDFString || value instanceof PDFHexString) {
    return value.decodeText();
  }
  return null;
}

function decodeStream(stream: PDFRawStream): Uint8Array | null {
  try {
    return decodePDFRawStream(stream).decode();
  } catch {
    return null;
  }
}

/**
 * Ported from BentoPDF redact-document-data.ts:
 * Scrubs matching text from PDF content streams, embedded files, annotations, form fields, and metadata.
 */
export function bentoRemoveTextFromDocument(doc: PDFDocument, terms: string[]): void {
  const cleanTerms = terms.map((t) => t.trim()).filter(Boolean);
  if (cleanTerms.length === 0) return;

  const context = doc.context;
  const needles = cleanTerms.map((term) => term.toLowerCase());
  const pattern = new RegExp(
    [...cleanTerms]
      .sort((a, b) => b.length - a.length)
      .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|'),
    'gi'
  );

  const contains = (text: string) => {
    const lowered = text.toLowerCase();
    return needles.some((needle) => lowered.includes(needle));
  };

  const valueContains = (value: PDFObject | undefined): boolean => {
    if (value instanceof PDFArray) return value.asArray().some(valueContains);
    const text = decodeText(value);
    return text !== null && contains(text);
  };

  const resolve = (value: PDFObject | undefined) =>
    value instanceof PDFRef ? context.lookup(value) : value;

  const matchedFiles = new Set<string>();
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (
      !(object instanceof PDFRawStream) ||
      object.dict.get(PDFName.of('Type')) !== PDFName.of('EmbeddedFile')
    ) {
      continue;
    }
    const bytes = decodeStream(object);
    if (!bytes) continue;
    const latin1 = new TextDecoder('latin1').decode(bytes);
    const utf16 = new TextDecoder('utf-16le').decode(bytes);
    if (contains(latin1) || contains(utf16)) matchedFiles.add(ref.toString());
  }

  const isMatchedFileSpec = (value: PDFObject | undefined): boolean => {
    const spec = resolve(value);
    if (!(spec instanceof PDFDict)) return false;
    const ef = resolve(spec.get(PDFName.of('EF')));
    if (!(ef instanceof PDFDict)) return false;
    return ef.values().some((v) => v instanceof PDFRef && matchedFiles.has(v.toString()));
  };

  const fieldValueContains = (widget: PDFDict): boolean => {
    let node: PDFObject | undefined = widget;
    for (let depth = 0; node instanceof PDFDict && depth < 32; depth++) {
      if (valueContains(resolve(node.get(PDFName.of('V'))))) return true;
      node = resolve(node.get(PDFName.of('Parent')));
    }
    return false;
  };

  let clearedFieldAppearance = false;
  for (const page of doc.getPages()) {
    page.node.delete(PDFName.of('Thumb'));
    const annots = page.node.Annots();
    if (!annots) continue;
    const removed = new Set<string>();
    for (const entry of annots.asArray()) {
      const annot = resolve(entry);
      if (!(annot instanceof PDFDict)) continue;
      const subtype = annot.get(PDFName.of('Subtype'));
      if (subtype === PDFName.of('Widget')) {
        if (fieldValueContains(annot)) {
          annot.delete(PDFName.of('AP'));
          clearedFieldAppearance = true;
        }
        continue;
      }
      const hasText = ANNOTATION_TEXT_KEYS.some((key) =>
        valueContains(resolve(annot.get(PDFName.of(key))))
      );
      const hasFile =
        subtype === PDFName.of('FileAttachment') &&
        isMatchedFileSpec(annot.get(PDFName.of('FS')));
      if (hasText || hasFile) {
        removed.add(entry.toString());
        const popup = annot.get(PDFName.of('Popup'));
        if (popup) removed.add(popup.toString());
      }
    }
    if (removed.size > 0) {
      page.node.set(
        PDFName.of('Annots'),
        context.obj(annots.asArray().filter((entry) => !removed.has(entry.toString())))
      );
    }
  }

  if (clearedFieldAppearance) {
    const acroForm = resolve(doc.catalog.get(PDFName.of('AcroForm')));
    if (acroForm instanceof PDFDict) {
      acroForm.set(PDFName.of('NeedAppearances'), context.obj(true));
    }
  }

  const scrubValue = (value: PDFObject, parentKey?: PDFName): PDFObject => {
    if (parentKey && NON_TEXT_KEYS.has(parentKey)) return value;
    if (value instanceof PDFArray) {
      const items = value.asArray();
      let changed = false;
      const next = items.map((item) => {
        const updated = scrubValue(item);
        if (updated !== item) changed = true;
        return updated;
      });
      return changed ? context.obj(next) : value;
    }
    const text = decodeText(value);
    if (text === null || !contains(text)) return value;
    return PDFHexString.fromText(text.replace(pattern, ''));
  };

  for (const [, object] of context.enumerateIndirectObjects()) {
    const dict =
      object instanceof PDFDict
        ? object
        : object instanceof PDFStream
          ? object.dict
          : undefined;
    if (!dict) continue;

    const isSignature = SIGNATURE_TYPES.has(dict.get(PDFName.of('Type')) as PDFName);
    for (const [key, value] of dict.entries()) {
      if (isSignature && SIGNATURE_BINARY_KEYS.has(key)) continue;
      if (value instanceof PDFRef) continue;
      const updated = scrubValue(value, key);
      if (updated !== value) dict.set(key, updated);
    }
  }
}

export async function bentoRedactDocumentData(
  pdfBytes: Uint8Array,
  terms: string[]
): Promise<Uint8Array> {
  const doc = await loadPdfDocumentWithBento(pdfBytes);
  bentoRemoveTextFromDocument(doc, terms);
  const saved = new Uint8Array(await doc.save({ useObjectStreams: true }));
  return removeUnreferencedObjectsWithBento(saved);
}
