import { PDFDocument } from 'pdf-lib';

export interface QpdfModuleInstance {
  FS: {
    writeFile: (path: string, data: Uint8Array) => void;
    readFile: (path: string, opts?: { encoding?: 'binary' }) => Uint8Array;
    unlink: (path: string) => void;
  };
  callMain: (args: string[]) => number;
}

let cachedQpdfPromise: Promise<QpdfModuleInstance> | null = null;

function isNodeRuntime(): boolean {
  return typeof process !== 'undefined' && Boolean(process.versions?.node) && typeof window === 'undefined';
}

/**
 * Initializes BentoPDF's @neslinesli93/qpdf-wasm engine in either Node.js or Browser.
 */
export async function getBentoQpdf(): Promise<QpdfModuleInstance> {
  if (!cachedQpdfPromise) {
    cachedQpdfPromise = (async () => {
      const { default: createModule } = await import('@neslinesli93/qpdf-wasm');
      if (isNodeRuntime()) {
        const fs = await import(/* @vite-ignore */ 'node:fs');
        const path = await import(/* @vite-ignore */ 'node:path');
        const wasmPath = path.resolve(process.cwd(), 'node_modules/@neslinesli93/qpdf-wasm/dist/qpdf.wasm');
        const wasmBinary = fs.readFileSync(wasmPath);
        return (await createModule({
          locateFile: () => wasmPath,
          wasmBinary,
          print: () => {},
          printErr: () => {},
        } as Parameters<typeof createModule>[0])) as unknown as QpdfModuleInstance;
      }

      return (await createModule({
        locateFile: () => '/qpdf.wasm',
        print: () => {},
        printErr: () => {},
      } as Parameters<typeof createModule>[0])) as unknown as QpdfModuleInstance;
    })().catch((err) => {
      cachedQpdfPromise = null;
      throw err;
    });
  }
  return cachedQpdfPromise;
}

function makeTmpIds(prefix: string): { inPath: string; outPath: string } {
  const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  return {
    inPath: `/bento_${prefix}_in_${uid}.pdf`,
    outPath: `/bento_${prefix}_out_${uid}.pdf`,
  };
}

export async function runBentoQpdfArgs(
  inputBytes: Uint8Array,
  argsBuilder: (inPath: string, outPath: string) => string[],
  prefix = 'op'
): Promise<Uint8Array> {
  const qpdf = await getBentoQpdf();
  const { inPath, outPath } = makeTmpIds(prefix);
  qpdf.FS.writeFile(inPath, inputBytes);
  try {
    qpdf.callMain(argsBuilder(inPath, outPath));
    const output = qpdf.FS.readFile(outPath, { encoding: 'binary' });
    if (!output || output.length === 0) {
      throw new Error('QPDF produced an empty output file.');
    }
    return new Uint8Array(output);
  } finally {
    try {
      qpdf.FS.unlink(inPath);
    } catch {
      // ignore cleanup
    }
    try {
      qpdf.FS.unlink(outPath);
    } catch {
      // ignore cleanup
    }
  }
}

/**
 * Repairs damaged cross-reference tables & stream wrappers via BentoPDF's QPDF pipeline.
 */
export async function repairPdfWithBentoQpdf(inputBytes: Uint8Array): Promise<Uint8Array> {
  const qpdf = await getBentoQpdf();
  const { inPath, outPath } = makeTmpIds('repair');
  qpdf.FS.writeFile(inPath, inputBytes);
  try {
    try {
      qpdf.callMain([inPath, '--decrypt', outPath]);
    } catch {
      // QPDF may exit with non-zero warning code while still writing recovered PDF
    }
    const output = qpdf.FS.readFile(outPath, { encoding: 'binary' });
    if (!output || output.length === 0) {
      throw new Error('QPDF repair did not produce a valid PDF.');
    }
    return new Uint8Array(output);
  } finally {
    try {
      qpdf.FS.unlink(inPath);
    } catch {
      // ignore
    }
    try {
      qpdf.FS.unlink(outPath);
    } catch {
      // ignore
    }
  }
}

/**
 * BentoPDF's loadPdfDocument: repairs malformed structure via QPDF before loading into pdf-lib.
 */
export async function loadPdfDocumentWithBento(
  pdf: Uint8Array | ArrayBuffer,
  options?: Parameters<typeof PDFDocument.load>[1]
): Promise<PDFDocument> {
  const inputBytes = pdf instanceof Uint8Array ? pdf : new Uint8Array(pdf);
  const loadOpts = {
    ignoreEncryption: true,
    throwOnInvalidObject: false,
    ...options,
  };

  try {
    const repaired = await repairPdfWithBentoQpdf(inputBytes);
    return await PDFDocument.load(repaired, loadOpts);
  } catch {
    return PDFDocument.load(inputBytes, loadOpts);
  }
}

/**
 * Removes unreferenced objects after redaction/signing using QPDF garbage collection.
 */
export async function removeUnreferencedObjectsWithBento(pdfBytes: Uint8Array): Promise<Uint8Array> {
  try {
    return await runBentoQpdfArgs(pdfBytes, (inP, outP) => [inP, outP], 'gc');
  } catch {
    return pdfBytes;
  }
}

/**
 * BentoPDF's 256-bit AES encryption using QPDF WASM.
 */
export async function encryptPdfWithBentoQpdf(
  inputBytes: Uint8Array,
  userPassword: string,
  ownerPassword?: string
): Promise<Uint8Array> {
  const effectiveOwner = ownerPassword || `${userPassword}__owner`;
  return runBentoQpdfArgs(
    inputBytes,
    (inP, outP) => {
      const args = [inP, '--encrypt', userPassword, effectiveOwner, '256'];
      if (effectiveOwner !== userPassword) {
        args.push(
          '--modify=none',
          '--extract=n',
          '--print=none',
          '--accessibility=n',
          '--annotate=n',
          '--assemble=n',
          '--form=n',
          '--modify-other=n'
        );
      }
      args.push('--', outP);
      return args;
    },
    'encrypt'
  );
}

/**
 * BentoPDF's lossless vector-preserving decryption using QPDF WASM.
 */
export async function decryptPdfWithBentoQpdf(
  inputBytes: Uint8Array,
  password: string
): Promise<Uint8Array> {
  try {
    return await runBentoQpdfArgs(
      inputBytes,
      (inP, outP) => [`--password=${password}`, '--decrypt', inP, outP],
      'decrypt'
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (msg.includes('password') || msg.includes('invalid')) {
      throw new Error('Incorrect PDF password. Please check your password and try again.');
    }
    throw new Error('Incorrect PDF password or unsupported encryption format.');
  }
}
