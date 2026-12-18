// The iPad's screen (docs/IPAD.md): real page UI laid over the 3D screen, at one design size (W0 x H0, the screen as
// it is on a 390 x 844 phone) and scaled onto it. The home screen has five big tiles; every app has a top bar, a
// body that may scroll and the big round Home dot. `paint()` draws the same home screen (or an app's top bar) on a
// canvas for the 3D screen while the iPad comes up and goes down, so the screen is never a black slab.
import { save } from '../../core/save';
import { questById } from '../quests/defs';
import { ipadSave, keepsakes, markRead, offerPin, PINS, threads, todo, unread, mapPoint, type Msg, type Thread } from './data';

export const W0 = 272;
export const H0 = 362;

export type AppId = 'home' | 'messages' | 'todo' | 'map' | 'squishies' | 'shelf';

interface Tile { id: Exclude<AppId, 'home'>; name: string; icon: string; color: string; x: number; y: number; w: number; h: number; wide?: boolean }
/** The home screen: 2 + 1 wide + 2 tiles, each at least 100 px. */
const TILES: Tile[] = [
  { id: 'messages', name: 'Messages', icon: '💬', color: '#4cc98a', x: 10, y: 40, w: 122, h: 100 },
  { id: 'todo', name: 'To do', icon: '📋', color: '#ffad3b', x: 140, y: 40, w: 122, h: 100 },
  { id: 'map', name: 'Map', icon: '🗺️', color: '#4aa8ff', x: 10, y: 148, w: 252, h: 100, wide: true },
  { id: 'squishies', name: 'Squishies', icon: '🧸', color: '#ff7fa8', x: 10, y: 256, w: 122, h: 100 },
  { id: 'shelf', name: 'Shelf', icon: '🏆', color: '#a87bff', x: 140, y: 256, w: 122, h: 100 },
];
const APP: Record<Exclude<AppId, 'home'>, { name: string; icon: string; color: string }> = Object.fromEntries(TILES.map((t) => [t.id, t])) as never;

const HOUSE = '<svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 10.5V20h12v-9.5" fill="#fff"/><rect x="10" y="14" width="4" height="6" rx="1" fill="#ff8fb1"/></svg>';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export interface ScreenDeps {
  /** 'home', 'town', 'park' or a place id. */
  here(): string;
  /** The car (or her) on the town floor, for "You are here" while driving. */
  spot(): { x: number; z: number } | null;
  /** Can the map send her off from here now? */
  canLeave(): boolean;
  /** "Play again" works here (the home). */
  replayHere(): boolean;
  reply(m: Msg): void;
  go(to: string): void;
  again(id: string): void;
  /** Squishy pictures (id -> image URL) and which she owns; asks for them to be made the first time. */
  squishies(): { list: { id: string; name: string }[]; owned: Set<string>; pics: Map<string, string> } | null;
  /** A sound for a tap on the screen. */
  click(): void;
}

export class IpadScreen {
  readonly el: HTMLDivElement;
  app: AppId = 'home';
  private who: string | null = null;
  private pin: string | null = null;
  private down: { id: number; x: number; y: number; act: string | null } | null = null;
  private key = '';

  constructor(parent: HTMLElement, private d: ScreenDeps) {
    const el = (this.el = document.createElement('div'));
    el.className = 'ipad-screen';
    el.hidden = true;
    parent.appendChild(el);
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const t = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      this.down = { id: e.pointerId, x: e.clientX, y: e.clientY, act: t?.dataset.act ?? null };
    });
    const up = (e: PointerEvent) => {
      e.stopPropagation();
      const dn = this.down;
      this.down = null;
      if (!dn || dn.id !== e.pointerId || e.type !== 'pointerup' || !dn.act) return;
      // a finger that slid (scrolling a list) is not a tap
      if (Math.hypot(e.clientX - dn.x, e.clientY - dn.y) > 14) return;
      this.act(dn.act);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  /** Show an app (a fresh look at the game's state). */
  show(app: AppId) {
    this.app = app;
    this.who = null;
    this.pin = null;
    this.render(true);
  }

  /** Do what a tap on `act` does (the tests call this by name too). */
  act(act: string): boolean {
    const [k, v] = act.split(':');
    this.d.click();
    switch (k) {
      case 'app': this.show(v as AppId); return true;
      case 'home': this.show('home'); return true;
      case 'back': this.who = null; this.render(true); return true;
      case 'thread': {
        this.who = v;
        const t = threads().find((x) => x.who === v);
        for (const m of t?.msgs ?? []) if (m.state === 'new') markRead(m.key);
        this.render(true);
        return true;
      }
      case 'reply': {
        const m = threads().flatMap((t) => t.msgs).find((x) => x.state === 'new' && x.id === v) ?? (() => {
          const o = todo().offer;
          return o && o.id === v ? o : null;
        })();
        if (!m) return false;
        markRead(m.key);
        this.d.reply(m);
        return true;
      }
      case 'again': if (!this.d.replayHere()) return false; this.d.again(v); return true;
      case 'pin': this.pin = v; this.render(true); return true;
      case 'go': if (v === this.d.here() || !this.d.canLeave()) return false; this.d.go(v); return true;
    }
    return false;
  }

  /** Re-draw the app if what it shows changed (`force`: always). */
  render(force = false) {
    const html = this.html();
    if (!force && html === this.key) return;
    const body = this.el.querySelector('.ipd-body');
    const scroll = body ? body.scrollTop : 0;
    this.key = html;
    this.el.innerHTML = html;
    const nb = this.el.querySelector('.ipd-body');
    if (nb) {
      if (this.app === 'messages' && this.who) nb.scrollTop = nb.scrollHeight;
      else if (!force) nb.scrollTop = scroll;
    }
  }

  private html(): string {
    if (this.app === 'home') return this.homeHtml();
    const a = APP[this.app];
    const back = this.app === 'messages' && this.who ? '<button class="ipd-back" data-act="back" aria-label="Back">‹</button>' : '';
    const title = this.app === 'messages' && this.who ? threads().find((t) => t.who === this.who)?.name ?? a.name : a.name;
    let body = '';
    let fixed = false;
    if (this.app === 'messages') body = this.who ? this.threadHtml() : this.listHtml();
    else if (this.app === 'todo') body = this.todoHtml();
    else if (this.app === 'map') { body = this.mapHtml(); fixed = true; }
    else if (this.app === 'squishies') body = this.squishyHtml();
    else body = this.shelfHtml();
    return `<div class="ipd-app" data-app="${this.app}"><div class="ipd-bar" style="background:${a.color}">${back}<i>${a.icon}</i><span>${esc(title)}</span></div>`
      + `<div class="ipd-body${fixed ? ' fixed' : ''}">${body}</div><button class="ipd-home" data-act="home" aria-label="Home">${HOUSE}</button></div>`;
  }

  private homeHtml() {
    const n = unread();
    const tiles = TILES.map((t) => `<button class="ipd-tile${t.wide ? ' wide' : ''}" data-act="app:${t.id}" style="left:${t.x}px;top:${t.y}px;width:${t.w}px;height:${t.h}px;background:${t.color}">`
      + `<i>${t.icon}</i><span>${t.name}</span>${t.id === 'messages' && n ? `<b>${n}</b>` : ''}</button>`).join('');
    return `<div class="ipd-app" data-app="home"><div class="ipd-top"><span>Arianna</span><small>☀️ Day ${save.day}</small></div>${tiles}</div>`;
  }

  private listHtml() {
    const list = threads();
    if (!list.length) return '<p class="ipd-empty">No messages yet!</p>';
    return list.map((t) => {
      const m = t.newest;
      const tag = t.unread ? '<em class="new">NEW</em>' : m.state === 'now' ? '<em class="now">now</em>' : m.state === 'done' ? '<em class="done">✓</em>' : '';
      return `<button class="ipd-row" data-act="thread:${t.who}"><i class="face">${t.face}</i><span class="txt"><b>${esc(t.name)}</b><span>${esc(m.text)}</span></span>${tag}</button>`;
    }).join('');
  }

  private threadHtml() {
    const t: Thread | undefined = threads().find((x) => x.who === this.who);
    if (!t) return '<p class="ipd-empty">No messages yet!</p>';
    const parts: string[] = [];
    for (const m of t.msgs) {
      const old = m.state === 'done' ? ' old' : '';
      parts.push(`<div class="ipd-say them${old}">${esc(m.text)}</div>`);
      if (m.state === 'done') parts.push(`<div class="ipd-say me old">${esc(m.reply)}</div><div class="ipd-chip done">${esc(questById(m.id)?.title ?? '')} ✓</div>`);
      else if (m.state === 'now') parts.push(`<div class="ipd-say me">${esc(m.reply)}</div><div class="ipd-chip">You are doing this now</div>`);
      else parts.push(`<button class="ipd-big" data-act="reply:${m.id}">${esc(m.reply)}</button>`);
    }
    return `<div class="ipd-chat">${parts.join('')}</div>`;
  }

  private todoHtml() {
    const td = todo();
    const out: string[] = [];
    if (td.now) {
      out.push(`<p class="ipd-h">${td.now.icon} ${esc(td.now.title)}</p>`);
      for (const s of td.now.steps) out.push(`<div class="ipd-step ${s.state}"><i>${s.state === 'done' ? '✓' : s.state === 'now' ? '▶' : ''}</i><span>${esc(s.text)}</span></div>`);
    }
    if (td.offer) {
      out.push('<p class="ipd-h">People who need you</p>');
      out.push(`<button class="ipd-row" data-act="reply:${td.offer.id}"><i class="face">${td.offer.face}</i><span class="txt"><b>${esc(td.offer.name)}</b><span>${esc(td.offer.text)}</span></span><em class="new">Go!</em></button>`);
    }
    if (!td.now && !td.offer) out.push('<p class="ipd-empty">All done for today! 🌟</p>');
    if (td.again.length) {
      const here = this.d.replayHere();
      out.push(`<p class="ipd-h">Play again${here ? '' : ' (at home)'}</p>`);
      for (const q of td.again) out.push(`<button class="ipd-row${here ? '' : ' off'}" data-act="again:${q.id}"><i class="face">${q.icon}</i><span class="txt"><b>${esc(q.title)}</b></span><em>${here ? '↻' : '🏠'}</em></button>`);
    }
    return out.join('');
  }

  private mapHtml() {
    const W = 252, H = 170;
    const here = this.d.here();
    const bang = offerPin();
    const X = (f: number) => (f * W).toFixed(1), Y = (f: number) => (f * H).toFixed(1);
    // the road loop (three across, three down), the park and its pond, a little river of houses
    const road = (x1: number, y1: number, x2: number, y2: number) => `<line x1="${X(x1)}" y1="${Y(y1)}" x2="${X(x2)}" y2="${Y(y2)}"/>`;
    const svg = `<svg viewBox="0 0 ${W} ${H}"><rect x="0" y="0" width="${W}" height="${H}" fill="#bfe8a8"/>`
      + `<rect x="${X(0.43)}" y="${Y(0.12)}" width="${X(0.2)}" height="${Y(0.36)}" rx="10" fill="#8fd47a"/>`
      + `<ellipse cx="${X(0.6)}" cy="${Y(0.2)}" rx="15" ry="9" fill="#6cc4ff" stroke="#fff" stroke-width="2"/>`
      + `<g stroke="#9aa3b5" stroke-width="13" stroke-linecap="round">${road(0.06, 0.08, 0.94, 0.08)}${road(0.06, 0.55, 0.94, 0.55)}${road(0.06, 0.94, 0.94, 0.94)}${road(0.06, 0.08, 0.06, 0.94)}${road(0.5, 0.08, 0.5, 0.94)}${road(0.94, 0.08, 0.94, 0.94)}</g>`
      + `<g stroke="#fff" stroke-width="2" stroke-dasharray="6 6">${road(0.06, 0.55, 0.94, 0.55)}${road(0.5, 0.08, 0.5, 0.94)}</g></svg>`;
    const pins = PINS.map((p) => `<button class="ipd-pin${p.id === this.pin ? ' sel' : ''}" data-act="pin:${p.id}" style="--c:${p.color};left:${X(p.x)}px;top:${Y(p.y)}px" aria-label="${esc(p.name)}">${p.icon}${p.id === bang ? '<b class="bang">!</b>' : ''}</button>`).join('');
    // "You are here": her place's pin, or the car on the road while she drives
    let me = '';
    const at = PINS.find((p) => p.id === here);
    const s = here === 'town' ? this.d.spot() : null;
    const mp = at ? { x: at.x, y: at.y } : s ? mapPoint(s.x, s.z) : null;
    // (her face sits at the pin's lower left: the "!" is at its upper right)
    if (mp) me = `<i class="ipd-here" style="left:${X(mp.x)}px;top:${Y(mp.y)}px"></i><i class="ipd-me" style="left:${(mp.x * W - (at ? 20 : 0)).toFixed(1)}px;top:${(mp.y * H + (at ? 18 : 0)).toFixed(1)}px">😊</i>`;
    let go = '<div class="ipd-go">Tap a place!</div>';
    const sel = PINS.find((p) => p.id === this.pin);
    if (sel) {
      const left = Math.min(W - 50, Math.max(50, sel.x * W));
      const ty = sel.y * H + (sel.y > 0.6 ? -50 : 26);
      me += `<b class="ipd-tag" style="left:${left.toFixed(1)}px;top:${ty.toFixed(1)}px">${esc(sel.name)}</b>`;
      if (sel.id === here) go = `<div class="ipd-go">${sel.icon} You are here!</div>`;
      else if (!this.d.canLeave()) go = `<div class="ipd-go"><button class="ipd-big off" data-act="go:${sel.id}">${sel.icon} After the lesson</button></div>`;
      else go = `<div class="ipd-go"><button class="ipd-big" data-act="go:${sel.id}">${sel.icon} Go here!</button></div>`;
    }
    return `<div class="ipd-map">${svg}${pins}${me}</div>${go}`;
  }

  private squishyHtml() {
    const s = this.d.squishies();
    if (!s) return '<p class="ipd-empty">Loading... 🧸</p>';
    const cells = s.list.map((q) => {
      const pic = s.pics.get(q.id);
      const own = s.owned.has(q.id);
      return `<div class="ipd-cell${own ? '' : ' off'}" aria-label="${own ? esc(q.name) : '?'}">${pic ? `<img src="${pic}" alt="">` : own ? '🧸' : ''}</div>`;
    }).join('');
    return `<p class="ipd-count">${s.list.filter((q) => s.owned.has(q.id)).length} / ${s.list.length}</p><div class="ipd-grid three">${cells}</div>`;
  }

  private shelfHtml() {
    const list = keepsakes();
    let photo: string | null = null;
    try { photo = localStorage.getItem('lt-photo'); } catch { /* none */ }
    const got = list.filter((k) => k.got).length;
    const cells = list.map((k) => k.got
      ? `<div class="ipd-keep">${k.id === 'keep_photo' && photo ? `<img src="${photo}" alt="">` : `<i>${k.icon}</i>`}<span>${esc(k.name)}</span></div>`
      : '<div class="ipd-keep off"><i>?</i></div>').join('');
    return `<p class="ipd-count">${got} / ${list.length}</p><div class="ipd-grid two">${cells}</div>`;
  }

  /** Test view: the app, the thread, the pin, every tap target's name and box (design px). */
  describe() {
    const acts = [...this.el.querySelectorAll<HTMLElement>('[data-act]')].map((e) => ({ act: e.dataset.act!, x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight, text: (e.textContent ?? '').trim().slice(0, 30) }));
    return { app: this.app, thread: this.who, pin: this.pin, acts, slice: { ...ipadSave() } };
  }

  // ------------------------------------------------------------------ the picture on the 3D screen
  /** Draw the screen as it looks (the home screen, or the app's bar over its colour) on a canvas, `k` px per design px. */
  paint(g: CanvasRenderingContext2D, k: number) {
    g.save();
    g.scale(k, k);
    const bg = g.createLinearGradient(0, 0, W0 * 0.3, H0);
    bg.addColorStop(0, '#ffeaf4');
    bg.addColorStop(1, '#e4efff');
    g.fillStyle = bg;
    g.fillRect(0, 0, W0, H0);
    const font = "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', Nunito, system-ui, sans-serif";
    const emoji = '"Apple Color Emoji", "Noto Color Emoji", "Segoe UI Emoji", sans-serif';
    g.textBaseline = 'middle';
    if (this.app === 'home') {
      g.fillStyle = '#4a2f3c';
      g.font = `900 18px ${font}`;
      g.textAlign = 'left';
      g.fillText('Arianna', 12, 20);
      g.textAlign = 'right';
      g.font = `800 17px ${font}`;
      g.fillText(`Day ${save.day}`, W0 - 12, 20);
      const dw = g.measureText(`Day ${save.day}`).width;
      g.font = `15px ${emoji}`;
      g.fillText('☀️', W0 - 16 - dw, 20);
      for (const t of TILES) {
        g.fillStyle = 'rgba(0,0,0,0.14)';
        rr(g, t.x, t.y + 4, t.w, t.h, 22); g.fill();
        g.fillStyle = t.color;
        rr(g, t.x, t.y, t.w, t.h, 22); g.fill();
        g.textAlign = 'center';
        g.fillStyle = '#fff';
        if (t.wide) {
          g.font = `50px ${emoji}`; g.fillText(t.icon, t.x + t.w / 2 - 50, t.y + t.h / 2 + 2);
          g.font = `900 22px ${font}`; g.fillText(t.name, t.x + t.w / 2 + 30, t.y + t.h / 2 + 1);
        } else {
          g.font = `42px ${emoji}`; g.fillText(t.icon, t.x + t.w / 2, t.y + 38);
          g.font = `900 19px ${font}`; g.fillText(t.name, t.x + t.w / 2, t.y + 78);
        }
        if (t.id === 'messages' && unread()) {
          g.fillStyle = '#fff'; g.beginPath(); g.arc(t.x + t.w - 23, t.y + 23, 15, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#ff3b4f'; g.beginPath(); g.arc(t.x + t.w - 23, t.y + 23, 12, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#fff'; g.font = `900 17px ${font}`; g.fillText(String(unread()), t.x + t.w - 23, t.y + 24);
        }
      }
    } else {
      const a = APP[this.app];
      g.fillStyle = a.color;
      g.fillRect(0, 0, W0, 46);
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.font = `900 21px ${font}`;
      g.fillText(`${a.name}`, W0 / 2 + 14, 24);
      g.font = `24px ${emoji}`;
      g.fillText(a.icon, W0 / 2 - 14 - g.measureText(a.name).width * 0.0 - 50, 24);
      g.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 0; i < 3; i++) { rr(g, 10, 56 + i * 72, W0 - 20, 64, 18); g.fill(); }
      g.fillStyle = '#ff8fb1';
      g.beginPath(); g.arc(W0 / 2, H0 - 35, 29, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
