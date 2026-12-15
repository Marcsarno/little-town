// How each place looks on signs, buttons and buildings: a picture (emoji), a colour and a short name.
// Picture signs are drawn on a canvas once and shared.
import * as THREE from 'three';

export interface PlaceLook { icon: string; color: string; wall: number; roof: number; short: string }

export const LOOKS: Record<string, PlaceLook> = {
  home: { icon: '🏠', color: '#ff8fb1', wall: 0xffe3d1, roof: 0xe86f7e, short: 'Home' },
  tennis: { icon: '🎾', color: '#9bd44e', wall: 0xe9f6d8, roof: 0x5aa86a, short: 'Tennis' },
  park: { icon: '🌳', color: '#4fbf7a', wall: 0xd7f0d0, roof: 0x3f9a60, short: 'Park' },
  dojo: { icon: '🥋', color: '#ff9f43', wall: 0xfff0d6, roof: 0xd0503c, short: 'Gym' },
  shoe_store: { icon: '👟', color: '#ff7a59', wall: 0xffe8dc, roof: 0x3f7fd0, short: 'Shoes' },
  squishy_shop: { icon: '🧸', color: '#c77dff', wall: 0xf4e2ff, roof: 0xa66bd8, short: 'Squishies' },
  school: { icon: '🏫', color: '#5eb3ff', wall: 0xfff6c9, roof: 0xd66a4a, short: 'School' },
};

const OTHER: PlaceLook = { icon: '📍', color: '#ff7a7a', wall: 0xf3efe6, roof: 0x8fa3c9, short: '' };

export const lookOf = (id: string, name = id): PlaceLook => LOOKS[id] ?? { ...OTHER, short: name };

const EMOJI_FONT = '"Apple Color Emoji", "Noto Color Emoji", "Segoe UI Emoji", sans-serif';
const TEXT_FONT = 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", Nunito, system-ui, sans-serif';

const cache = new Map<string, THREE.CanvasTexture>();

/** A round picture badge with the place's name on a ribbon underneath (512 x 512). */
export function signTexture(id: string, name: string): THREE.CanvasTexture {
  const key = id + '|' + name;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const look = lookOf(id, name);
  // badge
  g.fillStyle = 'rgba(74, 47, 60, 0.25)';
  g.beginPath(); g.arc(256, 214, 176, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fffaf0';
  g.beginPath(); g.arc(256, 200, 176, 0, Math.PI * 2); g.fill();
  g.lineWidth = 22;
  g.strokeStyle = look.color;
  g.beginPath(); g.arc(256, 200, 160, 0, Math.PI * 2); g.stroke();
  g.font = `200px ${EMOJI_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(look.icon, 256, 214);
  // ribbon
  const label = name.length > 14 ? look.short || name : name;
  g.font = `bold 62px ${TEXT_FONT}`;
  const w = Math.min(500, g.measureText(label).width + 70);
  g.fillStyle = look.color;
  roundRect(g, 256 - w / 2, 384, w, 92, 46);
  g.fill();
  g.fillStyle = 'white';
  g.fillText(label, 256, 432, 480);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** A soft round glow (for rings and bubbles). */
export function glowTexture(): THREE.CanvasTexture {
  const hit = cache.get('|glow');
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  cache.set('|glow', t);
  return t;
}
