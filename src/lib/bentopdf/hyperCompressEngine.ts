import type { CompressLevel, HyperWasmResult } from 'hyper-compress-wasm';
import type { CompressionLevel } from '../pdfUtils';

export function mapCompressionLevelToBento(level: CompressionLevel): CompressLevel {
  switch (level) {
    case 'less':
      return 'low';
    case 'extreme':
      return 'high';
    case 'recommended':
    default:
      return 'medium';
  }
}

export function describeBentoCompressPreset(preset: CompressLevel): string {
  switch (preset) {
    case 'low':
      return 'BentoPDF Hyper-Compress WASM (Low / High Quality)';
    case 'high':
      return 'BentoPDF Hyper-Compress WASM (High / Maximum Reduction)';
    case 'lossless':
      return 'BentoPDF Hyper-Compress WASM (Lossless Stream Packing)';
    case 'medium':
    default:
      return 'BentoPDF Hyper-Compress WASM (Balanced Vector & Image Optimization)';
  }
}

/**
 * Executes BentoPDF's Rust/WASM Hyper-Compress PDF engine in both Node.js and Browser.
 */
export async function compressWithBentoHyper(
  inputBytes: Uint8Array,
  options?: {
    level?: CompressionLevel;
    preset?: CompressLevel;
    grayscale?: boolean;
    password?: string;
    targetSizeBytes?: number;
  }
): Promise<HyperWasmResult & { engineLabel: string }> {
  const preset: CompressLevel =
    options?.preset || mapCompressionLevelToBento(options?.level || 'recommended');
  const { compress, verifyPassword, HyperError } = await import('hyper-compress-wasm');

  const copy = new Uint8Array(inputBytes);
  const result = await compress(copy, {
    preset,
    password: options?.password,
    targetSizeBytes: options?.targetSizeBytes,
    options: {
      grayscale: Boolean(options?.grayscale),
    },
  });

  if (
    !result.signed &&
    result.compressedSize === result.originalSize &&
    !options?.password
  ) {
    const hasEncrypt = new TextDecoder('latin1')
      .decode(copy.subarray(0, Math.min(copy.length, 65536)))
      .includes('/Encrypt');
    if (hasEncrypt && !(await verifyPassword(copy, ''))) {
      throw new HyperError('decrypt_failed', 'This PDF is password-protected. Unlock it first.');
    }
  }

  return {
    ...result,
    engineLabel: describeBentoCompressPreset(preset),
  };
}
