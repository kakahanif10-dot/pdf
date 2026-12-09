import { WorkerBrowserConverter } from '@matbee/libreoffice-converter/browser';
import type { InputFormat } from '@matbee/libreoffice-converter/browser';
import { isSharedArrayBufferAvailable } from './wasmConfig';

const LIBREOFFICE_BASE_PATH = '/libreoffice-wasm/';
const GZIP_MAGIC_FIRST = 0x1f;
const GZIP_MAGIC_SECOND = 0x8b;

let cachedLibreOffice: WorkerBrowserConverter | null = null;
let initPromise: Promise<WorkerBrowserConverter> | null = null;

async function fetchAsDecompressedObjectUrl(url: string, mimeType: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${response.status}`);
  }
  let blob = await response.blob();
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (head[0] === GZIP_MAGIC_FIRST && head[1] === GZIP_MAGIC_SECOND) {
    const decompressed = blob.stream().pipeThrough(new DecompressionStream('gzip'));
    blob = await new Response(decompressed).blob();
  }
  return URL.createObjectURL(new Blob([blob], { type: mimeType }));
}

async function getLibreOfficeConverterInstance(): Promise<WorkerBrowserConverter> {
  if (!isSharedArrayBufferAvailable()) {
    throw new Error('SharedArrayBuffer requires crossOriginIsolated headers.');
  }
  if (cachedLibreOffice) return cachedLibreOffice;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const [sofficeWasmUrl, sofficeDataUrl] = await Promise.all([
      fetchAsDecompressedObjectUrl(`${LIBREOFFICE_BASE_PATH}soffice.wasm.gz`, 'application/wasm'),
      fetchAsDecompressedObjectUrl(`${LIBREOFFICE_BASE_PATH}soffice.data.gz`, 'application/octet-stream'),
    ]);

    const converter = new WorkerBrowserConverter({
      sofficeJs: `${LIBREOFFICE_BASE_PATH}soffice.js`,
      sofficeWasm: sofficeWasmUrl,
      sofficeData: sofficeDataUrl,
      sofficeWorkerJs: `${LIBREOFFICE_BASE_PATH}soffice.worker.js`,
      browserWorkerJs: `${LIBREOFFICE_BASE_PATH}browser.worker.global.js`,
      verbose: false,
    });
    await converter.initialize();
    cachedLibreOffice = converter;
    return converter;
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}

/**
 * Converts Word (.doc/.docx/.odt/.rtf), PowerPoint (.ppt/.pptx/.odp), or Excel (.xls/.xlsx/.ods/.csv)
 * to PDF using BentoPDF's LibreOffice WASM worker when SharedArrayBuffer is enabled.
 */
export async function convertOfficeToPdfWithBentoLibreOffice(file: File): Promise<Uint8Array> {
  const converter = await getLibreOfficeConverterInstance();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = file.name.split('.').pop()?.toLowerCase() || 'docx';
  const result = await converter.convert(
    bytes,
    {
      outputFormat: 'pdf',
      inputFormat: ext as InputFormat,
    },
    file.name
  );
  return new Uint8Array(result.data);
}
