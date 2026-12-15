import { resolve } from 'node:path';
import { defineConfig } from 'vite';
// Used only by tools/export-character.mjs (own outDir, never dist/).
export default defineConfig({
  base: './', publicDir: false,
  build: { target: 'es2020', chunkSizeWarningLimit: 4000, rollupOptions: { input: { export: resolve(__dirname, 'export.html') } } },
});
