export type BentoWasmPackage = 'pymupdf' | 'ghostscript' | 'cpdf';

export const BENTO_WASM_CDN_DEFAULTS: Record<BentoWasmPackage, string> = {
  pymupdf: 'https://cdn.jsdelivr.net/npm/@bentopdf/pymupdf-wasm@0.11.16/',
  ghostscript: 'https://cdn.jsdelivr.net/npm/@bentopdf/gs-wasm@0.1.1/assets/',
  cpdf: 'https://cdn.jsdelivr.net/npm/coherentpdf@2.5.5/dist/',
};

function withTrailingSlash(url: string): string {
  return url.endsWith('/') ? url : `${url}/`;
}

export function getBentoWasmUrl(pkg: BentoWasmPackage): string {
  const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : undefined;
  let configured: string | undefined;
  if (pkg === 'pymupdf') configured = env?.VITE_WASM_PYMUPDF_URL;
  else if (pkg === 'ghostscript') configured = env?.VITE_WASM_GS_URL;
  else if (pkg === 'cpdf') configured = env?.VITE_WASM_CPDF_URL;

  return withTrailingSlash((configured || BENTO_WASM_CDN_DEFAULTS[pkg]).trim());
}

export function getLocalOrCdnCpdfScriptUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/coherentpdf.browser.min.js`;
  }
  return `${getBentoWasmUrl('cpdf')}coherentpdf.browser.min.js`;
}

export function isSharedArrayBufferAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof SharedArrayBuffer !== 'undefined' &&
    Boolean(window.crossOriginIsolated)
  );
}
