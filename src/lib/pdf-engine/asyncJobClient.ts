import type { PipelineStage, ProgressCallback } from './types';

export interface ServerJobResult {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  pageCount?: number;
  extractedText?: string;
  engineUsed?: string;
  summary?: string;
}

interface JobSnapshot {
  id: string;
  stage: PipelineStage;
  progress: number;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  filename?: string;
  mimeType?: string;
  pageCount?: number;
  extractedText?: string;
  engineUsed?: string;
  summary?: string;
  error?: string;
}

type FileInputLike = File | { bytes: Uint8Array; name: string; mimeType?: string };

function toFileObj(input: FileInputLike): File {
  return input instanceof File
    ? input
    : new File([input.bytes.slice().buffer], input.name, {
        type: input.mimeType || 'application/octet-stream',
      });
}

/**
 * Submits a conversion task to the BentoPDF backend async job queue (/api/jobs/convert),
 * subscribes to live multi-stage progress via SSE (with polling fallback),
 * and downloads the finished binary once Ready.
 */
export async function submitServerConversionJob(
  params: {
    operation: string;
    file?: FileInputLike;
    files?: FileInputLike[];
    html?: string;
    options?: Record<string, string>;
  },
  onProgress?: ProgressCallback
): Promise<ServerJobResult | null> {
  if (typeof fetch === 'undefined') return null;

  try {
    onProgress?.(10, 'Uploading');

    let response: Response;
    if (params.file || (params.files && params.files.length > 0)) {
      const form = new FormData();
      form.append('operation', params.operation);
      if (params.options) {
        for (const [k, v] of Object.entries(params.options)) {
          if (v !== undefined) form.append(k, v);
        }
      }
      if (params.file) {
        form.append('file', toFileObj(params.file));
      }
      if (params.files) {
        for (const f of params.files) {
          form.append('files', toFileObj(f));
        }
      }
      response = await fetch('/api/jobs/convert', { method: 'POST', body: form });
    } else {
      response = await fetch('/api/jobs/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation: params.operation,
          html: params.html || '',
          ...(params.options || {}),
        }),
      });
    }

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as {
      ok: boolean;
      job: JobSnapshot;
      statusUrl: string;
      eventsUrl: string;
      downloadUrl: string;
    };
    if (!payload.ok || !payload.job?.id) return null;

    const finalSnap = await waitForJobCompletion(payload.job, payload.statusUrl, payload.eventsUrl, onProgress);
    if (finalSnap.status !== 'completed') {
      return null;
    }

    const dlResp = await fetch(payload.downloadUrl);
    if (!dlResp.ok) return null;

    const bytes = new Uint8Array(await dlResp.arrayBuffer());
    onProgress?.(100, 'Ready');

    return {
      bytes,
      filename: finalSnap.filename || 'converted.pdf',
      mimeType: finalSnap.mimeType || dlResp.headers.get('content-type') || 'application/pdf',
      pageCount: finalSnap.pageCount,
      extractedText: finalSnap.extractedText,
      engineUsed: finalSnap.engineUsed,
      summary: finalSnap.summary,
    };
  } catch {
    return null;
  }
}

async function waitForJobCompletion(
  initial: JobSnapshot,
  statusUrl: string,
  eventsUrl: string,
  onProgress?: ProgressCallback
): Promise<JobSnapshot> {
  onProgress?.(initial.progress, initial.stage);
  if (initial.status === 'completed' || initial.status === 'failed') {
    return initial;
  }

  if (typeof EventSource !== 'undefined') {
    const sseResult = await new Promise<JobSnapshot | null>((resolve) => {
      let settled = false;
      const es = new EventSource(eventsUrl);
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          es.close();
          resolve(null);
        }
      }, 150_000);

      es.onmessage = (evt) => {
        try {
          const snap = JSON.parse(evt.data) as JobSnapshot;
          onProgress?.(snap.progress, snap.stage);
          if (snap.status === 'completed' || snap.status === 'failed') {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              es.close();
              resolve(snap);
            }
          }
        } catch {
          // Ignore malformed event chunk
        }
      };

      es.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          es.close();
          resolve(null);
        }
      };
    });

    if (sseResult) return sseResult;
  }

  for (let attempt = 0; attempt < 180; attempt++) {
    await new Promise((r) => setTimeout(r, 400));
    const resp = await fetch(statusUrl);
    if (!resp.ok) break;
    const data = (await resp.json()) as { job: JobSnapshot };
    const snap = data.job;
    onProgress?.(snap.progress, snap.stage);
    if (snap.status === 'completed' || snap.status === 'failed') {
      return snap;
    }
  }

  return { ...initial, status: 'failed', stage: 'Failed', error: 'Timed out waiting for worker.' };
}
