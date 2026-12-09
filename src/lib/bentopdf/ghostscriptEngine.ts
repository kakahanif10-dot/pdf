import { getBentoWasmUrl } from './wasmConfig';

interface GhostscriptModule {
  FS: {
    writeFile(path: string, data: Uint8Array | string): void;
    readFile(path: string, opts?: { encoding?: 'binary' }): Uint8Array;
    unlink(path: string): void;
  };
  callMain(args: string[]): number;
}

let cachedGsModule: GhostscriptModule | null = null;
let loadGsPromise: Promise<GhostscriptModule> | null = null;

/**
 * Loads BentoPDF's @bentopdf/gs-wasm module from VITE_WASM_GS_URL (jsDelivr CDN).
 */
export async function loadBentoGhostscript(): Promise<GhostscriptModule> {
  if (typeof window === 'undefined') {
    throw new Error('Ghostscript WASM requires a browser environment.');
  }
  if (cachedGsModule) return cachedGsModule;
  if (loadGsPromise) return loadGsPromise;

  loadGsPromise = (async () => {
    const gsBaseUrl = getBentoWasmUrl('ghostscript');
    const gsJsUrl = `${gsBaseUrl}gs.js`;
    const response = await fetch(gsJsUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch gs.js: HTTP ${response.status}`);
    }
    const jsText = await response.text();
    const blobUrl = URL.createObjectURL(new Blob([jsText], { type: 'application/javascript' }));
    try {
      const gsMod = await import(/* @vite-ignore */ blobUrl);
      const Factory = gsMod.default;
      const gs = (await Factory({
        locateFile: (p: string) => (p.endsWith('.wasm') ? `${gsBaseUrl}gs.wasm` : `${gsBaseUrl}${p}`),
        print: () => {},
        printErr: () => {},
      })) as GhostscriptModule;
      cachedGsModule = gs;
      return gs;
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  })().catch((err) => {
    loadGsPromise = null;
    throw err;
  });

  return loadGsPromise;
}

export async function convertToPdfAWithBentoGs(
  pdfData: Uint8Array,
  part: '1' | '2' | '3' = '2'
): Promise<Uint8Array> {
  const gs = await loadBentoGhostscript();
  const inputPath = '/tmp/gs_in.pdf';
  const outputPath = '/tmp/gs_out_pdfa.pdf';
  const iccPath = '/tmp/gs_srgb.icc';
  const defPath = '/tmp/gs_pdfa.ps';

  const iccResp = await fetch('/sRGB_IEC61966-2-1_no_black_scaling.icc');
  if (!iccResp.ok) {
    throw new Error('Missing sRGB ICC profile for Ghostscript PDF/A conversion.');
  }
  const iccData = new Uint8Array(await iccResp.arrayBuffer());
  const iccHex = Array.from(iccData)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const subtype = part === '1' ? '/GTS_PDFA1' : '/GTS_PDFA';
  const pdfaPs = `%!
/_objdef {icc_PDFA} /type /stream /OBJ pdfmark
[{icc_PDFA} << /N 3 >> /PUT pdfmark
[{icc_PDFA} <${iccHex}> /PUT pdfmark
/_objdef {OutputIntent_PDFA} /type /dict /OBJ pdfmark
[{OutputIntent_PDFA} << /Type /OutputIntent /S ${subtype} /DestOutputProfile {icc_PDFA} /OutputConditionIdentifier (sRGB IEC61966-2.1) /Info (sRGB IEC61966-2.1) /RegistryName (http://www.color.org) >> /PUT pdfmark
[{Catalog} << /OutputIntents [ {OutputIntent_PDFA} ] >> /PUT pdfmark`;

  gs.FS.writeFile(inputPath, pdfData);
  gs.FS.writeFile(iccPath, iccData);
  gs.FS.writeFile(defPath, pdfaPs);

  try {
    const exitCode = gs.callMain([
      '-dSAFER',
      '-dBATCH',
      '-dNOPAUSE',
      '-sDEVICE=pdfwrite',
      `-dPDFA=${part}`,
      '-dPDFACompatibilityPolicy=1',
      `-dCompatibilityLevel=${part === '1' ? '1.4' : '1.7'}`,
      '-sColorConversionStrategy=UseDeviceIndependentColor',
      '-sICCProfilesDir=/tmp/',
      `-sOutputICCProfile=${iccPath}`,
      `-sDefaultRGBProfile=${iccPath}`,
      `-sBlendColorProfile=${iccPath}`,
      '-dCompressPages=true',
      '-dEmbedAllFonts=true',
      '-dSubsetFonts=true',
      `-sOutputFile=${outputPath}`,
      defPath,
      inputPath,
    ]);
    if (exitCode !== 0) {
      throw new Error(`Ghostscript WASM PDF/A exited with code ${exitCode}.`);
    }
    const output = gs.FS.readFile(outputPath, { encoding: 'binary' });
    if (!output || output.length === 0) {
      throw new Error('Ghostscript WASM produced empty PDF/A output.');
    }
    return new Uint8Array(output);
  } finally {
    for (const p of [inputPath, outputPath, iccPath, defPath]) {
      try {
        gs.FS.unlink(p);
      } catch {
        // ignore cleanup
      }
    }
  }
}

export async function compressWithBentoGsWasm(
  pdfData: Uint8Array,
  preset: 'screen' | 'ebook' | 'printer' = 'ebook'
): Promise<Uint8Array> {
  const gs = await loadBentoGhostscript();
  const inputPath = '/tmp/gs_comp_in.pdf';
  const outputPath = '/tmp/gs_comp_out.pdf';
  gs.FS.writeFile(inputPath, pdfData);

  try {
    const exitCode = gs.callMain([
      '-dSAFER',
      '-dBATCH',
      '-dNOPAUSE',
      '-sDEVICE=pdfwrite',
      `-dPDFSETTINGS=/${preset}`,
      '-dCompatibilityLevel=1.6',
      '-dEmbedAllFonts=true',
      '-dSubsetFonts=true',
      `-sOutputFile=${outputPath}`,
      inputPath,
    ]);
    if (exitCode !== 0) {
      throw new Error(`Ghostscript WASM compress exited with code ${exitCode}.`);
    }
    const out = gs.FS.readFile(outputPath, { encoding: 'binary' });
    return new Uint8Array(out);
  } finally {
    for (const p of [inputPath, outputPath]) {
      try {
        gs.FS.unlink(p);
      } catch {
        // ignore
      }
    }
  }
}

export async function repairWithBentoGsWasm(pdfData: Uint8Array): Promise<Uint8Array> {
  const gs = await loadBentoGhostscript();
  const inputPath = '/tmp/gs_rep_in.pdf';
  const outputPath = '/tmp/gs_rep_out.pdf';
  gs.FS.writeFile(inputPath, pdfData);

  try {
    gs.callMain([
      '-dSAFER',
      '-dBATCH',
      '-dNOPAUSE',
      '-sDEVICE=pdfwrite',
      `-sOutputFile=${outputPath}`,
      inputPath,
    ]);
    const out = gs.FS.readFile(outputPath, { encoding: 'binary' });
    if (!out || out.length === 0) {
      throw new Error('Ghostscript WASM repair produced empty output.');
    }
    return new Uint8Array(out);
  } finally {
    for (const p of [inputPath, outputPath]) {
      try {
        gs.FS.unlink(p);
      } catch {
        // ignore
      }
    }
  }
}
