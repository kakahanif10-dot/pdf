import crypto from 'crypto';
import { EventEmitter } from 'events';
import {
  ConvertFilePayload,
  ConvertOptions,
  executeServerConversion,
  PipelineStage,
} from './convertCore.ts';

export interface ConversionJobSnapshot {
  id: string;
  operation: string;
  stage: PipelineStage;
  progress: number;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  filename?: string;
  mimeType?: string;
  inputBytes: number;
  outputBytes?: number;
  pageCount?: number;
  extractedText?: string;
  engineUsed?: string;
  summary?: string;
  error?: string;
  createdAt: number;
}

interface StoredJobRecord extends ConversionJobSnapshot {
  resultBuffer?: Buffer;
}

const JOB_TTL_MS = 5 * 60 * 1000;
const MAX_OUTSTANDING_JOBS = 8;

/**
 * Isolated asynchronous conversion queue managing multi-stage processing,
 * real-time progress events (for SSE/polling), concurrency limits, and 0s post-download memory purge.
 */
class ConversionJobQueue {
  private jobs = new Map<string, StoredJobRecord>();
  private queue: Array<() => Promise<void>> = [];
  private activeWorkers = 0;
  private maxConcurrency = 2;
  private emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(100);
    const timer = setInterval(() => this.pruneExpired(), 60_000);
    if (typeof timer.unref === 'function') timer.unref();
  }

  enqueue(params: {
    operation: string;
    file?: ConvertFilePayload;
    htmlPayload?: string;
    options?: ConvertOptions;
  }): ConversionJobSnapshot | null {
    const outstandingJobs = [...this.jobs.values()].filter(
      (job) => job.status === 'queued' || job.status === 'processing' || Boolean(job.resultBuffer)
    ).length;
    if (outstandingJobs >= MAX_OUTSTANDING_JOBS) {
      return null;
    }

    const id = `job_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const inputBytes = params.file
      ? params.file.buffer.byteLength
      : Buffer.byteLength(params.htmlPayload || '', 'utf8');

    const record: StoredJobRecord = {
      id,
      operation: params.operation,
      stage: 'Uploading',
      progress: 12,
      status: 'queued',
      inputBytes,
      createdAt: Date.now(),
    };
    this.jobs.set(id, record);
    this.emitUpdate(record);

    const task = async () => {
      record.status = 'processing';
      record.stage = 'Analyzing Layout';
      record.progress = 30;
      this.emitUpdate(record);

      try {
        const converted = await executeServerConversion(
          params.operation,
          params.file,
          params.htmlPayload,
          params.options,
          (stage, pct) => {
            record.stage = stage;
            record.progress = pct;
            this.emitUpdate(record);
          }
        );

        const outBuf = converted.pdfBuffer || converted.binaryBuffer;
        if (!outBuf) {
          throw new Error(
            typeof converted.json?.message === 'string'
              ? converted.json.message
              : 'Conversion did not produce a binary file.'
          );
        }

        record.resultBuffer = outBuf;
        record.filename = converted.filename || 'converted-output.pdf';
        record.mimeType = converted.mimeType || 'application/pdf';
        record.outputBytes = outBuf.byteLength;
        record.pageCount = converted.pageCount;
        record.extractedText = converted.extractedText;
        record.engineUsed = converted.engineUsed;
        record.summary = converted.summary;
        record.stage = 'Ready';
        record.progress = 100;
        record.status = 'completed';
        this.emitUpdate(record);
      } catch (err) {
        record.status = 'failed';
        record.stage = 'Failed';
        record.error = err instanceof Error ? err.message : 'Conversion failed cleanly.';
        this.emitUpdate(record);
      }
    };

    this.queue.push(task);
    void this.pump();
    return this.toSnapshot(record);
  }

  private async pump() {
    while (this.activeWorkers < this.maxConcurrency && this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next) break;
      this.activeWorkers++;
      try {
        await next();
      } finally {
        this.activeWorkers--;
        if (this.queue.length > 0) {
          void this.pump();
        }
      }
    }
  }

  getSnapshot(jobId: string): ConversionJobSnapshot | null {
    const record = this.jobs.get(jobId);
    return record ? this.toSnapshot(record) : null;
  }

  consumeResultBuffer(jobId: string): {
    buffer: Buffer;
    filename: string;
    mimeType: string;
  } | null {
    const record = this.jobs.get(jobId);
    if (!record || !record.resultBuffer) return null;
    const payload = {
      buffer: record.resultBuffer,
      filename: record.filename || 'output.pdf',
      mimeType: record.mimeType || 'application/pdf',
    };
    // Immediate zero-retention memory purge once streamed
    record.resultBuffer = undefined;
    return payload;
  }

  subscribe(jobId: string, listener: (snap: ConversionJobSnapshot) => void): () => void {
    const channel = `job:${jobId}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }

  private emitUpdate(record: StoredJobRecord) {
    this.emitter.emit(`job:${record.id}`, this.toSnapshot(record));
  }

  private toSnapshot(record: StoredJobRecord): ConversionJobSnapshot {
    return {
      id: record.id,
      operation: record.operation,
      stage: record.stage,
      progress: record.progress,
      status: record.status,
      filename: record.filename,
      mimeType: record.mimeType,
      inputBytes: record.inputBytes,
      outputBytes: record.outputBytes,
      pageCount: record.pageCount,
      extractedText: record.extractedText,
      engineUsed: record.engineUsed,
      summary: record.summary,
      error: record.error,
      createdAt: record.createdAt,
    };
  }

  private pruneExpired() {
    const now = Date.now();
    for (const [id, rec] of this.jobs.entries()) {
      const terminal = rec.status === 'completed' || rec.status === 'failed';
      if (terminal && now - rec.createdAt > JOB_TTL_MS) {
        rec.resultBuffer = undefined;
        this.jobs.delete(id);
      }
    }
  }
}

export const conversionJobQueue = new ConversionJobQueue();
