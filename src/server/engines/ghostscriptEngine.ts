import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import JSZip from 'jszip';
import type { CompressionLevel } from '../../lib/pdfUtils.ts';

const execFileAsync = promisify(execFile);

const GS_PDF_SETTINGS: Record<CompressionLevel, { setting: string; dpi: number; label: string }> = {
  extreme: {
    setting: '/screen',
    dpi: 72,
    label: 'Ghostscript /screen (72 DPI raster downsampling, vector text preserved)',
  },
  recommended: {
    setting: '/ebook',
    dpi: 150,
    label: 'Ghostscript /ebook (150 DPI balanced downsampling, vector text preserved)',
  },
  less: {
    setting: '/printer',
    dpi: 300,
    label: 'Ghostscript /printer (300 DPI high-fidelity print streams)',
  },
};

async function withTempWorkspace<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'giantpdf-gs-'));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Compresses a PDF using Ghostscript while keeping fonts, vector geometry,
 * bookmarks, and selectable text crisp and intact.
 */
export async function compressWithGhostscript(
  inputBytes: Uint8Array,
  level: CompressionLevel
): Promise<{ bytes: Uint8Array; engineLabel: string }> {
  const preset = GS_PDF_SETTINGS[level] || GS_PDF_SETTINGS.recommended;

  return withTempWorkspace(async (dir) => {
    const inPath = path.join(dir, 'input.pdf');
    const outPath = path.join(dir, 'compressed.pdf');
    await fs.writeFile(inPath, inputBytes);

    await execFileAsync(
      'gs',
      [
        '-sDEVICE=pdfwrite',
        '-dCompatibilityLevel=1.5',
        `-dPDFSETTINGS=${preset.setting}`,
        '-dNOPAUSE',
        '-dQUIET',
        '-dBATCH',
        '-dDetectDuplicateImages=true',
        '-dCompressFonts=true',
        '-dSubsetFonts=true',
        '-dColorImageDownsampleType=/Bicubic',
        `-dColorImageResolution=${preset.dpi}`,
        '-dGrayImageDownsampleType=/Bicubic',
        `-dGrayImageResolution=${preset.dpi}`,
        '-dMonoImageDownsampleType=/Subsample',
        `-dMonoImageResolution=${Math.max(150, preset.dpi)}`,
        `-sOutputFile=${outPath}`,
        inPath,
      ],
      { timeout: 45_000, maxBuffer: 10 * 1024 * 1024 }
    );

    const outBuf = await fs.readFile(outPath);
    if (outBuf.byteLength === 0) {
      throw new Error('Ghostscript produced an empty output file.');
    }

    // Keep whichever is smaller while remaining valid PDF
    const chosen = outBuf.byteLength < inputBytes.byteLength ? new Uint8Array(outBuf) : inputBytes;
    return {
      bytes: chosen,
      engineLabel: preset.label,
    };
  });
}

/**
 * Converts a PDF into ISO 19005-2 PDF/A-2b archival conformance using Ghostscript.
 */
export async function convertToPdfAWithGhostscript(
  inputBytes: Uint8Array
): Promise<{ bytes: Uint8Array; engineLabel: string }> {
  return withTempWorkspace(async (dir) => {
    const inPath = path.join(dir, 'input.pdf');
    const outPath = path.join(dir, 'archival-pdfa.pdf');
    await fs.writeFile(inPath, inputBytes);

    await execFileAsync(
      'gs',
      [
        '-dPDFA=2',
        '-dBATCH',
        '-dNOPAUSE',
        '-dQUIET',
        '-sColorConversionStrategy=RGB',
        '-sProcessColorModel=DeviceRGB',
        '-sDEVICE=pdfwrite',
        '-dPDFACompatibilityPolicy=1',
        `-sOutputFile=${outPath}`,
        inPath,
      ],
      { timeout: 45_000, maxBuffer: 10 * 1024 * 1024 }
    );

    const outBuf = await fs.readFile(outPath);
    if (outBuf.byteLength === 0) {
      throw new Error('Ghostscript PDF/A conversion produced an empty file.');
    }

    return {
      bytes: new Uint8Array(outBuf),
      engineLabel: 'Ghostscript ISO 19005-2 (PDF/A-2b)',
    };
  });
}

/**
 * Repairs malformed cross-reference tables and stream wrappers using Ghostscript.
 */
export async function repairWithGhostscript(
  inputBytes: Uint8Array
): Promise<{ bytes: Uint8Array; engineLabel: string }> {
  return withTempWorkspace(async (dir) => {
    const inPath = path.join(dir, 'damaged.pdf');
    const outPath = path.join(dir, 'repaired.pdf');
    await fs.writeFile(inPath, inputBytes);

    await execFileAsync(
      'gs',
      [
        '-o',
        outPath,
        '-sDEVICE=pdfwrite',
        '-dPDFSETTINGS=/prepress',
        '-dNOPAUSE',
        '-dQUIET',
        '-dBATCH',
        inPath,
      ],
      { timeout: 45_000, maxBuffer: 10 * 1024 * 1024 }
    );

    const outBuf = await fs.readFile(outPath);
    if (outBuf.byteLength === 0) {
      throw new Error('Ghostscript repair produced an empty file.');
    }

    return {
      bytes: new Uint8Array(outBuf),
      engineLabel: 'Ghostscript XRef & Stream Rebuild Engine',
    };
  });
}

/**
 * Decrypts a password-protected PDF using Ghostscript without rasterizing
 * vector text, embedded fonts, or annotations.
 */
export async function unlockWithGhostscript(
  inputBytes: Uint8Array,
  password: string
): Promise<{ bytes: Uint8Array; engineLabel: string }> {
  return withTempWorkspace(async (dir) => {
    const inPath = path.join(dir, 'locked.pdf');
    const outPath = path.join(dir, 'unlocked.pdf');
    await fs.writeFile(inPath, inputBytes);

    try {
      await execFileAsync(
        'gs',
        [
          `-sPDFPassword=${password}`,
          '-q',
          '-dNOPAUSE',
          '-dBATCH',
          '-sDEVICE=pdfwrite',
          `-sOutputFile=${outPath}`,
          inPath,
        ],
        { timeout: 30_000, maxBuffer: 10 * 1024 * 1024 }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('password') || msg.includes('invalidfileaccess') || msg.includes('error')) {
        throw new Error('Incorrect PDF password. Please check your password and try again.');
      }
      throw err;
    }

    const outBuf = await fs.readFile(outPath);
    if (outBuf.byteLength === 0) {
      throw new Error('Ghostscript produced an empty unlocked PDF.');
    }

    return {
      bytes: new Uint8Array(outBuf),
      engineLabel: 'Ghostscript Vector-Preserving Decryption Engine',
    };
  });
}

/**
 * Renders PDF pages to JPEG data URLs via Ghostscript at the specified DPI
 * so server-side PPTX/DOCX reconstruction preserves charts, diagrams, and vector artwork.
 */
export async function renderPdfPagesToJpegWithGhostscript(
  inputBytes: Uint8Array,
  dpi = 144,
  maxPages = 30
): Promise<string[]> {
  return withTempWorkspace(async (dir) => {
    const inPath = path.join(dir, 'input.pdf');
    const outPattern = path.join(dir, 'page-%03d.jpg');
    await fs.writeFile(inPath, inputBytes);

    await execFileAsync(
      'gs',
      [
        '-dNOPAUSE',
        '-dBATCH',
        '-dQUIET',
        '-sDEVICE=jpeg',
        `-r${dpi}`,
        '-dJPEGQ=88',
        `-dLastPage=${maxPages}`,
        `-sOutputFile=${outPattern}`,
        inPath,
      ],
      { timeout: 45_000, maxBuffer: 10 * 1024 * 1024 }
    );

    const files = (await fs.readdir(dir))
      .filter((f) => /^page-\d+\.jpg$/.test(f))
      .sort();

    const dataUrls: string[] = [];
    for (const f of files) {
      const buf = await fs.readFile(path.join(dir, f));
      dataUrls.push(`data:image/jpeg;base64,${buf.toString('base64')}`);
    }
    return dataUrls;
  });
}

/**
 * Renders every PDF page to crisp anti-aliased JPEG files via Ghostscript at exact DPI
 * and bundles them into a ZIP archive.
 */
export async function renderPdfPagesToJpegZipWithGhostscript(
  inputBytes: Uint8Array,
  dpi = 150
): Promise<{ bytes: Uint8Array; pageCount: number; engineLabel: string }> {
  const safeDpi = Math.max(72, Math.min(350, Math.round(dpi)));
  return withTempWorkspace(async (dir) => {
    const inPath = path.join(dir, 'input.pdf');
    const outPattern = path.join(dir, 'page-%03d.jpg');
    await fs.writeFile(inPath, inputBytes);

    await execFileAsync(
      'gs',
      [
        '-dNOPAUSE',
        '-dBATCH',
        '-dQUIET',
        '-sDEVICE=jpeg',
        `-r${safeDpi}`,
        '-dJPEGQ=92',
        '-dTextAlphaBits=4',
        '-dGraphicsAlphaBits=4',
        `-sOutputFile=${outPattern}`,
        inPath,
      ],
      { timeout: 60_000, maxBuffer: 10 * 1024 * 1024 }
    );

    const files = (await fs.readdir(dir))
      .filter((f) => /^page-\d+\.jpg$/.test(f))
      .sort();
    if (files.length === 0) {
      throw new Error('Ghostscript produced no JPEG output pages.');
    }

    const zip = new JSZip();
    for (const f of files) {
      const buf = await fs.readFile(path.join(dir, f));
      zip.file(f, buf);
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    return {
      bytes: zipBytes,
      pageCount: files.length,
      engineLabel: `Ghostscript Anti-Aliased Rasterizer (${safeDpi} DPI)`,
    };
  });
}
