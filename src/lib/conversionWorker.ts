import type { ProcessResult } from './pdf-engine/types';
import { sanitizeOutputName, type CompressionLevel } from './pdfUtils';

export const WORKER_TOOLS = new Set([
  'pdf-to-word', 'pdf-to-excel', 'word-to-pdf', 'excel-to-pdf',
  'powerpoint-to-pdf', 'compress-pdf', 'ocr-pdf',
]);

const MAX_INPUT_BYTES = 50 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 100 * 1024 * 1024;
const RESULT_TYPES: Record<string, { mime: string; extension: string }> = {
  'pdf-to-word': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', extension: 'docx' },
  'pdf-to-excel': { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx' },
  'word-to-pdf': { mime: 'application/pdf', extension: 'pdf' },
  'excel-to-pdf': { mime: 'application/pdf', extension: 'pdf' },
  'powerpoint-to-pdf': { mime: 'application/pdf', extension: 'pdf' },
  'compress-pdf': { mime: 'application/pdf', extension: 'pdf' },
  'ocr-pdf': { mime: 'application/pdf', extension: 'pdf' },
};
const PRESETS: Record<CompressionLevel, string> = { extreme: 'screen', recommended: 'ebook', less: 'printer' };
const LANGUAGES = new Set(['eng', 'spa', 'fra', 'deu', 'por', 'ita', 'ind']);

export type WorkerStage = 'uploading' | 'queued' | 'analyzing' | 'converting' | 'finalizing' | 'downloading';

export function workerUrl(value: string | undefined): string {
  if (!value) throw new Error('The conversion service is not configured yet. Your file has not been uploaded.');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('The conversion service address is invalid.'); }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('The conversion service must use a secure HTTPS origin.');
  }
  return url.origin;
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Cancelled', 'AbortError'));
    const timer = window.setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
    const abort = () => { clearTimeout(timer); reject(new DOMException('Cancelled', 'AbortError')); };
    signal.addEventListener('abort', abort, { once: true });
  });
}

async function request(url: string, init: RequestInit): Promise<Response> {
  const response = await fetch(url, { ...init, credentials: 'omit', cache: 'no-store', redirect: 'error' });
  if (!response.ok) {
    if (response.status === 413) throw new Error('The file exceeds the 50 MB limit.');
    if (response.status === 404) throw new Error('The conversion job is unavailable or has expired.');
    if (response.status === 503 || response.status === 429) throw new Error('The conversion service is busy. Please try again later.');
    throw new Error('The conversion service could not process this request.');
  }
  return response;
}

export async function runWorkerConversion(options: {
  operation: string;
  file: File;
  compression?: CompressionLevel;
  language?: string;
  signal: AbortSignal;
  onStage: (stage: WorkerStage) => void;
  baseUrl?: string;
}): Promise<ProcessResult> {
  const { operation, file, signal, onStage } = options;
  const output = RESULT_TYPES[operation];
  if (!output) throw new Error('This operation is not supported by the conversion worker.');
  if (!file.size || file.size > MAX_INPUT_BYTES) throw new Error('Choose a non-empty file no larger than 50 MB.');
  if (operation === 'ocr-pdf' && !LANGUAGES.has(options.language || 'eng')) throw new Error('This OCR language is not supported.');
  const base = workerUrl(options.baseUrl ?? import.meta.env.VITE_CONVERSION_WORKER_URL);
  const params = new URLSearchParams();
  if (operation === 'compress-pdf') params.set('preset', PRESETS[options.compression || 'recommended']);
  if (operation === 'ocr-pdf') params.set('language', options.language || 'eng');
  const query = params.size ? `?${params}` : '';
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20 * 60 * 1000);
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted) controller.abort();
  try {
    onStage('uploading');
    const response = await request(`${base}/jobs/${operation}${query}`, {
      method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file, signal: controller.signal,
    });
    const job = await response.json();
    if (!/^[a-f0-9]{32}$/.test(job.id) || !/^[A-Za-z0-9_-]{43}$/.test(job.token)) throw new Error('The conversion service returned an invalid job.');
    const headers = { Authorization: `Bearer ${job.token}` };
    onStage('queued');
    while (true) {
      const state = await (await request(`${base}/jobs/${job.id}`, { headers, signal: controller.signal })).json();
      if (state.status === 'finished') break;
      if (['failed', 'stopped', 'canceled'].includes(state.status)) throw new Error(typeof state.error === 'string' && state.error.length <= 200 ? state.error : 'Conversion failed. Check that the document is supported and try again.');
      if (!['queued', 'started', 'deferred', 'scheduled'].includes(state.status)) throw new Error('The conversion job returned an unexpected status.');
      if (state.status === 'queued' || state.status === 'deferred' || state.status === 'scheduled') onStage('queued');
      else if (['analyzing', 'converting', 'finalizing'].includes(state.stage)) onStage(state.stage as WorkerStage);
      await delay(2000, controller.signal);
    }
    onStage('downloading');
    const result = await request(`${base}/jobs/${job.id}/result`, { headers, signal: controller.signal });
    if (result.headers.get('content-type')?.split(';')[0] !== output.mime) throw new Error('The conversion result has an unexpected format.');
    const blob = await result.blob();
    if (!blob.size || blob.size > MAX_OUTPUT_BYTES) throw new Error('The conversion result exceeds the allowed size.');
    const signature = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
    const isPdf = signature[0] === 37 && signature[1] === 80 && signature[2] === 68 && signature[3] === 70 && signature[4] === 45;
    const isZip = signature[0] === 80 && signature[1] === 75 && signature[2] === 3 && signature[3] === 4;
    if (output.extension === 'pdf' ? !isPdf : !isZip) throw new Error('The conversion result is not a valid document.');
    return {
      blob, filename: sanitizeOutputName(file.name, 'converted', output.extension), mimeType: output.mime,
      inputBytes: file.size, outputBytes: blob.size,
      summary: operation === 'pdf-to-excel' ? 'Detected tables were exported to an editable workbook. Review the results for accuracy.' : 'Conversion completed. Review the result for formatting and accuracy.',
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError' && !signal.aborted) throw new Error('Conversion took too long. The server may still be processing the file.');
    if (error instanceof TypeError) throw new Error('Could not reach the conversion service. Your job may still be processing; please try again later.');
    throw error;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}
