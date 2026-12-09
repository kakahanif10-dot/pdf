import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface NativeCapabilities {
  ghostscript: boolean;
  ghostscriptVersion: string | null;
  libreoffice: boolean;
  sofficeBin: string | null;
  qpdf: boolean;
  ocrmypdf: boolean;
  tesseractCli: boolean;
  chromium: string | null;
  python3: boolean;
  pythonPdf2Docx: boolean;
  pythonPdfPlumber: boolean;
  pythonFitZ: boolean;
}

let cachedCapabilities: NativeCapabilities | null = null;

async function checkBinary(names: string[]): Promise<string | null> {
  for (const name of names) {
    try {
      const { stdout } = await execFileAsync('which', [name], { timeout: 2000 });
      const resolved = stdout.trim();
      if (resolved) return resolved;
    } catch {
      // Binary not installed
    }
  }
  return null;
}

async function checkPythonModule(moduleName: string): Promise<boolean> {
  try {
    await execFileAsync('python3', ['-c', `import ${moduleName}`], { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

export async function detectNativeCapabilities(forceRefresh = false): Promise<NativeCapabilities> {
  if (cachedCapabilities && !forceRefresh) {
    return cachedCapabilities;
  }

  const [gsBin, sofficeBin, qpdfBin, ocrmypdfBin, tesseractBin, chromiumBin, pythonBin] = await Promise.all([
    checkBinary(['gs']),
    checkBinary(['soffice', 'libreoffice']),
    checkBinary(['qpdf']),
    checkBinary(['ocrmypdf']),
    checkBinary(['tesseract']),
    checkBinary(['chromium', 'chromium-browser', 'google-chrome']),
    checkBinary(['python3']),
  ]);

  let gsVersion: string | null = null;
  if (gsBin) {
    try {
      const { stdout } = await execFileAsync(gsBin, ['--version'], { timeout: 2000 });
      gsVersion = stdout.trim() || null;
    } catch {
      gsVersion = 'detected';
    }
  }

  let pythonPdf2Docx = false;
  let pythonPdfPlumber = false;
  let pythonFitZ = false;
  if (pythonBin) {
    [pythonPdf2Docx, pythonPdfPlumber, pythonFitZ] = await Promise.all([
      checkPythonModule('pdf2docx'),
      checkPythonModule('pdfplumber'),
      checkPythonModule('fitz'),
    ]);
  }

  cachedCapabilities = {
    ghostscript: Boolean(gsBin),
    ghostscriptVersion: gsVersion,
    libreoffice: Boolean(sofficeBin),
    sofficeBin,
    qpdf: Boolean(qpdfBin),
    ocrmypdf: Boolean(ocrmypdfBin),
    tesseractCli: Boolean(tesseractBin),
    chromium: chromiumBin,
    python3: Boolean(pythonBin),
    pythonPdf2Docx,
    pythonPdfPlumber,
    pythonFitZ,
  };

  return cachedCapabilities;
}
