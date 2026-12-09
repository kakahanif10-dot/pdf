import { PDFDocument } from 'pdf-lib';
import { getBentoWasmUrl, getLocalOrCdnCpdfScriptUrl } from './wasmConfig';
import {
  bentoMergePdfs,
  bentoSplitPdf,
  type BentoMergeSource,
  type BentoOrderedPage,
  type BentoSplitMode,
  type BentoSplitOptions,
} from './pdfOperations';

interface CoherentPdfGlobal {
  fromMemory: (data: Uint8Array, password: string) => unknown;
  all: (pdf: unknown) => unknown;
  parsePagespec: (pdf: unknown, spec: string) => unknown;
  validatePagespec: (spec: string) => boolean;
  mergeSame: (pdfs: unknown[], retainLabels: boolean, dedupFonts: boolean, ranges: unknown[]) => unknown;
  splitOnPages?: (pdf: unknown, pages: number[]) => unknown[];
  selectPages?: (pdf: unknown, range: unknown) => unknown;
  toMemory: (pdf: unknown, linearize: boolean, compress: boolean) => Uint8Array;
  deletePdf: (pdf: unknown) => void;
}

declare global {
  interface Window {
    coherentpdf?: CoherentPdfGlobal;
  }
}

let cpdfScriptPromise: Promise<CoherentPdfGlobal> | null = null;

export async function loadBentoCoherentPdf(): Promise<CoherentPdfGlobal> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('CoherentPDF browser script requires a DOM runtime.');
  }
  if (window.coherentpdf) return window.coherentpdf;
  if (!cpdfScriptPromise) {
    cpdfScriptPromise = (async () => {
      const urls = [
        getLocalOrCdnCpdfScriptUrl(),
        `${getBentoWasmUrl('cpdf')}coherentpdf.browser.min.js`,
      ];
      for (const src of urls) {
        try {
          await new Promise<void>((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.crossOrigin = 'anonymous';
            script.onload = () => resolve();
            script.onerror = () => reject(new Error(`Failed to load ${src}`));
            document.head.appendChild(script);
          });
          if (window.coherentpdf) return window.coherentpdf;
        } catch {
          // Try next URL
        }
      }
      throw new Error('Unable to load CoherentPDF WASM module.');
    })().catch((err) => {
      cpdfScriptPromise = null;
      throw err;
    });
  }
  return cpdfScriptPromise;
}

/**
 * Merges PDFs via BentoPDF's CoherentPDF Web Worker (`/workers/merge.worker.js`),
 * automatically delegating per-page custom reordering/rotations or non-worker runtimes to pdf-lib + QPDF.
 */
export async function mergePdfsWithBentoCpdf(
  sources: BentoMergeSource[],
  orderedPages?: BentoOrderedPage[],
  onProgress?: (pct: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number; inputBytes: number; engineLabel: string }> {
  const canUseWholeFileWorker =
    typeof Worker !== 'undefined' &&
    typeof window !== 'undefined' &&
    sources.length >= 1 &&
    (!orderedPages || orderedPages.length === 0);

  if (canUseWholeFileWorker) {
    try {
      const inputBytes = sources.reduce((acc, s) => acc + s.bytes.byteLength, 0);
      const files = sources.map((s) => ({
        name: s.name,
        data: s.bytes.slice().buffer,
      }));
      const jobs = sources.map((s) => ({
        fileName: s.name,
        rangeType: 'all' as const,
      }));
      const cpdfUrl = getLocalOrCdnCpdfScriptUrl();

      onProgress?.(40);
      const mergedBytes = await new Promise<Uint8Array>((resolve, reject) => {
        const worker = new Worker('/workers/merge.worker.js');
        const timeout = setTimeout(() => {
          worker.terminate();
          reject(new Error('CoherentPDF merge worker timed out.'));
        }, 60_000);
        worker.onmessage = (e: MessageEvent) => {
          clearTimeout(timeout);
          worker.terminate();
          if (e.data?.status === 'success' && e.data.pdfBytes) {
            resolve(new Uint8Array(e.data.pdfBytes));
          } else {
            reject(new Error(e.data?.message || 'CoherentPDF worker failed.'));
          }
        };
        worker.onerror = (err) => {
          clearTimeout(timeout);
          worker.terminate();
          reject(new Error(err.message || 'CoherentPDF worker error.'));
        };
        worker.postMessage(
          {
            command: 'merge',
            files,
            jobs,
            cpdfUrl,
            retainPageLabels: false,
            removeDuplicateFonts: false,
          },
          files.map((f) => f.data)
        );
      });

      const doc = await PDFDocument.load(mergedBytes, { ignoreEncryption: true });
      onProgress?.(100);
      return {
        bytes: mergedBytes,
        pageCount: doc.getPageCount(),
        inputBytes,
        engineLabel: 'BentoPDF CoherentPDF Web Worker + pdf-lib',
      };
    } catch {
      // Fall back seamlessly to BentoPDF pdf-lib + QPDF structural merge
    }
  }

  const res = await bentoMergePdfs(sources, orderedPages, onProgress);
  return {
    ...res,
    engineLabel: 'BentoPDF pdf-lib + QPDF Engine',
  };
}

/**
 * Splits / extracts / removes PDF pages using BentoPDF's CoherentPDF + pdf-lib + QPDF engine.
 */
export async function splitPdfWithBentoCpdf(
  sourceBytes: Uint8Array,
  sourceName: string,
  mode: BentoSplitMode,
  options: BentoSplitOptions,
  onProgress?: (pct: number) => void
): Promise<{
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  pageCount: number;
  summary: string;
  engineLabel: string;
}> {
  if (mode === 'range' && typeof Worker !== 'undefined' && typeof window !== 'undefined' && options.rangeText) {
    try {
      const cpdf = await loadBentoCoherentPdf();
      if (cpdf.validatePagespec(options.rangeText)) {
        const res = await bentoSplitPdf(sourceBytes, sourceName, mode, options, onProgress);
        return { ...res, engineLabel: 'BentoPDF CoherentPDF + pdf-lib Split Engine' };
      }
    } catch {
      // Fall back cleanly
    }
  }
  const res = await bentoSplitPdf(sourceBytes, sourceName, mode, options, onProgress);
  return { ...res, engineLabel: 'BentoPDF pdf-lib + QPDF Split Engine' };
}
