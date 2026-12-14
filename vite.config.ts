import { resolve } from 'node:path';
import { build, defineConfig, type Plugin } from 'vite';

// `vite build` makes a static multi-file build in dist/. Models are not bundled: the game fetches
// `models/<name>.glb` (+ `.json` sidecar) at run time, so the art can change without a rebuild.
//
// Two pages: the game (index.html) and the character / animation viewer (viewer.html, src/viewer/, docs/VIEWER.md).
// The viewer is built right after the game, by its own Vite build into the same folder (see viewerPage). Putting
// both pages in one `rollupOptions.input` is the usual multi-page setup, but Rollup then pulls everything the two
// pages share (three.js, the loader, the actors: about 680 KB) out of the game's entry file into a shared chunk,
// so the game's entry shrinks from 903 KB to 220 KB and its load graph changes. A second build leaves every byte
// of the game's build as it was; the viewer carries its own copy of the shared code and nothing in the game links to it.
function viewerPage(): Plugin {
  let outDir = '';
  let root = '';
  return {
    name: 'little-town-viewer-page',
    apply: 'build',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
      root = c.root;
    },
    async closeBundle() {
      if (this.meta.watchMode) return;
      await build({
        configFile: false,
        root,
        base: './',
        publicDir: false,        // the models are already in the game's build
        logLevel: 'warn',
        build: {
          target: 'es2020',
          outDir,
          emptyOutDir: false,
          chunkSizeWarningLimit: 2000,
          rollupOptions: { input: { viewer: resolve(root, 'viewer.html') } },
        },
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [viewerPage()],
  build: {
    target: 'es2020',
    outDir: 'dist',
    chunkSizeWarningLimit: 2000,
    rollupOptions: { input: { index: resolve(__dirname, 'index.html') } },
  },
  server: { host: true, port: 5190, strictPort: true },
  preview: { host: true, port: 4190, strictPort: true },
});
