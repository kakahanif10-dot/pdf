export type CompressionLevel = 'extreme' | 'recommended' | 'less';

export interface CompressionPreset {
  level: CompressionLevel;
  label: string;
  description: string;
  scale: number;
  jpegQuality: number;
}

export const COMPRESSION_PRESETS: Record<CompressionLevel, CompressionPreset> = {
  extreme: {
    level: 'extreme',
    label: 'Extreme Compression',
    description: 'Smallest file size, ideal for email attachments and web sharing (96 DPI).',
    scale: 1.0,
    jpegQuality: 0.48,
  },
  recommended: {
    level: 'recommended',
    label: 'Recommended Compression',
    description: 'Balanced file size and crisp screen readability (130 DPI).',
    scale: 1.35,
    jpegQuality: 0.72,
  },
  less: {
    level: 'less',
    label: 'Less Compression',
    description: 'High visual fidelity for print and archival records (180 DPI).',
    scale: 1.8,
    jpegQuality: 0.88,
  },
};

/**
 * Parses a human page range string like "1-3, 5, 7-9" into unique sorted 0-based page indices.
 * Rejects out-of-bounds or malformed tokens with an explicit error message.
 */
export function parsePageRange(input: string, totalPages: number): { indices: number[]; error?: string } {
  if (totalPages < 1) {
    return { indices: [], error: 'Document must contain at least 1 page.' };
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return { indices: [], error: 'Enter a page range such as 1-3, 5.' };
  }

  const tokens = trimmed.split(',').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) {
    return { indices: [], error: 'Enter at least one valid page number.' };
  }

  const selected = new Set<number>();

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const page = Number(token);
      if (page < 1 || page > totalPages) {
        return { indices: [], error: `Page ${page} is out of bounds (1–${totalPages}).` };
      }
      selected.add(page - 1);
    } else if (/^\d+\s*-\s*\d+$/.test(token)) {
      const [startStr, endStr] = token.split('-').map((s) => s.trim());
      const start = Number(startStr);
      const end = Number(endStr);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
        return { indices: [], error: `Range ${start}-${end} is outside pages 1–${totalPages}.` };
      }
      if (start > end) {
        return { indices: [], error: `Range ${start}-${end} is reversed. Use ${end}-${start}.` };
      }
      for (let p = start; p <= end; p++) {
        selected.add(p - 1);
      }
    } else {
      return { indices: [], error: `Invalid page syntax "${token}". Use numbers or ranges like 1-4.` };
    }
  }

  return { indices: Array.from(selected).sort((a, b) => a - b) };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function calculateReductionPercent(beforeBytes: number, afterBytes: number): number {
  if (beforeBytes <= 0) return 0;
  const diff = ((beforeBytes - afterBytes) / beforeBytes) * 100;
  return Math.max(0, Math.round(diff * 10) / 10);
}

export function sanitizeOutputName(originalName: string, suffix: string, ext = 'pdf'): string {
  const base = originalName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'document';
  const cleanExt = ext.replace(/^\./, '');
  return `${base}-${suffix}.${cleanExt}`;
}

export interface FitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function computeImageFit(
  imgWidth: number,
  imgHeight: number,
  pageWidth: number,
  pageHeight: number,
  margin: number
): FitRect {
  const availW = Math.max(10, pageWidth - margin * 2);
  const availH = Math.max(10, pageHeight - margin * 2);
  const scale = Math.min(availW / imgWidth, availH / imgHeight);
  const width = imgWidth * scale;
  const height = imgHeight * scale;
  const x = (pageWidth - width) / 2;
  const y = (pageHeight - height) / 2;
  return { x, y, width, height };
}

export interface DiffEntry {
  type: 'equal' | 'added' | 'removed';
  text: string;
}

export function diffTextLines(leftText: string, rightText: string): DiffEntry[] {
  const leftLines = leftText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rightLines = rightText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const leftSet = new Set(leftLines);
  const rightSet = new Set(rightLines);
  const entries: DiffEntry[] = [];

  for (const line of leftLines) {
    if (rightSet.has(line)) {
      entries.push({ type: 'equal', text: line });
    } else {
      entries.push({ type: 'removed', text: line });
    }
  }
  for (const line of rightLines) {
    if (!leftSet.has(line)) {
      entries.push({ type: 'added', text: line });
    }
  }
  return entries;
}

export function validateContactInput(input: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): { valid: boolean; errors: Partial<Record<'name' | 'email' | 'subject' | 'message', string>> } {
  const errors: Partial<Record<'name' | 'email' | 'subject' | 'message', string>> = {};
  if (input.name.trim().length < 2) {
    errors.name = 'Please enter your full name (at least 2 characters).';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    errors.email = 'Please enter a valid work or personal email address.';
  }
  if (input.subject.trim().length < 3) {
    errors.subject = 'Please specify a short subject for your inquiry.';
  }
  if (input.message.trim().length < 10) {
    errors.message = 'Please include at least 10 characters describing your request.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateAcceptedFiles(files: File[], accept: string): { valid: File[]; rejectedNames: string[] } {
  const acceptedTokens = accept
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  if (acceptedTokens.length === 0) {
    return { valid: files, rejectedNames: [] };
  }

  const valid: File[] = [];
  const rejectedNames: string[] = [];

  for (const file of files) {
    if (file.size === 0) {
      rejectedNames.push(`${file.name} (empty file)`);
      continue;
    }

    const nameLower = file.name.toLowerCase();
    const typeLower = (file.type || '').toLowerCase();

    const matches = acceptedTokens.some((token) => {
      if (token.startsWith('.')) {
        return nameLower.endsWith(token);
      }
      if (token.endsWith('/*')) {
        const prefix = token.slice(0, -1);
        return typeLower.startsWith(prefix);
      }
      return typeLower === token;
    });

    if (matches) {
      valid.push(file);
    } else {
      rejectedNames.push(file.name);
    }
  }

  return { valid, rejectedNames };
}

