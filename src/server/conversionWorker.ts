import { Worker, type Job } from 'bullmq';
import path from 'node:path';
import { executeServerConversion, type ConvertFilePayload, type ConvertOptions, type PipelineStage } from './convertCore.ts';
import { CONVERSION_QUEUE_NAME, type ConversionJobData, type ConversionJobResult } from './conversionQueueTypes.ts';
import { createRedisConnection } from './redisConnection.ts';

export async function processConversionJob(
  job: Job<ConversionJobData, ConversionJobResult>
): Promise<ConversionJobResult> {
  const { data } = job;
  const file: ConvertFilePayload | undefined = data.file
    ? {
        buffer: new Uint8Array(Buffer.from(data.file.base64, 'base64')),
        originalname: data.file.originalname,
      }
    : undefined;

  await job.updateProgress({ stage: 'Analyzing Layout', progress: 30 });

  const converted = await executeServerConversion(
    data.operation,
    file,
    data.htmlPayload,
    data.options as ConvertOptions | undefined,
    (stage: PipelineStage, progress: number) => {
      void job.updateProgress({ stage, progress }).catch((error: unknown) => {
        console.error('Failed to persist conversion progress:', error);
      });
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

  return {
    outputBase64: output.toString('base64'),
    filename,
    mimeType: converted.mimeType || 'application/pdf',
    outputBytes: output.byteLength,
    pageCount: converted.pageCount,
    extractedText: converted.extractedText,
    engineUsed: converted.engineUsed,
    summary: converted.summary,
  };
}

export function createConversionWorker(): Worker<ConversionJobData, ConversionJobResult> {
  return new Worker<ConversionJobData, ConversionJobResult>(CONVERSION_QUEUE_NAME, processConversionJob, {
    connection: createRedisConnection(),
    concurrency: 2,
    stalledInterval: 30_000,
  });
}
