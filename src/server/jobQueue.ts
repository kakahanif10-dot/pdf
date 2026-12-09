import { EventEmitter } from 'node:events';
import { Job, Queue, QueueEvents } from 'bullmq';
import type { ConvertFilePayload, ConvertOptions, PipelineStage } from './convertCore.ts';
import { CONVERSION_QUEUE_NAME, type ConversionJobData, type ConversionJobResult } from './conversionQueueTypes.ts';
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

const JOB_TTL_MS = 5 * 60 * 1000;
const MAX_OUTSTANDING_JOBS = 8;
const RESULT_CONSUMED_PREFIX = 'conversion:downloaded:';

function isPipelineStage(value: unknown): value is PipelineStage {
  return [
    'Uploading',
    'Analyzing Layout',
    'Reconstructing Elements',
    'Finalizing File',
    'Ready',
    'Failed',
  ].includes(String(value));
}

class ConversionJobQueue {
  private readonly redis = createRedisConnection();
  private readonly queue = new Queue<ConversionJobData, ConversionJobResult>(CONVERSION_QUEUE_NAME, {
    connection: this.redis,
    defaultJobOptions: {
      attempts: 2,
      backoff: { type: 'exponential', delay: 2_000 },
      removeOnComplete: { age: JOB_TTL_MS / 1000 },
      removeOnFail: { age: JOB_TTL_MS / 1000 },
    },
  });
  private readonly queueEvents = new QueueEvents(CONVERSION_QUEUE_NAME, {
    connection: createRedisConnection(),
  });
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(100);
    const publishUpdate = (event: { jobId: string }) => {
      void this.emitUpdate(event.jobId).catch((error: unknown) => {
        console.error('Failed to read conversion queue update:', error);
      });
    };
    this.queueEvents.on('waiting', publishUpdate);
    this.queueEvents.on('active', publishUpdate);
    this.queueEvents.on('progress', publishUpdate);
    this.queueEvents.on('completed', publishUpdate);
    this.queueEvents.on('failed', publishUpdate);
    this.queueEvents.on('error', (error) => {
      console.error('Conversion queue event stream error:', error);
    });
  }

  async enqueue(params: {
    operation: string;
    file?: ConvertFilePayload;
    htmlPayload?: string;
    options?: ConvertOptions;
  }): Promise<ConversionJobSnapshot | null> {
    const counts = await this.queue.getJobCounts('waiting', 'active', 'delayed', 'waiting-children');
    const outstanding = counts.waiting + counts.active + counts.delayed + counts['waiting-children'];
    if (outstanding >= MAX_OUTSTANDING_JOBS) return null;

    const id = `job_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const inputBytes = params.file
      ? params.file.buffer.byteLength
      : Buffer.byteLength(params.htmlPayload || '', 'utf8');
    const data: ConversionJobData = {
      operation: params.operation,
      file: params.file
        ? {
            base64: Buffer.from(params.file.buffer).toString('base64'),
            originalname: params.file.originalname,
          }
        : undefined,
      htmlPayload: params.htmlPayload,
      options: params.options,
      inputBytes,
      createdAt: Date.now(),
    };

    const job = await this.queue.add('convert', data, {
      jobId: id,
      removeOnComplete: { age: JOB_TTL_MS / 1000 },
      removeOnFail: { age: JOB_TTL_MS / 1000 },
    });
    return this.toSnapshot(job, 'waiting');
  }

  async getSnapshot(jobId: string): Promise<ConversionJobSnapshot | null> {
    const job = await this.queue.getJob(jobId);
    if (!job) return null;

    const state = await job.getState();
    const terminal = state === 'completed' || state === 'failed';
    if (terminal && Date.now() - job.data.createdAt > JOB_TTL_MS) {
      await job.remove();
      return null;
    }

    return this.toSnapshot(job, state);
  }

  async consumeResultBuffer(jobId: string): Promise<{
    buffer: Buffer;
    filename: string;
    mimeType: string;
  } | null> {
    const job = await this.queue.getJob(jobId);
    if (!job || (await job.getState()) !== 'completed') return null;

    const lock = await this.redis.set(`${RESULT_CONSUMED_PREFIX}${jobId}`, '1', 'EX', 300, 'NX');
    if (lock !== 'OK') return null;

    const result = job.returnvalue;
    if (!result?.outputBase64) {
      await this.redis.del(`${RESULT_CONSUMED_PREFIX}${jobId}`);
      return null;
    }

    const payload = {
      buffer: Buffer.from(result.outputBase64, 'base64'),
      filename: result.filename || 'output.pdf',
      mimeType: result.mimeType || 'application/pdf',
    };
    await job.remove();
    return payload;
  }

  subscribe(jobId: string, listener: (snapshot: ConversionJobSnapshot) => void): () => void {
    const channel = `job:${jobId}`;
    this.emitter.on(channel, listener);
    return () => this.emitter.off(channel, listener);
  }

  async close(): Promise<void> {
    await Promise.all([this.queue.close(), this.queueEvents.close(), this.redis.quit()]);
  }

  private async emitUpdate(jobId: string): Promise<void> {
    const snapshot = await this.getSnapshot(jobId);
    if (snapshot) this.emitter.emit(`job:${jobId}`, snapshot);
  }

  private toSnapshot(
    job: Job<ConversionJobData, ConversionJobResult>,
    state: string
  ): ConversionJobSnapshot {
    const progressData: { stage?: unknown; progress?: unknown } =
      typeof job.progress === 'object' && job.progress !== null
        ? (job.progress as { stage?: unknown; progress?: unknown })
        : {};
    const completed = state === 'completed';
    const failed = state === 'failed';
    const status: ConversionJobSnapshot['status'] = completed
      ? 'completed'
      : failed
        ? 'failed'
        : state === 'active'
          ? 'processing'
          : 'queued';
    const result = completed ? job.returnvalue : undefined;
    const progress = typeof progressData.progress === 'number'
      ? progressData.progress
      : typeof job.progress === 'number'
        ? job.progress
        : 0;

    return {
      id: job.id || '',
      operation: job.data.operation,
      stage: failed ? 'Failed' : completed ? 'Ready' : isPipelineStage(progressData.stage) ? progressData.stage : 'Uploading',
      progress: completed ? 100 : progress,
      status,
      filename: result?.filename,
      mimeType: result?.mimeType,
      inputBytes: job.data.inputBytes,
      outputBytes: result?.outputBytes,
      pageCount: result?.pageCount,
      extractedText: result?.extractedText,
      engineUsed: result?.engineUsed,
      summary: result?.summary,
      error: failed ? job.failedReason || 'Conversion failed cleanly.' : undefined,
      createdAt: job.data.createdAt,
    };
  }
}

export const conversionJobQueue = new ConversionJobQueue();
