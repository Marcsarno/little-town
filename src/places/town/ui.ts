// The town's own buttons, inside #game (the portrait column, docs/PORTRAIT.md): the car picker (a
// stack of three wide cards in the play rect), the "where to?" button in the thumb zone (bottom-left)
// that opens a sheet of place buttons in the play rect, the horn and the big context button
// (bottom-right, thumb zone). Buttons act on pointerdown (fast for small hands) and never reach the
// joystick.
import './style.css';
import { CAR_IDS, CAR_NAMES, type CarId } from './cars';
import { lookOf } from './look';
import type { PlaceSpot } from './data';

const HORN = `<svg viewBox="0 0 48 48"><path d="M8 19h7l15-9v28l-15-9H8z" fill="#ffd34d" stroke="#d99a1e" stroke-width="2.4" stroke-linejoin="round"/><path d="M34 17c3 2 4 4.5 4 7s-1 5-4 7M38 12c5 3.4 7 7.6 7 12s-2 8.6-7 12" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>`;

export class TownUi {
  readonly root = document.createElement('div');
  private picker: HTMLDivElement;
  private where: HTMLDivElement;
  private whereBtn: HTMLButtonElement;
  private horn: HTMLButtonElement;
  private action: HTMLButtonElement;
  private driveOn = false;
  private hornOff = false;
  /** id of the big action button ('goin', 'backcar') or null when hidden */
  actionId: string | null = null;
  private handlers: { pick?: (id: CarId) => void; where?: (id: string | null) => void; horn?: () => void; action?: (id: string) => void } = {};
  selected: string | null = null;

  constructor(private container: HTMLElement, places: PlaceSpot[]) {
    const r = this.root;
    r.className = 'pl-town';
    r.innerHTML = `
      <div class="pl-town-where" hidden>
        <h3>Where to?</h3>
        <div class="pl-town-places">${places.map((p) => {
          const l = lookOf(p.id, p.name);
          return `<button data-where="${p.id}" style="--c:${l.color}"><i>${l.icon}</i><span>${p.name}</span></button>`;
        }).join('')}</div>
      </div>
      <button class="pl-town-wherebtn" hidden aria-label="Where to?"><i>📍</i></button>
      <button class="pl-town-action" hidden></button>
      <button class="pl-town-horn" hidden aria-label="Horn">${HORN}</button>
      <div class="pl-town-picker" hidden>
        <h2>Pick your car!</h2>
        <div class="pl-town-cars">${CAR_IDS.map((id) => `<button data-car="${id}"><img alt=""><span>${CAR_NAMES[id]}</span></button>`).join('')}</div>
      </div>`;
    // under the HUD (its fade curtain and title cover us), above the 3D view
    const hud = container.querySelector('.hud');
    container.insertBefore(r, hud);
    this.picker = r.querySelector('.pl-town-picker')!;
    this.where = r.querySelector('.pl-town-where')!;
    this.whereBtn = r.querySelector('.pl-town-wherebtn')!;
    this.horn = r.querySelector('.pl-town-horn')!;
    this.action = r.querySelector('.pl-town-action')!;
    const tap = (el: Element, f: () => void) => el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      f();
    });
    for (const b of r.querySelectorAll<HTMLButtonElement>('[data-car]')) tap(b, () => this.handlers.pick?.(b.dataset.car as CarId));
    for (const b of r.querySelectorAll<HTMLButtonElement>('[data-where]')) tap(b, () => { this.toggleWhere(b.dataset.where!); this.openWhere(false); });
    tap(this.whereBtn, () => this.openWhere(this.where.hidden));
    tap(this.horn, () => this.handlers.horn?.());
    tap(this.action, () => this.press(this.actionId ?? ''));
  }

  on<K extends keyof TownUi['handlers']>(k: K, f: NonNullable<TownUi['handlers'][K]>) {
    this.handlers[k] = f;
  }

  /** Same as tapping a place picture (null clears). */
  toggleWhere(id: string | null) {
    this.selected = id === null || this.selected === id ? null : id;
    for (const b of this.where.querySelectorAll<HTMLButtonElement>('[data-where]')) b.classList.toggle('on', b.dataset.where === this.selected);
    const look = this.selected ? lookOf(this.selected) : null;
    this.whereBtn.querySelector('i')!.textContent = look?.icon ?? '📍';
    this.whereBtn.classList.toggle('on', !!look);
    if (look) this.whereBtn.style.setProperty('--c', look.color);
    this.handlers.where?.(this.selected);
  }

  setPictures(pics: Partial<Record<CarId, string>>) {
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-car]')) {
      const src = pics[b.dataset.car as CarId];
      if (src) b.querySelector('img')!.src = src;
    }
  }

  showPicker(on: boolean, current: CarId | null = null) {
    this.picker.hidden = !on;
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-car]')) b.classList.toggle('on', b.dataset.car === current);
  }
  get pickerOpen() {
    return !this.picker.hidden;
  }

  /** The sheet of places (in the play rect). */
  openWhere(on: boolean) {
    this.where.hidden = !on || this.whereBtn.hidden;
    this.whereBtn.classList.toggle('open', !this.where.hidden);
  }
  get whereOpen() {
    return !this.where.hidden;
  }

  /** Driving controls on (horn, where-to button) or off (picker open, out of the car). */
  setDriving(on: boolean) {
    this.driveOn = on;
    this.horn.hidden = !on || this.hornOff;
    this.whereBtn.hidden = !on;
    if (!on) this.openWhere(false);
  }
  get driving() {
    return this.driveOn;
  }

  /** The horn gives way while the big button is up in its place (two buttons at most in the thumb zone). */
  hideHorn(off: boolean) {
    this.hornOff = off;
    this.horn.hidden = !this.driveOn || off;
  }

  /** The big button (the HUD's own one is hidden while a place is open). */
  setAction(id: string | null, icon = '', label = '') {
    this.actionId = id;
    this.action.hidden = id === null;
    if (id) {
      this.action.dataset.id = id;
      this.action.innerHTML = `<i>${icon}</i><span>${label}</span>`;
    }
  }

  /** Press the big button if it shows this id (also the test hook). */
  press(id: string) {
    if (!id || id !== this.actionId) return false;
    this.handlers.action?.(id);
    return true;
  }

  /** A button's box in column px (what the layout checks need). */
  boxOf(el: Element | null) {
    if (!el) return null;
    const b = el.getBoundingClientRect(), c = this.container.getBoundingClientRect();
    return { x: b.left - c.left, y: b.top - c.top, w: b.width, h: b.height };
  }
  private centre(el: Element | null) {
    const b = this.boxOf(el);
    return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null;
  }

  /** The big button's box / centre in column px. */
  actionBox() {
    return this.boxOf(this.action);
  }
  actionAt() {
    return this.centre(this.action)!;
  }
  hornBox() {
    return this.boxOf(this.horn);
  }
  whereBox() {
    return this.boxOf(this.whereBtn);
  }
  /** The place buttons of the open sheet (box per id), column px. */
  placeBoxes() {
    return [...this.root.querySelectorAll<HTMLElement>('[data-where]')].map((b) => ({ id: b.dataset.where!, ...this.boxOf(b)! }));
  }
  /** Every visible button, for the layout tests: name + box in column px. */
  visibleButtons() {
    const out: { name: string; play: boolean; x: number; y: number; w: number; h: number }[] = [];
    for (const b of this.root.querySelectorAll<HTMLElement>('button')) {
      if (b.offsetParent === null) continue;
      out.push({ name: b.dataset.car || b.dataset.where || b.className.replace('pl-town-', '') || 'button', play: !!b.closest('.pl-town-where, .pl-town-picker'), ...this.boxOf(b)! });
    }
    return out;
  }

  honk() {
    this.horn.classList.remove('beep');
    void this.horn.offsetWidth;
    this.horn.classList.add('beep');
  }

  /** A picker card's box / centre in column px (tests tap it with a real pointer). */
  cardBox(id: CarId) {
    return this.boxOf(this.root.querySelector(`[data-car="${id}"]`));
  }
  cardAt(id: CarId) {
    return this.centre(this.root.querySelector(`[data-car="${id}"]`))!;
  }

  dispose() {
    this.root.remove();
  }
}
