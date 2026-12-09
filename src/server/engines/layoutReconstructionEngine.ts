import { analyzePdfDocumentLayout } from '../../lib/layoutAnalyzer.ts';
import {
  buildDocxFromLayout,
  buildPptxFromLayout,
  buildXlsxFromLayout,
} from '../../lib/officeBuilders.ts';
import { detectNativeCapabilities } from '../capabilities.ts';
import { renderPdfPagesToJpegWithGhostscript } from './ghostscriptEngine.ts';

/**
 * Server-side Node.js spatial layout reconstruction using pdfjs-dist legacy build
 * combined with Ghostscript high-DPI visual layer rendering for charts/vector artwork.
 */
export async function convertPdfToOfficeSpatialNode(
  operation: 'pdf-to-word' | 'pdf-to-excel' | 'pdf-to-powerpoint',
  pdfBytes: Uint8Array,
  filename: string,
  onStage?: (stage: 'Analyzing Layout' | 'Reconstructing Elements' | 'Finalizing File', pct: number) => void
): Promise<{
  bytes: Uint8Array;
  mimeType: string;
  ext: 'docx' | 'xlsx' | 'pptx';
  pageCount: number;
  extractedText: string;
  engineLabel: string;
}> {
  onStage?.('Analyzing Layout', 35);
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfBytes),
    useWorkerFetch: false,
    disableFontFace: true,
    verbosity: 0,
  });
  const pdfDoc = await loadingTask.promise;
  const analyzedPages = await analyzePdfDocumentLayout(pdfDoc);
  const extractedText = analyzedPages
    .map((p) => `--- Page ${p.pageNumber} ---\n${p.lines.join('\n')}`)
    .join('\n\n');

  // Attach Ghostscript visual snapshots for PowerPoint slides with vector/unextracted artwork or scanned Word pages
  if (operation !== 'pdf-to-excel') {
    const needsVisuals =
      operation === 'pdf-to-powerpoint'
        ? analyzedPages.some(
            (p) =>
              p.blocks.length === 0 ||
              p.hasVectorGraphics ||
              (p.hasRasterImages && !p.blocks.some((b) => b.kind === 'image'))
          )
        : analyzedPages.some((p) => p.blocks.length === 0);

    if (needsVisuals) {
      try {
        const caps = await detectNativeCapabilities();
        if (caps.ghostscript) {
          const snapshots = await renderPdfPagesToJpegWithGhostscript(
            pdfBytes,
            operation === 'pdf-to-powerpoint' ? 144 : 150,
            Math.min(30, analyzedPages.length)
          );
          analyzedPages.forEach((p, idx) => {
            if (snapshots[idx]) {
              p.snapshotDataUrl = snapshots[idx];
            }
          });
        }
      } catch {
        // Proceed cleanly with vector/text layout alone
      }
    }
  }

  onStage?.('Reconstructing Elements', 70);
  const title = filename.replace(/\.pdf$/i, '') || 'document';

  if (operation === 'pdf-to-word') {
    const bytes = await buildDocxFromLayout(analyzedPages, title);
    onStage?.('Finalizing File', 92);
    return {
      bytes,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ext: 'docx',
      pageCount: analyzedPages.length,
      extractedText,
      engineLabel: 'Spatial Layout OOXML Word Engine',
    };
  }

  if (operation === 'pdf-to-excel') {
    const bytes = await buildXlsxFromLayout(analyzedPages);
    onStage?.('Finalizing File', 92);
    return {
      bytes,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ext: 'xlsx',
      pageCount: analyzedPages.length,
      extractedText,
      engineLabel: 'Spatial Column-Cluster Excel Engine',
    };
  }

  const bytes = await buildPptxFromLayout(analyzedPages, title);
  onStage?.('Finalizing File', 92);
  return {
    bytes,
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ext: 'pptx',
    pageCount: analyzedPages.length,
    extractedText,
    engineLabel: 'Spatial Coordinate + Ghostscript Slide Engine',
  };
}
