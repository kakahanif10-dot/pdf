import type { DiffEntry } from '../pdfUtils';

export interface UploadedDocFile {
  id: string;
  file: File;
  bytes: Uint8Array;
  pageCount: number;
  thumbnails: string[];
  encrypted?: boolean;
}

export interface PageItem {
  id: string;
  docId: string;
  docName: string;
  pageIndex: number; // 0-based index inside source doc
  rotation: 0 | 90 | 180 | 270;
  thumbnail: string;
  selected: boolean;
}

export interface ImageItem {
  id: string;
  file: File;
  previewUrl: string;
  rotation: 0 | 90 | 180 | 270;
}

export interface ProcessResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  outputBytes: number;
  inputBytes: number;
  pageCount?: number;
  summary: string;
  previewImages?: string[];
  extractedText?: string;
  diffReport?: {
    leftName: string;
    rightName: string;
    entries: DiffEntry[];
    leftPageCount: number;
    rightPageCount: number;
  };
}

export function bytesToBlob(bytes: Uint8Array, mimeType: string): Blob {
  return new Blob([bytes.slice().buffer], { type: mimeType });
}
