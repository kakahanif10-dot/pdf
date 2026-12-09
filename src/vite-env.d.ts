/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BRAND_NAME?: string;
  readonly VITE_FOOTER_TEXT?: string;
  readonly VITE_WASM_PYMUPDF_URL?: string;
  readonly VITE_WASM_GS_URL?: string;
  readonly VITE_WASM_CPDF_URL?: string;
  readonly VITE_TESSERACT_WORKER_URL?: string;
  readonly VITE_TESSERACT_CORE_URL?: string;
  readonly VITE_TESSERACT_LANG_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
