import path from 'node:path';
import { executeServerConversion, type ConvertFilePayload, type ConvertOptions, type PipelineStage } from './convertCore.ts';
import type { ConversionJobData, ConversionJobResult } from './conversionQueueTypes.ts';

export interface ConversionJobLike {
  id?: string;
  data: ConversionJobData;
  updateProgress: (progress: { stage: PipelineStage; progress: number }) => Promise<void>;
}

export async function processConversionJob(
  job: ConversionJobLike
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

// MOCKED — BullMQ worker replaced with no-op stub since jobs run inline in jobQueue.ts
export function createConversionWorker() {
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    on: (_event: string, _listener: (...args: any[]) => void) => {},
    close: async () => {},
  };
}
