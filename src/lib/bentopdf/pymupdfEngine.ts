import * as XLSX from 'xlsx';
import { getBentoWasmUrl } from './wasmConfig';

export interface BentoPyMuPDFInstance {
  load(): Promise<void>;
  open(file: Blob): Promise<{
    pageCount: number;
    getPage(index: number): {
      findTables(): Array<{ rows: (string | null)[][] }>;
      getText?: () => string;
    };
  }>;
  pdfToDocx(file: Blob): Promise<Blob>;
  compressPdf(
    file: Blob,
    options?: Record<string, unknown>
  ): Promise<{ blob: Blob; compressedSize: number }>;
  extractText(file: Blob, options?: Record<string, unknown>): Promise<string>;
}

let cachedPyMuPdf: BentoPyMuPDFInstance | null = null;
let loadPyMuPdfPromise: Promise<BentoPyMuPDFInstance> | null = null;

/**
 * Loads BentoPDF's @bentopdf/pymupdf-wasm runtime from VITE_WASM_PYMUPDF_URL (jsDelivr CDN).
 */
export async function loadBentoPyMuPDF(): Promise<BentoPyMuPDFInstance> {
  if (typeof window === 'undefined') {
    throw new Error('PyMuPDF WASM requires a browser environment.');
  }
  if (cachedPyMuPdf) return cachedPyMuPdf;
  if (loadPyMuPdfPromise) return loadPyMuPdfPromise;

  loadPyMuPdfPromise = (async () => {
    const baseUrl = getBentoWasmUrl('pymupdf');
    const wrapperUrl = `${baseUrl}dist/index.js`;
    const mod = await import(/* @vite-ignore */ wrapperUrl);
    if (typeof mod.PyMuPDF !== 'function') {
      throw new Error('PyMuPDF WASM module missing PyMuPDF constructor.');
    }
    const instance = new mod.PyMuPDF({
      assetPath: `${baseUrl}assets/`,
    }) as BentoPyMuPDFInstance;
    await instance.load();
    cachedPyMuPdf = instance;
    return instance;
  })().catch((err) => {
    loadPyMuPdfPromise = null;
    throw err;
  });

  return loadPyMuPdfPromise;
}

export async function pdfToDocxWithBentoPyMuPDF(pdfFile: File): Promise<Uint8Array> {
  const pymupdf = await loadBentoPyMuPDF();
  const docxBlob = await pymupdf.pdfToDocx(pdfFile);
  return new Uint8Array(await docxBlob.arrayBuffer());
}

export async function pdfToExcelWithBentoPyMuPDF(
  pdfFile: File
): Promise<{ bytes: Uint8Array; tableCount: number; pageCount: number }> {
  const pymupdf = await loadBentoPyMuPDF();
  const doc = await pymupdf.open(pdfFile);
  const pageCount = doc.pageCount;
  const allTables: Array<{ page: number; rows: (string | null)[][] }> = [];

  for (let i = 0; i < pageCount; i++) {
    const page = doc.getPage(i);
    const tables = page.findTables();
    for (const t of tables) {
      allTables.push({ page: i + 1, rows: t.rows });
    }
  }

  if (allTables.length === 0) {
    throw new Error('PyMuPDF table detector found no explicit grid tables.');
  }

  const workbook = XLSX.utils.book_new();
  if (allTables.length === 1) {
    const sheet = XLSX.utils.aoa_to_sheet(allTables[0].rows);
    XLSX.utils.book_append_sheet(workbook, sheet, 'Table');
  } else {
    allTables.forEach((tbl, idx) => {
      const sheetName = `Table ${idx + 1} (Page ${tbl.page})`.slice(0, 31);
      const sheet = XLSX.utils.aoa_to_sheet(tbl.rows);
      XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
    });
  }

  const xlsxData = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return {
    bytes: new Uint8Array(xlsxData),
    tableCount: allTables.length,
    pageCount,
  };
}

export async function compressWithBentoPyMuPDF(
  pdfFile: File,
  level: 'extreme' | 'recommended' | 'less'
): Promise<Uint8Array> {
  const pymupdf = await loadBentoPyMuPDF();
  const options =
    level === 'extreme'
      ? { garbage: 4, deflate: true, clean: true, linear: true, imageQuality: 55 }
      : level === 'less'
        ? { garbage: 2, deflate: true, clean: true }
        : { garbage: 4, deflate: true, clean: true, linear: true };
  const result = await pymupdf.compressPdf(pdfFile, options);
  return new Uint8Array(await result.blob.arrayBuffer());
}
