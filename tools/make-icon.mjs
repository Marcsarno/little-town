// Draws the home-screen icon (public/apple-touch-icon.png, 180x180) from an inline SVG:
// a cosy little house with a heart window on a warm pink ground. Run: node tools/make-icon.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { ROOT, GL_ARGS } from './lib.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
  <defs><radialGradient id="bg" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#ffe6da"/><stop offset="1" stop-color="#f59ab3"/></radialGradient></defs>
  <rect width="180" height="180" fill="url(#bg)"/>
  <ellipse cx="90" cy="150" rx="62" ry="12" fill="#e07895" opacity="0.45"/>
  <path d="M40 86 L90 44 L140 86 Z" fill="#e8546f" stroke="#c93c5a" stroke-width="5" stroke-linejoin="round"/>
  <rect x="50" y="82" width="80" height="62" rx="10" fill="#fff6ea" stroke="#e8b48f" stroke-width="4"/>
  <rect x="80" y="108" width="22" height="36" rx="8" fill="#7cc6b2"/>
  <path d="M68 98 c-6 -8 -18 -2 -10 7 l10 9 l10 -9 c8 -9 -4 -15 -10 -7z" fill="#ff7a9a"/>
  <circle cx="122" cy="40" r="5" fill="#fff"/><circle cx="146" cy="62" r="3.5" fill="#fff"/><circle cx="34" cy="56" r="4" fill="#fff"/>
</svg>`;

const browser = await chromium.launch({ args: GL_ARGS });
const page = await browser.newPage({ viewport: { width: 180, height: 180 } });
await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
const out = path.join(ROOT, 'public', 'apple-touch-icon.png');
await page.screenshot({ path: out, clip: { x: 0, y: 0, width: 180, height: 180 } });
await browser.close();
console.log('wrote', out);
