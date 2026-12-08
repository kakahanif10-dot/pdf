import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Eraser, Trash2 } from 'lucide-react';
import { OverlayAnnotation, renderSinglePageDataUrl } from '../lib/pdfEngine';

interface CanvasOverlayPanelProps {
  slug: 'edit-pdf' | 'sign-pdf' | 'redact-pdf' | 'crop-pdf';
  pdfBytes: Uint8Array;
  pageCount: number;
  annotations: OverlayAnnotation[];
  onChangeAnnotations: (next: OverlayAnnotation[]) => void;
  cropMargins: { top: number; right: number; bottom: number; left: number };
  onChangeCropMargins: (next: { top: number; right: number; bottom: number; left: number }) => void;
}

export function CanvasOverlayPanel({
  slug,
  pdfBytes,
  pageCount,
  annotations,
  onChangeAnnotations,
  cropMargins,
  onChangeCropMargins,
}: CanvasOverlayPanelProps) {
  const [activePage, setActivePage] = useState(1);
  const [pageDataUrl, setPageDataUrl] = useState<string>('');
  const [editMode, setEditMode] = useState<'text' | 'highlight'>('text');
  const [noteText, setNoteText] = useState('Approved for Release');
  const [redactWidthPct, setRedactWidthPct] = useState(28);

  // Signature state
  const [sigTab, setSigTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [typedName, setTypedName] = useState('Alex Mercer');
  const [signatureDataUrl, setSignatureDataUrl] = useState<string>('');
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    let active = true;
    renderSinglePageDataUrl(pdfBytes, activePage, 1.3).then((url) => {
      if (active) setPageDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [pdfBytes, activePage]);

  // Initialize typed signature PNG automatically when typedName changes in type mode
  useEffect(() => {
    if (slug !== 'sign-pdf' || sigTab !== 'type') return;
    const canvas = document.createElement('canvas');
    canvas.width = 420;
    canvas.height = 120;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#1F1F24';
    ctx.font = 'italic 44px Georgia, serif';
    ctx.fillText(typedName.trim() || 'Signature', 18, 76);
    setSignatureDataUrl(canvas.toDataURL('image/png'));
  }, [slug, sigTab, typedName]);

  const handleSigPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    ctx.strokeStyle = '#1F1F24';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(
      ((e.clientX - rect.left) / rect.width) * canvas.width,
      ((e.clientY - rect.top) / rect.height) * canvas.height
    );
  };

  const handleSigPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineTo(
      ((e.clientX - rect.left) / rect.width) * canvas.width,
      ((e.clientY - rect.top) / rect.height) * canvas.height
    );
    ctx.stroke();
  };

  const handleSigPointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (sigCanvasRef.current) {
      setSignatureDataUrl(sigCanvasRef.current.toDataURL('image/png'));
    }
  };

  const clearSignaturePad = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setSignatureDataUrl('');
  };

  const handleUploadSignature = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setSignatureDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handlePreviewClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (slug === 'crop-pdf') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xRatio = Math.max(0.02, Math.min(0.85, (e.clientX - rect.left) / rect.width));
    const yRatio = Math.max(0.02, Math.min(0.9, (e.clientY - rect.top) / rect.height));
    const id = `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (slug === 'edit-pdf') {
      if (editMode === 'text') {
        if (!noteText.trim()) return;
        onChangeAnnotations([
          ...annotations,
          { id, pageIndex: activePage - 1, type: 'text', xRatio, yRatio, wRatio: 0.35, hRatio: 0.05, text: noteText.trim() },
        ]);
      } else {
        onChangeAnnotations([
          ...annotations,
          { id, pageIndex: activePage - 1, type: 'highlight', xRatio, yRatio, wRatio: 0.28, hRatio: 0.035 },
        ]);
      }
    } else if (slug === 'redact-pdf') {
      onChangeAnnotations([
        ...annotations,
        { id, pageIndex: activePage - 1, type: 'redact', xRatio, yRatio, wRatio: redactWidthPct / 100, hRatio: 0.04 },
      ]);
    } else if (slug === 'sign-pdf') {
      if (!signatureDataUrl) return;
      onChangeAnnotations([
        ...annotations,
        { id, pageIndex: activePage - 1, type: 'signature', xRatio, yRatio, wRatio: 0.28, hRatio: 0.09, imageDataUrl: signatureDataUrl },
      ]);
    }
  };

  const pageAnnotations = annotations.filter((a) => a.pageIndex === activePage - 1);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Controls Column */}
      <div className="lg:col-span-5 space-y-4 bg-[#FAFAFA] border border-neutral-200 rounded-xl p-5">
        {slug === 'edit-pdf' && (
          <div className="space-y-4">
            <h3 className="font-display font-semibold text-[#33333B]">Annotation Tools</h3>
            <div className="grid grid-cols-2 gap-2 p-1 bg-neutral-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setEditMode('text')}
                className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                  editMode === 'text' ? 'bg-white text-[#1F1F24] shadow-sm' : 'text-neutral-600'
                }`}
              >
                Add Text
              </button>
              <button
                type="button"
                onClick={() => setEditMode('highlight')}
                className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                  editMode === 'highlight' ? 'bg-white text-[#1F1F24] shadow-sm' : 'text-neutral-600'
                }`}
              >
                Highlight Area
              </button>
            </div>
            {editMode === 'text' && (
              <div>
                <label htmlFor="edit-note-input" className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Text to place on click
                </label>
                <input
                  id="edit-note-input"
                  type="text"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                />
              </div>
            )}
            <p className="text-xs text-neutral-600">
              Click anywhere on the page preview on the right to place your {editMode === 'text' ? 'text note' : 'highlight bar'}.
            </p>
          </div>
        )}

        {slug === 'redact-pdf' && (
          <div className="space-y-4">
            <h3 className="font-display font-semibold text-[#33333B]">Redaction Box Settings</h3>
            <div>
              <label htmlFor="redact-width" className="flex justify-between text-xs font-medium text-neutral-700 mb-1.5">
                <span>Box Width</span>
                <span className="font-mono tabular-nums">{redactWidthPct}%</span>
              </label>
              <input
                id="redact-width"
                type="range"
                min={10}
                max={60}
                value={redactWidthPct}
                onChange={(e) => setRedactWidthPct(Number(e.target.value))}
                className="w-full accent-[#E5322D]"
              />
            </div>
            <p className="text-xs text-neutral-600">
              Click directly over confidential text or figures in the preview to place permanent black redaction blocks.
            </p>
          </div>
        )}

        {slug === 'sign-pdf' && (
          <div className="space-y-4">
            <h3 className="font-display font-semibold text-[#33333B]">Create Signature</h3>
            <div className="grid grid-cols-3 gap-1 p-1 bg-neutral-200/70 rounded-lg">
              {(['draw', 'type', 'upload'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSigTab(tab)}
                  className={`py-1.5 px-2 rounded-md text-xs font-semibold capitalize transition-colors ${
                    sigTab === tab ? 'bg-white text-[#1F1F24] shadow-sm' : 'text-neutral-600'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {sigTab === 'draw' && (
              <div className="space-y-2">
                <div className="bg-white border border-neutral-300 rounded-lg overflow-hidden">
                  <canvas
                    ref={sigCanvasRef}
                    width={360}
                    height={120}
                    onPointerDown={handleSigPointerDown}
                    onPointerMove={handleSigPointerMove}
                    onPointerUp={handleSigPointerUp}
                    onPointerLeave={handleSigPointerUp}
                    className="w-full h-28 touch-none cursor-crosshair"
                  />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-neutral-500">Draw above, then click page to stamp</span>
                  <button
                    type="button"
                    onClick={clearSignaturePad}
                    className="inline-flex items-center gap-1 text-neutral-600 hover:text-[#E5322D] font-medium"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    Clear
                  </button>
                </div>
              </div>
            )}

            {sigTab === 'type' && (
              <div className="space-y-2">
                <label htmlFor="typed-sig" className="block text-xs font-medium text-neutral-700">
                  Type full name
                </label>
                <input
                  id="typed-sig"
                  type="text"
                  value={typedName}
                  onChange={(e) => setTypedName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                />
                {signatureDataUrl && (
                  <div className="p-2 bg-white border border-neutral-200 rounded-lg">
                    <img src={signatureDataUrl} alt="Typed signature preview" className="h-12 object-contain" />
                  </div>
                )}
              </div>
            )}

            {sigTab === 'upload' && (
              <div className="space-y-2">
                <label htmlFor="upload-sig" className="block text-xs font-medium text-neutral-700">
                  Upload PNG/JPG signature image
                </label>
                <input
                  id="upload-sig"
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={handleUploadSignature}
                  className="block w-full text-xs text-neutral-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-[#1F1F24]/10 file:text-[#1F1F24] file:font-semibold"
                />
              </div>
            )}

            <p className="text-xs text-neutral-600">
              Click anywhere on the page preview to stamp your signature on Page {activePage}.
            </p>
          </div>
        )}

        {slug === 'crop-pdf' && (
          <div className="space-y-4">
            <h3 className="font-display font-semibold text-[#33333B]">Trim Margins (Points)</h3>
            <div className="grid grid-cols-2 gap-3">
              {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                <div key={side}>
                  <label htmlFor={`crop-${side}`} className="block text-xs font-medium text-neutral-700 capitalize mb-1">
                    {side} ({cropMargins[side]} pt)
                  </label>
                  <input
                    id={`crop-${side}`}
                    type="range"
                    min={0}
                    max={150}
                    value={cropMargins[side]}
                    onChange={(e) =>
                      onChangeCropMargins({ ...cropMargins, [side]: Number(e.target.value) })
                    }
                    className="w-full accent-[#1F1F24]"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Placed items list */}
        {slug !== 'crop-pdf' && (
          <div className="pt-3 border-t border-neutral-200 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-neutral-700">
              <span>Placed Elements ({annotations.length})</span>
              {annotations.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeAnnotations([])}
                  className="text-[#E5322D] hover:underline"
                >
                  Clear All
                </button>
              )}
            </div>
            {annotations.length === 0 ? (
              <p className="text-xs text-neutral-500">No items placed yet. Click on the preview canvas.</p>
            ) : (
              <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                {annotations.map((ann, idx) => (
                  <li
                    key={ann.id}
                    className="flex items-center justify-between text-xs bg-white px-2.5 py-1.5 rounded-lg border border-neutral-200"
                  >
                    <span className="truncate text-neutral-700">
                      #{idx + 1} · P{ann.pageIndex + 1} · {ann.type}
                      {ann.text ? `: "${ann.text}"` : ''}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove element ${idx + 1}`}
                      onClick={() => onChangeAnnotations(annotations.filter((a) => a.id !== ann.id))}
                      className="text-neutral-400 hover:text-[#E5322D] p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Interactive Page Preview */}
      <div className="lg:col-span-7 bg-neutral-100 border border-neutral-200 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-medium text-neutral-600 font-mono tabular-nums">
            Page {activePage} of {pageCount}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={activePage <= 1}
              onClick={() => setActivePage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
              className="p-1.5 rounded-lg bg-white border border-neutral-200 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={activePage >= pageCount}
              onClick={() => setActivePage((p) => Math.min(pageCount, p + 1))}
              aria-label="Next page"
              className="p-1.5 rounded-lg bg-white border border-neutral-200 disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="relative mx-auto max-w-md bg-white shadow-sm border border-neutral-300 overflow-hidden">
          <button
            type="button"
            onClick={handlePreviewClick}
            aria-label={`Interactive PDF page ${activePage} canvas`}
            className={`relative block w-full text-left ${slug === 'crop-pdf' ? 'cursor-default' : 'cursor-crosshair'}`}
          >
            {pageDataUrl ? (
              <img src={pageDataUrl} alt={`Page ${activePage} preview`} className="w-full h-auto block select-none" />
            ) : (
              <div className="aspect-[595/842] bg-neutral-50 flex items-center justify-center text-xs text-neutral-400">
                Rendering page preview...
              </div>
            )}

            {/* Crop overlay visualization */}
            {slug === 'crop-pdf' && (
              <div
                aria-hidden="true"
                className="absolute border-2 border-dashed border-[#E5322D] bg-[#1F1F24]/5 pointer-events-none"
                style={{
                  top: `${(cropMargins.top / 842) * 100}%`,
                  right: `${(cropMargins.right / 595) * 100}%`,
                  bottom: `${(cropMargins.bottom / 842) * 100}%`,
                  left: `${(cropMargins.left / 595) * 100}%`,
                }}
              />
            )}

            {/* Placed overlay annotations */}
            {pageAnnotations.map((ann) => (
              <div
                key={ann.id}
                aria-hidden="true"
                style={{
                  left: `${ann.xRatio * 100}%`,
                  top: `${ann.yRatio * 100}%`,
                  width: `${ann.wRatio * 100}%`,
                  height: `${ann.hRatio * 100}%`,
                }}
                className={`absolute pointer-events-none flex items-center ${
                  ann.type === 'redact'
                    ? 'bg-black'
                    : ann.type === 'highlight'
                      ? 'bg-amber-300/50'
                      : ann.type === 'text'
                        ? 'text-[#1F1F24] font-bold text-xs whitespace-nowrap'
                        : ''
                }`}
              >
                {ann.type === 'text' && <span>{ann.text}</span>}
                {ann.type === 'signature' && ann.imageDataUrl && (
                  <img src={ann.imageDataUrl} alt="" className="w-full h-full object-contain" />
                )}
              </div>
            ))}
          </button>
        </div>
      </div>
    </div>
  );
}
