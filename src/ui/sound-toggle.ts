// The one sound switch: a round speaker button on the title screen only (it lives inside the title
// card, so it goes away with it). Taps cycle: all sound -> music off (effects stay) -> all off -> all.
// The choice is stored by audio.ts in localStorage 'little-town-sound' (not in the game save).
// Mounted from here, without touching the title code: it waits for the title card to exist.
import { audio, type SoundMode } from '../core/audio';
import './sound-toggle.css';

const ORDER: SoundMode[] = ['all', 'fx', 'off'];
const LABEL: Record<SoundMode, string> = { all: 'Sound on', fx: 'Music off, sound effects on', off: 'All sound off' };

const SPEAKER = '<path d="M3 9.5v5h3.6l4.9 4V5.5l-4.9 4z" fill="currentColor"/>';
const ICON: Record<SoundMode, string> = {
  all: `<svg viewBox="0 0 24 24" aria-hidden="true">${SPEAKER}<path d="M14.6 9a4.2 4.2 0 0 1 0 6M17.2 6.3a8 8 0 0 1 0 11.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  // a crossed-out music note: the effects stay, the tune goes
  fx: `<svg viewBox="0 0 24 24" aria-hidden="true">${SPEAKER}<g class="note"><circle cx="17.3" cy="15.6" r="2.2" fill="currentColor"/><path d="M19.5 15.6V6.2l2.8 1.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g><path d="M13.2 4.5l9 15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  off: `<svg viewBox="0 0 24 24" aria-hidden="true">${SPEAKER}<path d="M15 9.5l5.5 5.5M20.5 9.5L15 15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
};

function mount(title: HTMLElement) {
  if (title.querySelector('.lt-sound')) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'lt-sound';
  const show = () => {
    b.dataset.mode = audio.mode;
    b.innerHTML = ICON[audio.mode];
    b.setAttribute('aria-label', LABEL[audio.mode]);
    b.title = LABEL[audio.mode];
  };
  show();
  // like the other buttons: act the moment the finger lands, and keep the touch away from the joystick
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    audio.unlock();
    audio.setMode(ORDER[(ORDER.indexOf(audio.mode) + 1) % ORDER.length]);
    show();
    if (audio.mode !== 'off') audio.pop(audio.mode === 'all' ? 1.2 : 0.9, 0.2);
  });
  title.appendChild(b);
}

/** Find the title card (the HUD builds it a moment after this module loads). */
function find() {
  const t = document.querySelector<HTMLElement>('#game .hud .title');
  if (t) { mount(t); return true; }
  return false;
}
if (!find()) {
  const mo = new MutationObserver(() => { if (find()) mo.disconnect(); });
  mo.observe(document.documentElement, { childList: true, subtree: true });
  // the title only ever exists at the start: stop looking after a while
  setTimeout(() => mo.disconnect(), 30000);
}
