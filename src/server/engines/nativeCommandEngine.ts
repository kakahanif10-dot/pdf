import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { detectNativeCapabilities } from '../capabilities.ts';

const execFileAsync = promisify(execFile);

async function withTempDir<T>(prefix: string, fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Converts Word/Excel/PowerPoint files to PDF via LibreOffice Headless
 * with lossless compression and embedded standard fonts when soffice is installed.
 */
export async function convertOfficeWithLibreOffice(
  bytes: Uint8Array,
  filename: string
): Promise<{ bytes: Uint8Array; engineLabel: string } | null> {
  const caps = await detectNativeCapabilities();
  if (!caps.libreoffice || !caps.sofficeBin) return null;

  return withTempDir('giantpdf-lo-', async (dir) => {
    const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_') || 'document.docx';
    const inputPath = path.join(dir, safeName);
    const userProfileDir = path.join(dir, 'lo-profile');
    await fs.writeFile(inputPath, bytes);

    const lower = safeName.toLowerCase();
    const filterName =
      lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')
        ? 'calc_pdf_Export'
        : lower.endsWith('.pptx') || lower.endsWith('.ppt')
          ? 'impress_pdf_Export'
          : 'writer_pdf_Export';

    const convertArg =
      `pdf:${filterName}:{"UseLosslessCompression":{"type":"boolean","value":"true"},` +
      `"EmbedStandardFonts":{"type":"boolean","value":"true"},` +
      `"ExportBookmarks":{"type":"boolean","value":"true"}}`;

    await execFileAsync(
      caps.sofficeBin!,
      [
        '--headless',
        '--norestore',
        '--nolockcheck',
        `-env:UserInstallation=file://${userProfileDir}`,
        '--convert-to',
        convertArg,
        '--outdir',
        dir,
        inputPath,
      ],
      { timeout: 60_000, maxBuffer: 10 * 1024 * 1024 }
    );

    const baseName = safeName.replace(/\.[^/.]+$/, '');
    const outPath = path.join(dir, `${baseName}.pdf`);
    const outBuf = await fs.readFile(outPath);
    return {
      bytes: new Uint8Array(outBuf),
      engineLabel: `LibreOffice Headless (${filterName})`,
    };
  });
}

/**
 * Converts HTML to PDF via headless Chromium with @media print fidelity when installed.
 */
export async function convertHtmlWithChromium(
  htmlContent: string
): Promise<{ bytes: Uint8Array; engineLabel: string } | null> {
  const caps = await detectNativeCapabilities();
  if (!caps.chromium) return null;

  return withTempDir('giantpdf-chr-', async (dir) => {
    const htmlPath = path.join(dir, 'input.html');
    const pdfPath = path.join(dir, 'output.pdf');
    const printCss = `<style>@media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }</style>`;
    const enhancedHtml = htmlContent.includes('@media print')
      ? htmlContent
      : /<\/head>/i.test(htmlContent)
        ? htmlContent.replace(/<\/head>/i, `${printCss}</head>`)
        : `<!doctype html><html><head><meta charset="utf-8">${printCss}</head><body>${htmlContent}</body></html>`;
    await fs.writeFile(htmlPath, enhancedHtml, 'utf8');

    await execFileAsync(
      caps.chromium!,
      [
        '--headless',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--print-to-pdf-no-header',
        `--print-to-pdf=${pdfPath}`,
        `file://${htmlPath}`,
      ],
      { timeout: 45_000 }
    );

    const outBuf = await fs.readFile(pdfPath);
    return {
      bytes: new Uint8Array(outBuf),
      engineLabel: 'Headless Chromium (@media print)',
    };
  });
}

/**
 * Delegates PDF -> Word / Excel / PowerPoint to the Python PyMuPDF/pdf2docx/pdfplumber worker
 * when those native Python packages are installed.
 */
export async function convertPdfWithPythonWorker(
  operation: 'pdf-to-word' | 'pdf-to-excel' | 'pdf-to-powerpoint',
  bytes: Uint8Array,
  filename: string
): Promise<{ bytes: Uint8Array; engineLabel: string } | null> {
  const caps = await detectNativeCapabilities();
  if (!caps.python3) return null;

  const canRun =
    (operation === 'pdf-to-word' && (caps.pythonFitZ || caps.pythonPdf2Docx)) ||
    (operation === 'pdf-to-excel' && (caps.pythonPdfPlumber || caps.pythonFitZ)) ||
    (operation === 'pdf-to-powerpoint' && caps.pythonFitZ);

  if (!canRun) return null;

  const workerScript = path.resolve(process.cwd(), 'workers/python/converter.py');
  try {
    await fs.access(workerScript);
  } catch {
    return null;
  }

  return withTempDir('giantpdf-py-', async (dir) => {
    const ext = operation === 'pdf-to-word' ? 'docx' : operation === 'pdf-to-excel' ? 'xlsx' : 'pptx';
    const inPath = path.join(dir, path.basename(filename) || 'input.pdf');
    const outPath = path.join(dir, `output.${ext}`);
    await fs.writeFile(inPath, bytes);

    await execFileAsync('python3', [workerScript, operation, inPath, outPath], {
      timeout: 150_000,
      maxBuffer: 15 * 1024 * 1024,
    });

    const outBuf = await fs.readFile(outPath);
    if (outBuf.byteLength === 0) return null;

    const labelMap = {
      'pdf-to-word': 'Python PyMuPDF + OpenCV Hybrid Layout Engine',
      'pdf-to-excel': 'Python OpenCV + pdfplumber Table Engine',
      'pdf-to-powerpoint': 'Python PyMuPDF (fitz) Slide Vector Engine',
    };
    return {
      bytes: new Uint8Array(outBuf),
      engineLabel: labelMap[operation],
    };
  });
}

/**
 * Runs OCRmyPDF (Tesseract 5 LSTM + deskew + unpaper) when installed on the host.
 */
export async function ocrWithOcrmypdf(
  bytes: Uint8Array,
  language = 'eng'
): Promise<{ bytes: Uint8Array; engineLabel: string } | null> {
  const caps = await detectNativeCapabilities();
  if (!caps.ocrmypdf) return null;

  const safeLang = /^[a-z]{3}(?:\+[a-z]{3})*$/.test(language) ? language : 'eng';
  return withTempDir('giantpdf-ocr-', async (dir) => {
    const inPath = path.join(dir, 'scan.pdf');
    const outPath = path.join(dir, 'searchable.pdf');
    await fs.writeFile(inPath, bytes);

    try {
      await execFileAsync(
        'ocrmypdf',
        ['--skip-text', '--deskew', '--rotate-pages', '--output-type', 'pdf', '-l', safeLang, inPath, outPath],
        { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 }
      );
    } catch {
      await execFileAsync(
        'ocrmypdf',
        ['--skip-text', '--output-type', 'pdf', '-l', safeLang, inPath, outPath],
        { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 }
      );
    }

    const outBuf = await fs.readFile(outPath);
    return {
      bytes: new Uint8Array(outBuf),
      engineLabel: `OCRmyPDF + Tesseract (${safeLang})`,
    };
  });
}

/**
 * Runs QPDF AES-256 encryption or decryption when qpdf is installed on the host.
 */
export async function manipulateWithQpdf(
  mode: 'protect' | 'unlock',
  bytes: Uint8Array,
  password: string
): Promise<{ bytes: Uint8Array; engineLabel: string } | null> {
  const caps = await detectNativeCapabilities();
  if (!caps.qpdf) return null;

  return withTempDir('giantpdf-qpdf-', async (dir) => {
    const inPath = path.join(dir, 'in.pdf');
    const outPath = path.join(dir, 'out.pdf');
    await fs.writeFile(inPath, bytes);

    const args =
      mode === 'protect'
        ? ['--encrypt', password, `${password}__owner`, '256', '--', inPath, outPath]
        : [`--password=${password}`, '--decrypt', inPath, outPath];

    await execFileAsync('qpdf', args, { timeout: 30_000 });
    const outBuf = await fs.readFile(outPath);
    return {
      bytes: new Uint8Array(outBuf),
      engineLabel: mode === 'protect' ? 'QPDF AES-256 Security Engine' : 'QPDF Lossless Decryption Engine',
    };
  });
}
