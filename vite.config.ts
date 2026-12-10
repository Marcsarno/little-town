import { defineConfig } from 'vite';

// `vite build` makes a static multi-file build in dist/. Models are not bundled: the game fetches
// `models/<name>.glb` (+ `.json` sidecar) at run time, so the art can change without a rebuild.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    chunkSizeWarningLimit: 2000,
  },
  server: { host: true, port: 5190, strictPort: true },
  preview: { host: true, port: 4190, strictPort: true },
});
