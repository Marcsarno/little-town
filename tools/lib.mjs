// Shared helpers for the headless tools: a tiny static server for dist/ (real 404s, like a phone
// host), and a headless Chromium with software WebGL (SwiftShader through ANGLE).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { PHONE } from './layout.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.glb': 'model/gltf-binary', '.png': 'image/png', '.webp': 'image/webp', '.ktx2': 'image/ktx2', '.svg': 'image/svg+xml',
};

/**
 * Serve dist/ (models come from public/models so new art shows up without a rebuild; an optimized
 * build folder given by --dist serves its own models/).
 * With art = false every models/ request is a 404: the game runs on its built-in placeholders.
 */
export function serveDist({ art = true, dir = null } = {}) {
  dir = dir ?? distArg();
  // a build folder whose models/ went through tools/optimize-models.mjs (it leaves optimized.json there)
  // serves its own models; otherwise they come from public/models so new art shows up without a rebuild
  const ownModels = !!dir && fs.existsSync(path.join(path.resolve(dir), 'models', 'optimized.json'));
  const dist = dir ? path.resolve(dir) : path.join(ROOT, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('no dist/ build: run `npm run build` first');
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    const roots = rel.startsWith('models/') ? (art ? [ownModels ? dist : path.join(ROOT, 'public')] : []) : [dist];
    for (const r of roots) {
      const file = path.join(r, rel);
      if (file.startsWith(r) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
        fs.createReadStream(file).pipe(res);
        return;
      }
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }));
  });
}

/** `--dist <dir>` on the command line of the running tool, if any (else dist/). */
function distArg() {
  const a = process.argv;
  return a.includes('--dist') ? a[a.indexOf('--dist') + 1] : null;
}

export const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export async function launch() {
  return chromium.launch({ args: GL_ARGS });
}

/**
 * Open the game (default: the reference phone, 390 x 844 at 2x, see tools/layout.mjs); collects
 * console errors/warnings and 404s. On the reference phone size the page pretends to have the
 * iPhone's safe areas (47 px top, 34 px bottom: ?safe=47,34) unless `safe` says otherwise
 * (false for none, or a 'top,bottom' string).
 */
export async function openGame(browser, baseUrl, { width = PHONE.width, height = PHONE.height, scale = PHONE.scale, query = '', safe } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: true });
  if (safe === undefined) safe = width === PHONE.width && height === PHONE.height ? '47,34' : false;
  if (safe && !/(^|&)safe=/.test(query)) query = query ? `${query}&safe=${safe}` : `safe=${safe}`;
  const log = { errors: [], missing: [] };
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') log.errors.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => log.errors.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() === 404) log.missing.push(new URL(r.url()).pathname); });
  await page.goto(baseUrl + (query ? '?' + query : ''), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__lt, null, { timeout: 120000 });
  await page.evaluate(() => window.__lt.ready);
  return { page, log };
}

/**
 * Console errors that are not explained by a model file being absent (a missing model is expected
 * while the art is being made: the game uses its placeholder and the browser logs a 404).
 */
export function realErrors(log) {
  const n404 = log.missing.filter((p) => p.includes('/models/')).length;
  let skip = n404;
  return log.errors.filter((e) => {
    if (skip > 0 && /Failed to load resource: the server responded with a status of 404/.test(e)) { skip--; return false; }
    return true;
  });
}
