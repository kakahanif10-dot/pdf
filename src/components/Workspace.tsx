import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  Loader2,
  Plus,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PdfToolDefinition } from '../data/tools';
import {
  ImageItem,
  imagesToPdf,
  mergePdfDocuments,
  PageItem,
  ProcessResult,
  renderPdfThumbnails,
  rotatePdfPages,
  splitOrExtractPdf,
  UploadedDocFile,
} from '../lib/pdf-engine';
import {
  addPageNumbersToPdf,
  addWatermarkToPdf,
  applyAnnotationsOrSignatureOrRedaction,
  compareTwoPdfs,
  cropPdfMargins,
  generateSampleImageFile,
  generateSamplePdf,
  officeOrHtmlToPdf,
  OverlayAnnotation,
  pdfToJpgZip,
  protectOrUnlockPdf,
  repairPdf,
} from '../lib/pdfEngine';
import {
  calculateReductionPercent,
  COMPRESSION_PRESETS,
  CompressionLevel,
  formatBytes,
  parsePageRange,
} from '../lib/pdfUtils';
import { buildDocxFromPages, buildPptxFromPages, buildXlsxFromPages } from '../lib/officeBuilders';
import { CanvasOverlayPanel } from './CanvasOverlayPanel';
import { FileUploader } from './FileUploader';
import { runWorkerConversion, WORKER_TOOLS, type WorkerStage } from '../lib/conversionWorker';

const SAMPLE_HTML_SNIPPET = `<!DOCTYPE html>
<html>
  <body>
    <h1>GiantPDF Invoice #2026-841</h1>
    <p><strong>Client:</strong> Northstar Architecture Group | <em>Status: Approved</em></p>
    <table>
      <tr><th>Deliverable</th><th>Period</th><th>Amount</th></tr>
      <tr><td>Enterprise Document Automation</td><td>Q4 2026</td><td>$1,800.00</td></tr>
      <tr><td>PDF/A-2b Archival Compliance Audit</td><td>Q4 2026</td><td>$650.00</td></tr>
    </table>
    <ul>
      <li>All local processing verified with zero external file retention.</li>
      <li>Total Due: <strong>$2,450.00 USD</strong></li>
    </ul>
  </body>
</html>`;

export function Workspace({ tool }: { tool: PdfToolDefinition }) {
  const addMoreInputRef = useRef<HTMLInputElement | null>(null);
  const compareLeftInputRef = useRef<HTMLInputElement | null>(null);
  const compareRightInputRef = useRef<HTMLInputElement | null>(null);
  const activeProcessRef = useRef<AbortController | null>(null);

  const [loadingFiles, setLoadingFiles] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [workerStage, setWorkerStage] = useState<WorkerStage>('uploading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [draggedPageIdx, setDraggedPageIdx] = useState<number | null>(null);

  // Loaded inputs
  const [docs, setDocs] = useState<UploadedDocFile[]>([]);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [imageItems, setImageItems] = useState<ImageItem[]>([]);
  const [rawFiles, setRawFiles] = useState<File[]>([]);
  const [compareRightDoc, setCompareRightDoc] = useState<UploadedDocFile | null>(null);
  const [result, setResult] = useState<ProcessResult | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  // Tool-specific options
  const [splitMode, setSplitMode] = useState<'range' | 'fixed-chunk' | 'every-page'>('range');
  const [rangeText, setRangeText] = useState('1-2');
  const [chunkSize, setChunkSize] = useState(1);
  const [compressionLevel, setCompressionLevel] = useState<CompressionLevel>('recommended');
  const [ocrLang, setOcrLang] = useState('eng');
  const [imgPageSize, setImgPageSize] = useState<'a4' | 'letter' | 'fit'>('a4');
  const [imgOrientation, setImgOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [imgMargin, setImgMargin] = useState(24);
  const [htmlTab, setHtmlTab] = useState<'file' | 'code'>('file');
  const [htmlCode, setHtmlCode] = useState(SAMPLE_HTML_SNIPPET);
  const [jpgDpiScale, setJpgDpiScale] = useState(2.0);
  const [pageNumPos, setPageNumPos] = useState<
    'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right'
  >('bottom-center');
  const [pageNumStart, setPageNumStart] = useState(1);
  const [pageNumSize, setPageNumSize] = useState(11);
  const [pageNumFormat, setPageNumFormat] = useState<'number-only' | 'page-x-of-n'>('page-x-of-n');
  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL');
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.28);
  const [watermarkRotation, setWatermarkRotation] = useState(-35);
  const [watermarkSize, setWatermarkSize] = useState(44);
  const [watermarkColor, setWatermarkColor] = useState('#E5322D');
  const [cropMargins, setCropMargins] = useState({ top: 24, right: 24, bottom: 24, left: 24 });
  const [annotations, setAnnotations] = useState<OverlayAnnotation[]>([]);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    resetWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool.slug]);

  useEffect(() => () => { activeProcessRef.current?.abort(); }, []);

  const imageItemsRef = useRef<ImageItem[]>([]);
  imageItemsRef.current = imageItems;

  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  useEffect(() => {
    return () => {
      imageItemsRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  function revokeImagePreviews(items: ImageItem[]) {
    items.forEach((item) => URL.revokeObjectURL(item.previewUrl));
  }

  function resetWorkspace() {
    activeProcessRef.current?.abort();
    activeProcessRef.current = null;
    setProcessing(false);
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    revokeImagePreviews(imageItems);
    setDownloadUrl(null);
    setDocs([]);
    setPages([]);
    setImageItems([]);
    setRawFiles([]);
    setCompareRightDoc(null);
    setResult(null);
    setErrorMsg(null);
    setProgress(0);
    setAnnotations([]);
    setPassword('');
    setHtmlTab('file');
    setSplitMode('range');
  }

  const isWorkerTool = WORKER_TOOLS.has(tool.slug);
  const isImageInput = tool.slug === 'jpg-to-pdf';
  const isOfficeInput = ['word-to-pdf', 'powerpoint-to-pdf', 'excel-to-pdf', 'html-to-pdf'].includes(tool.slug);
  const isOverlayTool = ['edit-pdf', 'sign-pdf', 'redact-pdf', 'crop-pdf'].includes(tool.slug);

  async function ingestFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    setErrorMsg(null);
    setResult(null);
    setLoadingFiles(true);

    try {
      if (isWorkerTool && incoming.some((file) => !file.size || file.size > 50 * 1024 * 1024)) {
        throw new Error('Choose a non-empty file no larger than 50 MB.');
      }
      if (isImageInput) {
        const addedItems: ImageItem[] = incoming.map((file) => ({
          id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          rotation: 0,
        }));
        setImageItems((prev) => (tool.multiple ? [...prev, ...addedItems] : addedItems));
        setLoadingFiles(false);
        return;
      }

      if (isOfficeInput) {
        setRawFiles((prev) => (tool.multiple ? [...prev, ...incoming] : [incoming[0]]));
        setLoadingFiles(false);
        return;
      }

      const newDocs: UploadedDocFile[] = [];
      const newPages: PageItem[] = [];
      const filesToLoad = tool.multiple || tool.slug === 'compare-pdf' ? incoming : [incoming[0]];

      for (const file of filesToLoad) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        try {
          const { pageCount, thumbnails } = await renderPdfThumbnails(bytes);
          newDocs.push({ id: docId, file, bytes, pageCount, thumbnails });

          for (let i = 0; i < pageCount; i++) {
            newPages.push({
              id: `${docId}-p${i}`,
              docId,
              docName: file.name,
              pageIndex: i,
              rotation: 0,
              thumbnail: thumbnails[i] || '',
              selected: tool.slug === 'extract-pages' ? i === 0 : false,
            });
          }
        } catch (pdfErr) {
          const msg = pdfErr instanceof Error ? pdfErr.message.toLowerCase() : '';
          const name = pdfErr instanceof Error ? pdfErr.name : '';
          if (tool.slug === 'unlock-pdf' && (name === 'PasswordException' || msg.includes('password') || msg.includes('encrypt'))) {
            newDocs.push({ id: docId, file, bytes, pageCount: 0, thumbnails: [], encrypted: true });
          } else {
            throw pdfErr;
          }
        }
      }

      if (tool.slug === 'compare-pdf') {
        if (docs.length === 0 && newDocs.length >= 2) {
          setDocs([newDocs[0]]);
          setCompareRightDoc(newDocs[1]);
        } else if (docs.length === 0) {
          setDocs([newDocs[0]]);
        } else {
          setCompareRightDoc(newDocs[0]);
        }
      } else if (tool.multiple) {
        setDocs((prev) => [...prev, ...newDocs]);
        setPages((prev) => [...prev, ...newPages]);
      } else {
        setDocs(newDocs);
        setPages(newPages);
        setRangeText(newDocs[0]?.pageCount > 1 ? `1-${Math.min(2, newDocs[0].pageCount)}` : '1');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to read that file. Please ensure it is a valid PDF or document.'
      );
    } finally {
      setLoadingFiles(false);
    }
  }

  async function handleLoadSample() {
    setErrorMsg(null);
    if (isImageInput) {
      const sampleImg = await generateSampleImageFile();
      await ingestFiles([sampleImg]);
      return;
    }
    if (tool.slug === 'html-to-pdf') {
      setHtmlTab('code');
      setHtmlCode(SAMPLE_HTML_SNIPPET);
      return;
    }
    if (isOfficeInput) {
      const samplePages = [
        {
          pageNumber: 1,
          lines: [
            'Quarter | Department | Revenue | Growth',
            'Q1 2026 | Enterprise | $184,000 | +24%',
            'Q2 2026 | Enterprise | $212,000 | +15%',
          ],
        },
        {
          pageNumber: 2,
          lines: [
            'Executive Summary: Quarterly Architecture Review completed ahead of schedule.',
            'Compliance: Zero-retention document workflow verified.',
          ],
        },
      ];
      let sampleFile: File;
      if (tool.slug === 'word-to-pdf') {
        const bytes = await buildDocxFromPages(samplePages, 'Quarterly Architecture Review');
        sampleFile = new File([bytes.slice().buffer], 'sample-report.docx', {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        });
      } else if (tool.slug === 'excel-to-pdf') {
        const bytes = await buildXlsxFromPages(samplePages);
        sampleFile = new File([bytes.slice().buffer], 'sample-report.xlsx', {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
      } else {
        const bytes = await buildPptxFromPages(samplePages, 'Quarterly Architecture Review');
        sampleFile = new File([bytes.slice().buffer], 'sample-slides.pptx', {
          type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        });
      }
      await ingestFiles([sampleFile]);
      return;
    }
    if (tool.slug === 'compare-pdf') {
      const a = await generateSamplePdf('compareA');
      const b = await generateSamplePdf('compareB');
      await ingestFiles([a, b]);
      return;
    }
    if (tool.multiple) {
      const a = await generateSamplePdf('primary');
      const b = await generateSamplePdf('secondary');
      await ingestFiles([a, b]);
      return;
    }
    const sample = await generateSamplePdf('primary');
    await ingestFiles([sample]);
  }

  async function handleRunTool() {
    setErrorMsg(null);
    setProcessing(true);
    setProgress(5);
    const controller = new AbortController();
    activeProcessRef.current = controller;

    try {
      let output: ProcessResult;
      const primaryDoc = docs[0];

      switch (tool.slug) {
        case 'merge-pdf':
        case 'organize-pdf':
          if (!docs.length || !pages.length) throw new Error('Upload at least one PDF document.');
          output = await mergePdfDocuments(docs, pages, setProgress);
          break;

        case 'split-pdf':
          if (!primaryDoc) throw new Error('Upload a PDF document to split.');
          output = await splitOrExtractPdf(
            primaryDoc,
            splitMode,
            { rangeText, chunkSize },
            setProgress
          );
          break;

        case 'remove-pages': {
          if (!primaryDoc) throw new Error('Upload a PDF document first.');
          const selected = pages.filter((p) => p.selected).map((p) => p.pageIndex);
          if (selected.length === 0) throw new Error('Select at least one page thumbnail to remove.');
          output = await splitOrExtractPdf(primaryDoc, 'remove', { selectedPageIndices: selected }, setProgress);
          break;
        }

        case 'extract-pages': {
          if (!primaryDoc) throw new Error('Upload a PDF document first.');
          const selected = pages.filter((p) => p.selected).map((p) => p.pageIndex);
          if (selected.length === 0) throw new Error('Select at least one page thumbnail to extract.');
          output = await splitOrExtractPdf(primaryDoc, 'extract', { selectedPageIndices: selected }, setProgress);
          break;
        }

        case 'compress-pdf':
          if (!primaryDoc) throw new Error('Upload a PDF document to compress.');
          output = await runWorkerConversion({ operation: tool.slug, file: primaryDoc.file, compression: compressionLevel, signal: controller.signal, onStage: setWorkerStage });
          break;

        case 'repair-pdf':
          if (!primaryDoc) throw new Error('Upload a PDF document to repair.');
          output = await repairPdf(primaryDoc, setProgress);
          break;

        case 'ocr-pdf':
          if (!primaryDoc) throw new Error('Upload a PDF document for OCR recognition.');
          output = await runWorkerConversion({ operation: tool.slug, file: primaryDoc.file, language: ocrLang, signal: controller.signal, onStage: setWorkerStage });
          break;

        case 'jpg-to-pdf':
          if (imageItems.length === 0) throw new Error('Upload one or more JPG, PNG, or WEBP images.');
          output = await imagesToPdf(
            imageItems.map((i) => i.file),
            { pageSize: imgPageSize, orientation: imgOrientation, margin: imgMargin },
            setProgress
          );
          break;

        case 'word-to-pdf':
        case 'powerpoint-to-pdf':
        case 'excel-to-pdf':
          if (rawFiles.length === 0) throw new Error('Upload a document file to convert.');
          output = await runWorkerConversion({ operation: tool.slug, file: rawFiles[0], signal: controller.signal, onStage: setWorkerStage });
          break;

        case 'html-to-pdf':
          output = await officeOrHtmlToPdf(
            tool.slug,
            htmlTab === 'file' ? rawFiles[0] || null : null,
            htmlTab === 'code' ? htmlCode : undefined,
            setProgress
          );
          break;

        case 'pdf-to-jpg':
          if (!primaryDoc) throw new Error('Upload a PDF document to render as JPGs.');
          output = await pdfToJpgZip(primaryDoc, jpgDpiScale, setProgress);
          break;

        case 'pdf-to-word':
          if (!primaryDoc) throw new Error('Upload a PDF document.');
          output = await runWorkerConversion({ operation: tool.slug, file: primaryDoc.file, signal: controller.signal, onStage: setWorkerStage });
          break;

        case 'pdf-to-excel':
          if (!primaryDoc) throw new Error('Upload a PDF document.');
          output = await runWorkerConversion({ operation: tool.slug, file: primaryDoc.file, signal: controller.signal, onStage: setWorkerStage });
          break;

        case 'pdf-to-powerpoint':
          throw new Error('PDF to PowerPoint is unavailable until a layout-preserving conversion engine is configured.');

        case 'pdf-to-pdfa':
          throw new Error('PDF/A conversion is unavailable until a compliant conversion and validation engine is configured.');

        case 'rotate-pdf': {
          if (!primaryDoc) throw new Error('Upload a PDF document.');
          const rotMap: Record<number, number> = {};
          pages.forEach((p) => {
            rotMap[p.pageIndex] = p.rotation;
          });
          output = await rotatePdfPages(primaryDoc, rotMap, setProgress);
          break;
        }

        case 'add-page-numbers':
          if (!primaryDoc) throw new Error('Upload a PDF document.');
          output = await addPageNumbersToPdf(
            primaryDoc,
            {
              position: pageNumPos,
              startNumber: pageNumStart,
              fontSize: pageNumSize,
              format: pageNumFormat,
            },
            setProgress
          );
          break;

        case 'watermark-pdf':
          if (!primaryDoc) throw new Error('Upload a PDF document.');
          output = await addWatermarkToPdf(
            primaryDoc,
            {
              text: watermarkText,
              opacity: watermarkOpacity,
              rotation: watermarkRotation,
              fontSize: watermarkSize,
              colorHex: watermarkColor,
            },
            setProgress
          );
          break;

        case 'crop-pdf':
          if (!primaryDoc) throw new Error('Upload a PDF document.');
          output = await cropPdfMargins(primaryDoc, cropMargins, setProgress);
          break;

        case 'edit-pdf':
          if (!primaryDoc) throw new Error('Upload a PDF document.');
          if (annotations.length === 0) throw new Error('Click on the page preview to place at least one edit.');
          output = await applyAnnotationsOrSignatureOrRedaction(primaryDoc, annotations, 'edited', setProgress);
          break;

        case 'sign-pdf':
          if (!primaryDoc) throw new Error('Upload a PDF document.');
          if (annotations.length === 0) throw new Error('Draw or type your signature and click on the page preview to place it.');
          output = await applyAnnotationsOrSignatureOrRedaction(primaryDoc, annotations, 'signed', setProgress);
          break;

        case 'redact-pdf':
          if (!primaryDoc) throw new Error('Upload a PDF document.');
          if (annotations.length === 0) throw new Error('Click on the page preview to place at least one redaction box.');
          output = await applyAnnotationsOrSignatureOrRedaction(primaryDoc, annotations, 'redacted', setProgress);
          break;

        case 'protect-pdf':
          if (!primaryDoc) throw new Error('Upload a PDF document.');
          output = await protectOrUnlockPdf(primaryDoc, 'protect', password, setProgress);
          break;

        case 'unlock-pdf':
          if (!primaryDoc) throw new Error('Upload a PDF document.');
          output = await protectOrUnlockPdf(primaryDoc, 'unlock', password, setProgress);
          break;

        case 'compare-pdf':
          if (!primaryDoc || !compareRightDoc) {
            throw new Error('Load both Document A and Document B to run a comparison.');
          }
          output = await compareTwoPdfs(primaryDoc, compareRightDoc, setProgress);
          break;

        default:
          throw new Error(`Unsupported tool slug: ${tool.slug}`);
      }

      if (activeProcessRef.current !== controller) return;
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      const url = URL.createObjectURL(output.blob);
      setDownloadUrl(url);
      setResult(output);
    } catch (err) {
      if (activeProcessRef.current === controller) setErrorMsg(err instanceof Error ? err.message : 'An unexpected error occurred while processing.');
    } finally {
      if (activeProcessRef.current === controller) {
        activeProcessRef.current = null;
        setProcessing(false);
      }
    }
  }

  const movePage = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= pages.length || fromIndex === toIndex) return;
    const copy = [...pages];
    const [moved] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, moved);
    setPages(copy);
  };

  const moveImageItem = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= imageItems.length) return;
    const copy = [...imageItems];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    setImageItems(copy);
  };

  const removeImageItem = (id: string) => {
    setImageItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const rotateSinglePage = (index: number, deltaDeg = 90) => {
    setPages((prev) =>
      prev.map((p, i) =>
        i === index ? { ...p, rotation: (((p.rotation + deltaDeg) % 360 + 360) % 360) as 0 | 90 | 180 | 270 } : p
      )
    );
  };

  const rotateAllPages = (deltaDeg: number) => {
    setPages((prev) =>
      prev.map((p) => ({
        ...p,
        rotation: (((p.rotation + deltaDeg) % 360 + 360) % 360) as 0 | 90 | 180 | 270,
      }))
    );
  };

  const resetAllRotations = () => {
    setPages((prev) => prev.map((p) => ({ ...p, rotation: 0 })));
  };

  const togglePageSelection = (index: number) => {
    setPages((prev) => prev.map((p, i) => (i === index ? { ...p, selected: !p.selected } : p)));
  };

  const toggleSplitRangePage = (pageNum1Based: number) => {
    const current = new Set<number>();
    const tokens = rangeText.split(',').map((t) => t.trim()).filter(Boolean);
    for (const token of tokens) {
      if (/^\d+$/.test(token)) {
        current.add(Number(token));
      } else if (/^\d+\s*-\s*\d+$/.test(token)) {
        const [a, b] = token.split('-').map((n) => Number(n.trim()));
        for (let k = Math.min(a, b); k <= Math.max(a, b); k++) current.add(k);
      }
    }
    if (current.has(pageNum1Based)) {
      current.delete(pageNum1Based);
    } else {
      current.add(pageNum1Based);
    }
    const sorted = Array.from(current).sort((a, b) => a - b);
    setRangeText(sorted.join(', '));
  };

  const hasReadyInput =
    tool.slug === 'compare-pdf'
      ? Boolean(docs[0] && compareRightDoc)
      : tool.slug === 'html-to-pdf' && htmlTab === 'code'
        ? htmlCode.trim().length > 0
        : isImageInput
          ? imageItems.length > 0
          : isOfficeInput
            ? rawFiles.length > 0
            : docs.length > 0;

  return (
    <section
      aria-label={`${tool.name} interactive workspace`}
      data-testid="pdf-workspace"
      className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-8 shadow-sm"
    >
      {/* Hidden Add-More File Input */}
      <input
        ref={addMoreInputRef}
        type="file"
        accept={tool.accept}
        multiple={tool.multiple}
        onChange={(e) => {
          if (e.target.files) ingestFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
        aria-label={`Add additional files for ${tool.name}`}
      />

      {isWorkerTool && !result && (
        <p className="mb-5 rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-sm leading-relaxed text-neutral-700">
          This tool uploads your file to a conversion server for processing. Temporary files are stored on the server and cleaned up while the service is running; the maximum upload size is 50 MB. Office files with macros, embedded objects, or external links are not supported. Conversion requires a configured worker service.
        </p>
      )}

      {['pdf-to-powerpoint', 'pdf-to-pdfa'].includes(tool.slug) && !result && (
        <p role="status" className="mb-5 rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-sm leading-relaxed text-neutral-700">
          This tool is temporarily unavailable while a suitable conversion and validation engine is prepared.
        </p>
      )}

      {/* HTML to PDF mode tabs when empty or editing */}
      {tool.slug === 'html-to-pdf' && !result && (
        <div className="mb-6 flex items-center gap-2 p-1 bg-neutral-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setHtmlTab('file')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              htmlTab === 'file' ? 'bg-white text-[#E5322D] shadow-sm' : 'text-neutral-600'
            }`}
          >
            Upload HTML File
          </button>
          <button
            type="button"
            onClick={() => setHtmlTab('code')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              htmlTab === 'code' ? 'bg-white text-[#E5322D] shadow-sm' : 'text-neutral-600'
            }`}
          >
            Paste HTML Markup
          </button>
        </div>
      )}

      {/* Result Banner */}
      {result && downloadUrl ? (
        <div className="space-y-6" data-testid="process-result">
          <div className="p-5 sm:p-6 bg-emerald-50/70 border border-emerald-200/80 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-emerald-700 font-semibold text-sm">
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                <span>Ready for Download</span>
              </div>
              <h2 className="font-display text-xl font-bold text-[#33333B] break-all">{result.filename}</h2>
              <p className="text-sm text-neutral-600">{result.summary}</p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-neutral-600 tabular-nums pt-1">
                <span>Original: {formatBytes(result.inputBytes)}</span>
                <span aria-hidden="true">·</span>
                <span>Output: {formatBytes(result.outputBytes)}</span>
                {tool.slug === 'compress-pdf' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-emerald-700">
                      {result.outputBytes >= result.inputBytes ? 'No size reduction' : `Saved ${calculateReductionPercent(result.inputBytes, result.outputBytes)}%`}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href={downloadUrl}
                download={result.filename}
                className="inline-flex items-center gap-2 px-5 py-3 bg-[#E5322D] hover:bg-[#C92622] text-white font-semibold text-sm rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Download File
              </a>
              <button
                type="button"
                onClick={resetWorkspace}
                className="inline-flex items-center gap-2 px-4 py-3 bg-white border border-neutral-300 hover:bg-neutral-50 text-neutral-700 font-semibold text-sm rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                Start Over
              </button>
            </div>
          </div>

          {result.previewImages && result.previewImages.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-[#33333B]">Rendered JPG Previews</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {result.previewImages.map((src, i) => (
                  <div key={i} className="border border-neutral-200 rounded-lg overflow-hidden bg-neutral-50">
                    <img src={src} alt={`Converted page ${i + 1}`} className="w-full h-auto" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.extractedText && (
            <div className="space-y-2">
              <h3 className="font-display text-sm font-semibold text-[#33333B]">Extracted Text Preview</h3>
              <pre className="p-4 bg-neutral-900 text-neutral-100 rounded-xl text-xs font-mono overflow-x-auto max-h-64 whitespace-pre-wrap">
                {result.extractedText}
              </pre>
            </div>
          )}

          {result.diffReport && (
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-[#33333B]">
                Side-by-Side Line Diff ({result.diffReport.leftName} vs. {result.diffReport.rightName})
              </h3>
              <div className="border border-neutral-200 rounded-xl overflow-hidden divide-y divide-neutral-100 text-xs font-mono">
                {result.diffReport.entries.map((entry, idx) => (
                  <div
                    key={idx}
                    className={`px-4 py-2 flex items-start gap-3 ${
                      entry.type === 'added'
                        ? 'bg-emerald-50 text-emerald-900'
                        : entry.type === 'removed'
                          ? 'bg-red-50 text-red-900'
                          : 'bg-white text-neutral-700'
                    }`}
                  >
                    <span className="font-bold shrink-0 w-4">
                      {entry.type === 'added' ? '+' : entry.type === 'removed' ? '-' : '·'}
                    </span>
                    <span>{entry.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* HTML Code Mode */}
          {tool.slug === 'html-to-pdf' && htmlTab === 'code' ? (
            <div className="space-y-3">
              <label htmlFor="html-code-editor" className="block text-sm font-semibold text-[#33333B]">
                HTML Markup Input
              </label>
              <textarea
                id="html-code-editor"
                rows={9}
                value={htmlCode}
                onChange={(e) => setHtmlCode(e.target.value)}
                className="w-full p-4 font-mono text-xs bg-neutral-950 text-neutral-100 rounded-xl border border-neutral-300"
              />
            </div>
          ) : !hasReadyInput && tool.slug !== 'compare-pdf' ? (
            <FileUploader
              tool={tool}
              loading={loadingFiles}
              onFilesSelected={ingestFiles}
              onLoadSample={handleLoadSample}
              onValidationError={setErrorMsg}
            />
          ) : null}

          {/* Compare PDF Dual Slot Workspace */}
          {tool.slug === 'compare-pdf' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-neutral-600">Load Original (A) and Revised (B) PDFs to compare.</p>
                <button
                  type="button"
                  onClick={handleLoadSample}
                  className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-neutral-300 hover:bg-neutral-50 text-neutral-700 font-semibold text-xs rounded-lg whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#E5322D]" />
                  Load Sample Revisions
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-5 border border-neutral-200 rounded-xl bg-[#FAFAFA] space-y-3">
                  <div className="text-xs font-semibold text-[#E5322D]">Document A (Original)</div>
                  <input
                    ref={compareLeftInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={(e) => {
                      if (e.target.files) ingestFiles([e.target.files[0]]);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  {docs[0] ? (
                    <div className="space-y-2">
                      <div className="text-sm font-semibold text-[#33333B] truncate">{docs[0].file.name}</div>
                      <div className="text-xs font-mono text-neutral-500 tabular-nums">
                        {docs[0].pageCount} page(s) · {formatBytes(docs[0].bytes.byteLength)}
                      </div>
                      {docs[0].thumbnails[0] && (
                        <img
                          src={docs[0].thumbnails[0]}
                          alt="Document A first page"
                          className="h-44 object-contain border border-neutral-200 rounded bg-white"
                        />
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => compareLeftInputRef.current?.click()}
                      className="w-full py-8 border border-dashed border-neutral-300 rounded-lg text-sm font-medium text-neutral-600 hover:border-[#E5322D]"
                    >
                      Upload Document A
                    </button>
                  )}
                </div>

                <div className="p-5 border border-neutral-200 rounded-xl bg-[#FAFAFA] space-y-3">
                  <div className="text-xs font-semibold text-[#E5322D]">Document B (Revised)</div>
                  <input
                    ref={compareRightInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const bytes = new Uint8Array(await f.arrayBuffer());
                      const { pageCount, thumbnails } = await renderPdfThumbnails(bytes);
                      setCompareRightDoc({ id: 'right', file: f, bytes, pageCount, thumbnails });
                    }}
                    className="hidden"
                  />
                  {compareRightDoc ? (
                    <div className="space-y-2">
                      <div className="text-sm font-semibold text-[#33333B] truncate">{compareRightDoc.file.name}</div>
                      <div className="text-xs font-mono text-neutral-500 tabular-nums">
                        {compareRightDoc.pageCount} page(s) · {formatBytes(compareRightDoc.bytes.byteLength)}
                      </div>
                      {compareRightDoc.thumbnails[0] && (
                        <img
                          src={compareRightDoc.thumbnails[0]}
                          alt="Document B first page"
                          className="h-44 object-contain border border-neutral-200 rounded bg-white"
                        />
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => compareRightInputRef.current?.click()}
                      className="w-full py-8 border border-dashed border-neutral-300 rounded-lg text-sm font-medium text-neutral-600 hover:border-[#E5322D]"
                    >
                      Upload Document B
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Loaded File Header Bar */}
          {hasReadyInput && tool.slug !== 'compare-pdf' && !(tool.slug === 'html-to-pdf' && htmlTab === 'code') && (
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200">
              <div className="flex items-center gap-3 min-w-0">
                <FileCheck2 className="w-5 h-5 text-[#E5322D] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#33333B] truncate">
                    {isImageInput
                      ? `${imageItems.length} image(s) queued`
                      : isOfficeInput
                        ? `${rawFiles.length} file(s): ${rawFiles.map((f) => f.name).join(', ')}`
                        : docs[0]?.encrypted
                          ? `${docs[0].file.name} · Password-protected PDF`
                          : `${docs.length} PDF(s) loaded · ${pages.length} total page(s)`}
                  </div>
                  <div className="text-xs font-mono text-neutral-500 tabular-nums">
                    {formatBytes(
                      isImageInput
                        ? imageItems.reduce((a, item) => a + item.file.size, 0)
                        : isOfficeInput
                          ? rawFiles.reduce((a, f) => a + f.size, 0)
                          : docs.reduce((a, d) => a + d.bytes.byteLength, 0)
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {tool.multiple && (
                  <button
                    type="button"
                    onClick={() => addMoreInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-neutral-300 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add Files
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetWorkspace}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-600 hover:text-[#E5322D] whitespace-nowrap"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Merge PDF / Organize PDF / Rotate PDF Interactive Page Grid */}
          {hasReadyInput && (tool.slug === 'merge-pdf' || tool.slug === 'organize-pdf' || tool.slug === 'rotate-pdf') && (
            <div className="space-y-4">
              {tool.slug === 'rotate-pdf' ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => rotateAllPages(90)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-neutral-100 hover:bg-neutral-200 rounded-lg text-neutral-800 whitespace-nowrap"
                  >
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Rotate All +90°
                  </button>
                  <button
                    type="button"
                    onClick={() => rotateAllPages(180)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-neutral-100 hover:bg-neutral-200 rounded-lg text-neutral-800 whitespace-nowrap"
                  >
                    Rotate All 180°
                  </button>
                  <button
                    type="button"
                    onClick={() => rotateAllPages(-90)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-neutral-100 hover:bg-neutral-200 rounded-lg text-neutral-800 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Rotate All -90°
                  </button>
                  <button
                    type="button"
                    onClick={resetAllRotations}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-600 hover:text-neutral-900 rounded-lg whitespace-nowrap"
                  >
                    Reset Angles
                  </button>
                </div>
              ) : (
                <p className="text-xs text-neutral-500">
                  Drag and drop thumbnails or use the arrow buttons to reorder pages across uploaded PDFs before merging.
                </p>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {pages.map((p, idx) => (
                  <div
                    key={p.id}
                    draggable={tool.slug !== 'rotate-pdf'}
                    onDragStart={() => setDraggedPageIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (draggedPageIdx !== null && draggedPageIdx !== idx) {
                        movePage(draggedPageIdx, idx);
                      }
                      setDraggedPageIdx(null);
                    }}
                    onDragEnd={() => setDraggedPageIdx(null)}
                    className={`border rounded-xl p-2.5 bg-[#FAFAFA] flex flex-col justify-between gap-2 transition-colors ${
                      tool.slug !== 'rotate-pdf' ? 'cursor-grab active:cursor-grabbing' : ''
                    } ${draggedPageIdx === idx ? 'border-[#E5322D] opacity-60' : 'border-neutral-200'}`}
                  >
                    <div className="aspect-[3/4] bg-white border border-neutral-200 rounded-lg overflow-hidden flex items-center justify-center">
                      {p.thumbnail ? (
                        <img
                          src={p.thumbnail}
                          alt={`${p.docName} page ${p.pageIndex + 1}`}
                          style={{ transform: `rotate(${p.rotation}deg)` }}
                          className="max-h-full max-w-full object-contain transition-transform duration-150"
                        />
                      ) : (
                        <span className="text-xs text-neutral-400">Page {p.pageIndex + 1}</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-xs text-neutral-600 font-mono tabular-nums gap-1">
                      <span className="truncate" title={`${p.docName} · Source page ${p.pageIndex + 1}`}>
                        #{idx + 1} · {p.docName}
                      </span>
                      {p.rotation !== 0 && <span className="text-[#E5322D] font-semibold shrink-0">{p.rotation}°</span>}
                    </div>
                    <div className="flex items-center justify-between gap-1 pt-1 border-t border-neutral-200">
                      {tool.slug !== 'rotate-pdf' && (
                        <>
                          <button
                            type="button"
                            onClick={() => movePage(idx, idx - 1)}
                            disabled={idx === 0}
                            aria-label={`Move page ${idx + 1} earlier`}
                            className="p-1.5 rounded hover:bg-neutral-200 disabled:opacity-30"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => movePage(idx, idx + 1)}
                            disabled={idx === pages.length - 1}
                            aria-label={`Move page ${idx + 1} later`}
                            className="p-1.5 rounded hover:bg-neutral-200 disabled:opacity-30"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {tool.slug === 'rotate-pdf' && (
                        <button
                          type="button"
                          onClick={() => rotateSinglePage(idx, -90)}
                          aria-label={`Rotate page ${idx + 1} counter-clockwise 90 degrees`}
                          className="p-1.5 rounded hover:bg-neutral-200"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => rotateSinglePage(idx, 90)}
                        aria-label={`Rotate page ${idx + 1} clockwise 90 degrees`}
                        className="p-1.5 rounded hover:bg-neutral-200"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                      {tool.slug !== 'rotate-pdf' && pages.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setPages((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`Remove page ${idx + 1}`}
                          className="p-1.5 rounded hover:bg-red-100 text-neutral-500 hover:text-[#E5322D]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Split PDF Options + Page Preview Strip */}
          {hasReadyInput && tool.slug === 'split-pdf' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setSplitMode('range')}
                  className={`p-4 text-left rounded-xl border transition-colors ${
                    splitMode === 'range'
                      ? 'border-[#E5322D] bg-[#E5322D]/5'
                      : 'border-neutral-200 bg-[#FAFAFA]'
                  }`}
                >
                  <div className="font-display text-sm font-semibold text-[#33333B]">Extract Custom Range</div>
                  <p className="text-xs text-neutral-600 mt-1">Export specific pages or ranges (e.g. 1-2, 4) into one PDF.</p>
                </button>
                <button
                  type="button"
                  onClick={() => setSplitMode('fixed-chunk')}
                  className={`p-4 text-left rounded-xl border transition-colors ${
                    splitMode === 'fixed-chunk'
                      ? 'border-[#E5322D] bg-[#E5322D]/5'
                      : 'border-neutral-200 bg-[#FAFAFA]'
                  }`}
                >
                  <div className="font-display text-sm font-semibold text-[#33333B]">Fixed Page Interval</div>
                  <p className="text-xs text-neutral-600 mt-1">Split PDF every N pages into separate bundles inside a ZIP.</p>
                </button>
                <button
                  type="button"
                  onClick={() => setSplitMode('every-page')}
                  className={`p-4 text-left rounded-xl border transition-colors ${
                    splitMode === 'every-page'
                      ? 'border-[#E5322D] bg-[#E5322D]/5'
                      : 'border-neutral-200 bg-[#FAFAFA]'
                  }`}
                >
                  <div className="font-display text-sm font-semibold text-[#33333B]">Split Every Page (ZIP)</div>
                  <p className="text-xs text-neutral-600 mt-1">Save each page as an individual PDF inside a ZIP archive.</p>
                </button>
              </div>

              {splitMode === 'range' && (
                <div className="flex flex-wrap items-end gap-4">
                  <div>
                    <label htmlFor="split-range-input" className="block text-xs font-semibold text-neutral-700 mb-1.5">
                      Page ranges (1–{docs[0]?.pageCount || 1})
                    </label>
                    <input
                      id="split-range-input"
                      type="text"
                      value={rangeText}
                      onChange={(e) => setRangeText(e.target.value)}
                      placeholder="e.g. 1-2, 4"
                      className="w-full sm:w-80 px-3 py-2 text-sm font-mono bg-white border border-neutral-300 rounded-lg"
                    />
                  </div>
                  <p className="text-xs text-neutral-500 pb-2">
                    Tip: Click any page thumbnail below to toggle it in your range.
                  </p>
                </div>
              )}

              {splitMode === 'fixed-chunk' && (
                <div>
                  <label htmlFor="split-chunk-input" className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Pages per split file (1–{docs[0]?.pageCount || 1})
                  </label>
                  <input
                    id="split-chunk-input"
                    type="number"
                    min={1}
                    max={docs[0]?.pageCount || 1}
                    value={chunkSize}
                    onChange={(e) => setChunkSize(Math.max(1, Number(e.target.value)))}
                    className="w-36 px-3 py-2 text-sm font-mono bg-white border border-neutral-300 rounded-lg"
                  />
                </div>
              )}

              {pages.length > 0 && (() => {
                const parsed = splitMode === 'range' ? parsePageRange(rangeText, docs[0]?.pageCount || pages.length) : null;
                const activeSet = new Set(parsed && !parsed.error ? parsed.indices : []);
                return (
                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-3 pt-1">
                    {pages.map((p, idx) => {
                      const inRange = splitMode === 'range' && activeSet.has(idx);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            if (splitMode !== 'range') setSplitMode('range');
                            toggleSplitRangePage(idx + 1);
                          }}
                          className={`p-2 rounded-lg border text-left transition-colors ${
                            inRange
                              ? 'border-[#E5322D] bg-[#E5322D]/5'
                              : 'border-neutral-200 bg-[#FAFAFA] hover:border-[#E5322D]'
                          }`}
                        >
                          <div className="aspect-[3/4] bg-white rounded border border-neutral-200 overflow-hidden mb-1.5">
                            {p.thumbnail && (
                              <img src={p.thumbnail} alt={`Page ${idx + 1}`} className="w-full h-full object-contain" />
                            )}
                          </div>
                          <div className="flex items-center justify-between text-xs font-mono font-semibold tabular-nums">
                            <span className={inRange ? 'text-[#E5322D]' : 'text-neutral-700'}>Page {idx + 1}</span>
                            {inRange && <span className="text-[#E5322D]">In</span>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

          {/* Visual Page Selection (Remove Pages / Extract Pages) */}
          {hasReadyInput && (tool.slug === 'remove-pages' || tool.slug === 'extract-pages') && (
            <div className="space-y-3">
              <p className="text-xs font-medium text-neutral-600">
                {tool.slug === 'remove-pages'
                  ? 'Click page thumbnails to mark them for removal:'
                  : 'Click page thumbnails to select which pages to extract:'}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
                {pages.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePageSelection(idx)}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      p.selected
                        ? tool.slug === 'remove-pages'
                          ? 'border-[#E5322D] bg-red-50'
                          : 'border-[#E5322D] bg-[#E5322D]/5'
                        : 'border-neutral-200 bg-white'
                    }`}
                  >
                    <div className="aspect-[3/4] bg-neutral-50 rounded border border-neutral-200 overflow-hidden mb-2">
                      {p.thumbnail && (
                        <img src={p.thumbnail} alt={`Page ${idx + 1}`} className="w-full h-full object-contain" />
                      )}
                    </div>
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="font-mono tabular-nums">Page {idx + 1}</span>
                      <span
                        className={
                          p.selected
                            ? tool.slug === 'remove-pages'
                              ? 'text-[#E5322D]'
                              : 'text-[#E5322D]'
                            : 'text-neutral-400'
                        }
                      >
                        {p.selected ? (tool.slug === 'remove-pages' ? 'Remove' : 'Keep') : '—'}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Compress PDF Presets + First-Page Preview */}
          {hasReadyInput && tool.slug === 'compress-pdf' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(['extreme', 'recommended', 'less'] as CompressionLevel[]).map((lvl) => {
                  const preset = COMPRESSION_PRESETS[lvl];
                  const active = compressionLevel === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setCompressionLevel(lvl)}
                      className={`p-4 text-left rounded-xl border transition-colors ${
                        active ? 'border-[#E5322D] bg-[#E5322D]/5' : 'border-neutral-200 bg-[#FAFAFA]'
                      }`}
                    >
                      <div className="font-display text-sm font-semibold text-[#33333B]">{preset.label}</div>
                      <p className="text-xs text-neutral-600 mt-1 leading-relaxed">{preset.description}</p>
                    </button>
                  );
                })}
              </div>

              {pages.length > 0 && (
                <div className="flex items-center gap-3 overflow-x-auto pb-1">
                  {pages.slice(0, 6).map((p, idx) => (
                    <div
                      key={p.id}
                      className="w-20 shrink-0 border border-neutral-200 rounded-lg p-1.5 bg-[#FAFAFA] text-center"
                    >
                      <div className="aspect-[3/4] bg-white rounded overflow-hidden mb-1">
                        {p.thumbnail && (
                          <img src={p.thumbnail} alt={`Page ${idx + 1}`} className="w-full h-full object-contain" />
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-neutral-500 tabular-nums">P{idx + 1}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* OCR PDF Options */}
          {hasReadyInput && tool.slug === 'ocr-pdf' && (
            <div className="max-w-xs">
              <label htmlFor="ocr-lang" className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Document Language
              </label>
              <select
                id="ocr-lang"
                value={ocrLang}
                onChange={(e) => setOcrLang(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
              >
                <option value="eng">English (eng)</option>
                <option value="spa">Spanish (spa)</option>
                <option value="fra">French (fra)</option>
                <option value="deu">German (deu)</option>
                <option value="por">Portuguese (por)</option>
                <option value="ita">Italian (ita)</option>
                <option value="ind">Indonesian (ind)</option>
              </select>
            </div>
          )}

          {/* JPG to PDF Image Thumbnails & Layout Settings */}
          {hasReadyInput && tool.slug === 'jpg-to-pdf' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#FAFAFA] p-4 rounded-xl border border-neutral-200">
                <div>
                  <label htmlFor="img-size" className="block text-xs font-semibold text-neutral-700 mb-1">
                    Page Size
                  </label>
                  <select
                    id="img-size"
                    value={imgPageSize}
                    onChange={(e) => setImgPageSize(e.target.value as 'a4' | 'letter' | 'fit')}
                    className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                  >
                    <option value="a4">A4 (210 × 297 mm)</option>
                    <option value="letter">US Letter (8.5 × 11 in)</option>
                    <option value="fit">Fit Image Dimensions</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="img-orient" className="block text-xs font-semibold text-neutral-700 mb-1">
                    Orientation
                  </label>
                  <select
                    id="img-orient"
                    value={imgOrientation}
                    onChange={(e) => setImgOrientation(e.target.value as 'portrait' | 'landscape')}
                    disabled={imgPageSize === 'fit'}
                    className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg disabled:opacity-50"
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="img-margin" className="block text-xs font-semibold text-neutral-700 mb-1">
                    Margin
                  </label>
                  <select
                    id="img-margin"
                    value={imgMargin}
                    onChange={(e) => setImgMargin(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                  >
                    <option value={0}>No Margin (0 pt)</option>
                    <option value={24}>Small Margin (24 pt)</option>
                    <option value={48}>Wide Margin (48 pt)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {imageItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="border border-neutral-200 rounded-xl p-2.5 bg-[#FAFAFA] flex flex-col justify-between gap-2"
                  >
                    <div className="aspect-[4/3] bg-white border border-neutral-200 rounded-lg overflow-hidden flex items-center justify-center">
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-neutral-600 font-mono tabular-nums gap-2">
                      <span className="truncate" title={item.file.name}>
                        #{idx + 1} · {item.file.name}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-neutral-200">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveImageItem(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move image ${idx + 1} earlier`}
                          className="p-1.5 rounded hover:bg-neutral-200 disabled:opacity-30"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveImageItem(idx, 1)}
                          disabled={idx === imageItems.length - 1}
                          aria-label={`Move image ${idx + 1} later`}
                          className="p-1.5 rounded hover:bg-neutral-200 disabled:opacity-30"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeImageItem(item.id)}
                        aria-label={`Remove ${item.file.name}`}
                        className="p-1.5 rounded hover:bg-red-100 text-neutral-500 hover:text-[#E5322D]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* PDF to JPG Options */}
          {hasReadyInput && tool.slug === 'pdf-to-jpg' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
              <button
                type="button"
                onClick={() => setJpgDpiScale(1.5)}
                className={`p-4 text-left rounded-xl border ${
                  jpgDpiScale === 1.5 ? 'border-[#E5322D] bg-[#E5322D]/5' : 'border-neutral-200 bg-[#FAFAFA]'
                }`}
              >
                <div className="font-display text-sm font-semibold text-[#33333B]">Standard Web (150 DPI)</div>
                <p className="text-xs text-neutral-600 mt-1">Lightweight JPGs optimized for fast email sharing.</p>
              </button>
              <button
                type="button"
                onClick={() => setJpgDpiScale(2.5)}
                className={`p-4 text-left rounded-xl border ${
                  jpgDpiScale === 2.5 ? 'border-[#E5322D] bg-[#E5322D]/5' : 'border-neutral-200 bg-[#FAFAFA]'
                }`}
              >
                <div className="font-display text-sm font-semibold text-[#33333B]">High Resolution (250 DPI)</div>
                <p className="text-xs text-neutral-600 mt-1">Crisp detail ideal for presentations and design assets.</p>
              </button>
            </div>
          )}

          {/* Add Page Numbers Options */}
          {hasReadyInput && tool.slug === 'add-page-numbers' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 bg-[#FAFAFA] p-4 rounded-xl border border-neutral-200">
              <div>
                <label htmlFor="pn-pos" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Position
                </label>
                <select
                  id="pn-pos"
                  value={pageNumPos}
                  onChange={(e) =>
                    setPageNumPos(
                      e.target.value as 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right'
                    )
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                >
                  <option value="bottom-center">Bottom Center</option>
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="top-center">Top Center</option>
                  <option value="top-right">Top Right</option>
                </select>
              </div>
              <div>
                <label htmlFor="pn-format" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Format
                </label>
                <select
                  id="pn-format"
                  value={pageNumFormat}
                  onChange={(e) => setPageNumFormat(e.target.value as 'number-only' | 'page-x-of-n')}
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                >
                  <option value="page-x-of-n">Page 1 of N</option>
                  <option value="number-only">1, 2, 3...</option>
                </select>
              </div>
              <div>
                <label htmlFor="pn-start" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Start Number
                </label>
                <input
                  id="pn-start"
                  type="number"
                  min={1}
                  value={pageNumStart}
                  onChange={(e) => setPageNumStart(Math.max(1, Number(e.target.value)))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-neutral-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="pn-size" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Font Size (pt)
                </label>
                <input
                  id="pn-size"
                  type="number"
                  min={8}
                  max={24}
                  value={pageNumSize}
                  onChange={(e) => setPageNumSize(Math.max(8, Math.min(24, Number(e.target.value))))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-neutral-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {/* Watermark Options */}
          {hasReadyInput && tool.slug === 'watermark-pdf' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-[#FAFAFA] p-4 rounded-xl border border-neutral-200">
              <div>
                <label htmlFor="wm-text" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Watermark Text
                </label>
                <input
                  id="wm-text"
                  type="text"
                  value={watermarkText}
                  onChange={(e) => setWatermarkText(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="wm-opacity" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Opacity ({Math.round(watermarkOpacity * 100)}%)
                </label>
                <input
                  id="wm-opacity"
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.05}
                  value={watermarkOpacity}
                  onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                  className="w-full accent-[#E5322D] mt-2"
                />
              </div>
              <div>
                <label htmlFor="wm-rot" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Rotation Angle
                </label>
                <select
                  id="wm-rot"
                  value={watermarkRotation}
                  onChange={(e) => setWatermarkRotation(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                >
                  <option value={-35}>Diagonal (-35°)</option>
                  <option value={45}>Diagonal (+45°)</option>
                  <option value={0}>Horizontal (0°)</option>
                </select>
              </div>
              <div>
                <label htmlFor="wm-color" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Stamp Color &amp; Size
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="wm-color"
                    value={watermarkColor}
                    onChange={(e) => setWatermarkColor(e.target.value)}
                    className="flex-1 px-2.5 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                  >
                    <option value="#E5322D">Crimson Red</option>
                    <option value="#33333B">Charcoal Black</option>
                    <option value="#6B7280">Neutral Gray</option>
                  </select>
                  <input
                    type="number"
                    aria-label="Watermark font size"
                    min={18}
                    max={84}
                    value={watermarkSize}
                    onChange={(e) => setWatermarkSize(Number(e.target.value))}
                    className="w-16 px-2 py-2 text-sm font-mono bg-white border border-neutral-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Protect / Unlock Password Input */}
          {hasReadyInput && (tool.slug === 'protect-pdf' || tool.slug === 'unlock-pdf') && (
            <div className="max-w-md bg-[#FAFAFA] p-4 rounded-xl border border-neutral-200">
              <label htmlFor="pdf-password" className="block text-xs font-semibold text-neutral-700 mb-1.5">
                {tool.slug === 'protect-pdf'
                  ? 'Set PDF Encryption Password (RC4 128-bit)'
                  : docs[0]?.encrypted
                    ? 'Password-Protected PDF Detected — Enter Password to Decrypt'
                    : 'Enter PDF Password to Unlock'}
              </label>
              <div className="relative flex items-center">
                <input
                  id="pdf-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter strong password..."
                  className="w-full pr-10 pl-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 text-neutral-500 hover:text-neutral-800"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {/* Interactive Canvas Overlay Panel (Edit / Sign / Redact / Crop) */}
          {hasReadyInput && isOverlayTool && docs[0] && (
            <CanvasOverlayPanel
              slug={tool.slug as 'edit-pdf' | 'sign-pdf' | 'redact-pdf' | 'crop-pdf'}
              pdfBytes={docs[0].bytes}
              pageCount={docs[0].pageCount}
              annotations={annotations}
              onChangeAnnotations={setAnnotations}
              cropMargins={cropMargins}
              onChangeCropMargins={setCropMargins}
            />
          )}

          {/* Progress Bar */}
          {processing && (
            <div className="space-y-1.5" role="status" aria-live="polite">
              <div className="flex justify-between text-xs font-medium text-neutral-600">
                <span>{isWorkerTool ? ({ uploading: 'Uploading file…', queued: 'Waiting in queue…', analyzing: 'Analyzing document…', converting: 'Converting document…', finalizing: 'Finalizing file…', downloading: 'Retrieving result…' } as const)[workerStage] : 'Processing in browser...'}</span>
                {!isWorkerTool && <span className="font-mono tabular-nums">{progress}%</span>}
              </div>
              {!isWorkerTool && (
                <div className="w-full h-2 bg-neutral-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#E5322D] transition-all duration-200"
                    style={{ width: `${Math.max(8, progress)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Error Alert */}
          {errorMsg && (
            <div role="alert" className="p-3.5 bg-red-50 border border-red-200 text-red-800 text-sm rounded-xl">
              {errorMsg}
            </div>
          )}

          {/* Primary Action Button */}
          {hasReadyInput && (
            <div className="pt-2 flex items-center justify-end">
              <button
                type="button"
                onClick={handleRunTool}
                disabled={processing}
                className="inline-flex items-center gap-2 px-7 py-3.5 bg-[#E5322D] hover:bg-[#C92622] disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors whitespace-nowrap"
              >
                {processing && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {processing ? 'Processing...' : tool.actionLabel}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
