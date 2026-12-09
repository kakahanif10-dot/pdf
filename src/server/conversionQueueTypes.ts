import type { ConvertOptions } from './convertCore.ts';

export const CONVERSION_QUEUE_NAME = 'pdf-conversions';

export interface ConversionFileRef {
  base64: string;
  originalname: string;
  mimeType?: string;
}

export interface ConversionJobData {
  operation: string;
  file?: ConversionFileRef;
  files?: ConversionFileRef[];
  htmlPayload?: string;
  options?: ConvertOptions;
  inputBytes: number;
  createdAt: number;
}

export interface ConversionJobResult {
  outputBase64: string;
  filename: string;
  mimeType: string;
  outputBytes: number;
  pageCount?: number;
  extractedText?: string;
  engineUsed?: string;
  summary?: string;
}
