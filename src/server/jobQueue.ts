import { EventEmitter } from 'node:events';
import path from 'node:path';
import {
  executeServerConversion,
  type ConvertFilePayload,
  type ConvertOptions,
  type PipelineStage,
} from './convertCore.ts';
import type { ConversionJobData, ConversionJobResult } from './conversionQueueTypes.ts';
import { createRedisConnection } from './redisConnection.ts';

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

interface InMemoryJobRecord {
  id: string;
  data: ConversionJobData;
  snapshot: ConversionJobSnapshot;
  result?: ConversionJobResult;
}

const JOB_TTL_MS = 5 * 60 * 1000;
const MAX_OUTSTANDING_JOBS = 8;
const RESULT_CONSUMED_PREFIX = 'conversion:downloaded:';

// In-memory job queue executing BentoPDF conversion handlers inline
class ConversionJobQueue {
  private readonly redis = createRedisConnection();
  private readonly jobs = new Map<string, InMemoryJobRecord>();
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(100);
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [id, record] of this.jobs.entries()) {
      const terminal = record.snapshot.status === 'completed' || record.snapshot.status === 'failed';
      if (terminal && now - record.data.createdAt > JOB_TTL_MS) {
        this.jobs.delete(id);
      }
    }
  }

  async enqueue(params: {
    operation: string;
    file?: ConvertFilePayload;
    files?: ConvertFilePayload[];
    htmlPayload?: string;
    options?: ConvertOptions;
  }): Promise<ConversionJobSnapshot | null> {
    this.pruneExpired();

    let outstanding = 0;
    for (const record of this.jobs.values()) {
      if (record.snapshot.status === 'queued' || record.snapshot.status === 'processing') {
        outstanding += 1;
      }
    }
    if (outstanding >= MAX_OUTSTANDING_JOBS) return null;

    const id = `job_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const normalizedFiles =
      params.files && params.files.length > 0
        ? params.files
        : params.file
          ? [params.file]
          : [];
    const inputBytes =
      normalizedFiles.length > 0
        ? normalizedFiles.reduce((acc, f) => acc + f.buffer.byteLength, 0)
        : Buffer.byteLength(params.htmlPayload || '', 'utf8');
    const createdAt = Date.now();

    const data: ConversionJobData = {
      operation: params.operation,
      file: normalizedFiles[0]
        ? {
            base64: Buffer.from(normalizedFiles[0].buffer).toString('base64'),
            originalname: normalizedFiles[0].originalname,
            mimeType: normalizedFiles[0].mimeType,
          }
        : undefined,
      files:
        normalizedFiles.length > 0
          ? normalizedFiles.map((f) => ({
              base64: Buffer.from(f.buffer).toString('base64'),
              originalname: f.originalname,
              mimeType: f.mimeType,
            }))
          : undefined,
      htmlPayload: params.htmlPayload,
      options: params.options,
      inputBytes,
      createdAt,
    };

    const initialSnapshot: ConversionJobSnapshot = {
      id,
      operation: params.operation,
      stage: 'Uploading',
      progress: 0,
      status: 'queued',
      inputBytes,
      createdAt,
    };

    const record: InMemoryJobRecord = {
      id,
      data,
      snapshot: initialSnapshot,
    };
    this.jobs.set(id, record);

    queueMicrotask(() => {
      void this.runJobInline(id, normalizedFiles);
    });

    return { ...initialSnapshot };
  }

  private updateRecord(id: string, patch: Partial<ConversionJobSnapshot>): void {
    const record = this.jobs.get(id);
    if (!record) return;
    record.snapshot = { ...record.snapshot, ...patch };
    this.emitter.emit(`job:${id}`, { ...record.snapshot });
  }

  private async runJobInline(id: string, originalFiles?: ConvertFilePayload[]): Promise<void> {
    const record = this.jobs.get(id);
    if (!record) return;

    this.updateRecord(id, {
      status: 'processing',
      stage: 'Analyzing Layout',
      progress: 30,
    });

    try {
      const filesPayload: ConvertFilePayload[] =
        originalFiles && originalFiles.length > 0
          ? originalFiles
          : record.data.files && record.data.files.length > 0
            ? record.data.files.map((f) => ({
                buffer: new Uint8Array(Buffer.from(f.base64, 'base64')),
                originalname: f.originalname,
                mimeType: f.mimeType,
              }))
            : record.data.file
              ? [
                  {
                    buffer: new Uint8Array(Buffer.from(record.data.file.base64, 'base64')),
                    originalname: record.data.file.originalname,
                    mimeType: record.data.file.mimeType,
                  },
                ]
              : [];

      const converted = await executeServerConversion(
        record.data.operation,
        filesPayload.length > 0 ? filesPayload : undefined,
        record.data.htmlPayload,
        record.data.options as ConvertOptions | undefined,
        (stage: PipelineStage, progress: number) => {
          this.updateRecord(id, { status: 'processing', stage, progress });
        }
      );

      const output = converted.pdfBuffer || converted.binaryBuffer;
      if (!output) {
        throw new Error(
          typeof converted.json?.message === 'string'
            ? converted.json.message
            : 'Conversion did not produce a binary file.'
        );
      }

      const filename = path
        .basename(converted.filename || 'converted-output.pdf')
        .replace(/[\r\n"\\]/g, '_');
      const mimeType = converted.mimeType || 'application/pdf';

      record.result = {
        outputBase64: output.toString('base64'),
        filename,
        mimeType,
        outputBytes: output.byteLength,
        pageCount: converted.pageCount,
        extractedText: converted.extractedText,
        engineUsed: converted.engineUsed,
        summary: converted.summary,
      };

      this.updateRecord(id, {
        status: 'completed',
        stage: 'Ready',
        progress: 100,
        filename,
        mimeType,
        outputBytes: output.byteLength,
        pageCount: converted.pageCount,
        extractedText: converted.extractedText,
        engineUsed: converted.engineUsed,
        summary: converted.summary,
      });
    } catch (error) {
      this.updateRecord(id, {
        status: 'failed',
        stage: 'Failed',
        error: error instanceof Error ? error.message : 'Conversion failed cleanly.',
      });
    }
  }

  async getSnapshot(jobId: string): Promise<ConversionJobSnapshot | null> {
    const record = this.jobs.get(jobId);
    if (!record) return null;

    const terminal = record.snapshot.status === 'completed' || record.snapshot.status === 'failed';
    if (terminal && Date.now() - record.data.createdAt > JOB_TTL_MS) {
      this.jobs.delete(jobId);
      return null;
    }

    return { ...record.snapshot };
  }

  async consumeResultBuffer(jobId: string): Promise<{
    buffer: Buffer;
    filename: string;
    mimeType: string;
  } | null> {
    const record = this.jobs.get(jobId);
    if (!record || record.snapshot.status !== 'completed') return null;

    const lock = await this.redis.set(`${RESULT_CONSUMED_PREFIX}${jobId}`, '1', 'EX', 300, 'NX');
    if (lock !== 'OK') return null;

    const result = record.result;
    if (!result?.outputBase64) {
      await this.redis.del(`${RESULT_CONSUMED_PREFIX}${jobId}`);
      return null;
    }

    const payload = {
      buffer: Buffer.from(result.outputBase64, 'base64'),
      filename: result.filename || 'output.pdf',
      mimeType: result.mimeType || 'application/pdf',
    };
    this.jobs.delete(jobId);
    return payload;
  }

  subscribe(jobId: string, listener: (snapshot: ConversionJobSnapshot) => void): () => void {
    const channel = `job:${jobId}`;
    this.emitter.on(channel, listener);
    return () => this.emitter.off(channel, listener);
  }

  async close(): Promise<void> {
    this.jobs.clear();
    this.emitter.removeAllListeners();
    await this.redis.quit();
  }
}

export const conversionJobQueue = new ConversionJobQueue();
