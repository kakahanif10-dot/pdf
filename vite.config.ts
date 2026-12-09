import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = import.meta.dirname;
          const distDir = path.resolve(rootDir, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }

          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          // Copy offline Tesseract worker, WASM cores, and language traineddata for static hosting (Vercel)
          const workerSrc = path.resolve(rootDir, 'node_modules/tesseract.js/dist/worker.min.js');
          if (fs.existsSync(workerSrc)) {
            const workerDest = path.resolve(distDir, 'tesseract/worker.min.js');
            fs.mkdirSync(path.dirname(workerDest), {recursive: true});
            fs.copyFileSync(workerSrc, workerDest);
          }

          const coreSrcDir = path.resolve(rootDir, 'node_modules/tesseract.js-core');
          if (fs.existsSync(coreSrcDir)) {
            const coreDestDir = path.resolve(distDir, 'tesseract/core');
            fs.mkdirSync(coreDestDir, {recursive: true});
            for (const entry of fs.readdirSync(coreSrcDir)) {
              if (entry.startsWith('tesseract-core')) {
                fs.copyFileSync(path.join(coreSrcDir, entry), path.join(coreDestDir, entry));
              }
            }
          }

          const tessLangs = ['eng', 'spa', 'fra', 'deu', 'por', 'ita'];
          const tessDestDir = path.resolve(distDir, 'tessdata');
          fs.mkdirSync(tessDestDir, {recursive: true});
          for (const lang of tessLangs) {
            const dataSrc = path.resolve(
              rootDir,
              `node_modules/@tesseract.js-data/${lang}/4.0.0/${lang}.traineddata.gz`,
            );
            if (fs.existsSync(dataSrc)) {
              fs.copyFileSync(dataSrc, path.join(tessDestDir, `${lang}.traineddata.gz`));
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
    },
  };
});
