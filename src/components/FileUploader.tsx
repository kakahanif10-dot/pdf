import { useRef, useState } from 'react';
import { Loader2, Sparkles, UploadCloud } from 'lucide-react';
import { PdfToolDefinition } from '../data/tools';
import { validateAcceptedFiles } from '../lib/pdfUtils';
import { WORKER_TOOLS } from '../lib/conversionWorker';

export interface FileUploaderProps {
  tool: PdfToolDefinition;
  loading?: boolean;
  compact?: boolean;
  onFilesSelected: (files: File[]) => void;
  onLoadSample: () => void;
  onValidationError?: (message: string) => void;
}

export function FileUploader({
  tool,
  loading = false,
  compact = false,
  onFilesSelected,
  onLoadSample,
  onValidationError,
}: FileUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isImageInput = tool.slug === 'jpg-to-pdf';
  const isPdfPrimary = tool.accept.includes('.pdf');

  function handleIncoming(list: FileList | null) {
    if (!list || list.length === 0) return;
    const raw = Array.from(list);
    const { valid, rejectedNames } = validateAcceptedFiles(raw, tool.accept);

    if (rejectedNames.length > 0 && valid.length === 0) {
      onValidationError?.(
        `Unsupported file format (${rejectedNames.join(', ')}). Accepted: ${tool.accept.replace(/,[a-z]+\/[a-z0-9.+-]+/gi, '')}`
      );
      return;
    }

    if (rejectedNames.length > 0) {
      onValidationError?.(`Skipped unsupported file(s): ${rejectedNames.join(', ')}`);
    }

    const selected = tool.multiple || tool.slug === 'compare-pdf' ? valid : [valid[0]];
    onFilesSelected(selected);
  }

  return (
    <div
      onDragEnter={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleIncoming(e.dataTransfer.files);
      }}
      data-testid="file-uploader-dropzone"
      className={`border-2 border-dashed rounded-xl text-center transition-colors ${
        compact ? 'p-6 sm:p-8' : 'p-8 sm:p-14'
      } ${
        isDragging
          ? 'border-[#E5322D] bg-[#E5322D]/5'
          : 'border-neutral-300 bg-[#FAFAFA] hover:border-neutral-400'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={tool.accept}
        multiple={tool.multiple || tool.slug === 'compare-pdf'}
        onChange={(e) => {
          handleIncoming(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
        aria-label={`Upload files for ${tool.name}`}
      />

      <div className="mx-auto w-14 h-14 rounded-2xl bg-[#E5322D]/10 text-[#E5322D] flex items-center justify-center mb-4">
        {loading ? (
          <Loader2 className="w-7 h-7 animate-spin" aria-hidden="true" />
        ) : (
          <UploadCloud className="w-7 h-7" aria-hidden="true" />
        )}
      </div>

      <h2 className="font-display text-lg sm:text-xl font-bold text-[#33333B]">
        {isDragging
          ? 'Release to load files'
          : `Drop your ${isImageInput ? 'images' : isPdfPrimary ? 'PDF file' : 'document'} here`}
      </h2>

      <p className="text-sm text-neutral-500 mt-1 max-w-md mx-auto">
        {tool.multiple
          ? 'Select multiple files or drag and drop in any order. All processing stays inside your browser.'
          : 'Select a file from your device or test immediately with our built-in sample document.'}
      </p>

      <div className="mt-3 text-xs text-neutral-500 font-mono">
        {WORKER_TOOLS.has(tool.slug) ? 'Server processing · Max 50 MB' : isImageInput ? 'JPG · PNG · WEBP' : isPdfPrimary ? 'PDF · Client-side processing' : 'Document'}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-6 py-3 bg-[#E5322D] hover:bg-[#C92622] disabled:opacity-60 text-white font-semibold text-sm rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <UploadCloud className="w-4 h-4" aria-hidden="true" />
          )}
          {loading ? 'Reading File...' : `Select File${tool.multiple ? 's' : ''}`}
        </button>

        <button
          type="button"
          onClick={onLoadSample}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-3 bg-white border border-neutral-300 hover:bg-neutral-50 disabled:opacity-60 text-[#33333B] font-semibold text-sm rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-4 h-4 text-[#E5322D]" aria-hidden="true" />
          Try with Sample File
        </button>
      </div>
    </div>
  );
}
