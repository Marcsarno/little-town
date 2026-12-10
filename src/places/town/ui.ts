// The town's own buttons, inside #game (turned with the game on an upright phone): the car picker
// (three big pictures), the "where to?" row of place pictures and the horn. Buttons act on
// pointerdown (fast for small hands) and never reach the joystick.
import './style.css';
import { CAR_IDS, CAR_NAMES, type CarId } from './cars';
import { lookOf } from './look';
import type { PlaceSpot } from './data';

const HORN = `<svg viewBox="0 0 48 48"><path d="M8 19h7l15-9v28l-15-9H8z" fill="#ffd34d" stroke="#d99a1e" stroke-width="2.4" stroke-linejoin="round"/><path d="M34 17c3 2 4 4.5 4 7s-1 5-4 7M38 12c5 3.4 7 7.6 7 12s-2 8.6-7 12" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>`;

export class TownUi {
  readonly root = document.createElement('div');
  private picker: HTMLDivElement;
  private where: HTMLDivElement;
  private horn: HTMLButtonElement;
  private handlers: { pick?: (id: CarId) => void; where?: (id: string | null) => void; horn?: () => void } = {};
  selected: string | null = null;

  constructor(container: HTMLElement, places: PlaceSpot[]) {
    const r = this.root;
    r.className = 'pl-town';
    r.innerHTML = `
      <div class="pl-town-where" hidden>${places.map((p) => {
        const l = lookOf(p.id, p.name);
        return `<button data-where="${p.id}" style="--c:${l.color}" aria-label="${p.name}"><i>${l.icon}</i></button>`;
      }).join('')}</div>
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
    this.horn = r.querySelector('.pl-town-horn')!;
    const tap = (el: Element, f: () => void) => el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      f();
    });
    for (const b of r.querySelectorAll<HTMLButtonElement>('[data-car]')) tap(b, () => this.handlers.pick?.(b.dataset.car as CarId));
    for (const b of r.querySelectorAll<HTMLButtonElement>('[data-where]')) tap(b, () => this.toggleWhere(b.dataset.where!));
    tap(this.horn, () => this.handlers.horn?.());
  }

  on<K extends keyof TownUi['handlers']>(k: K, f: NonNullable<TownUi['handlers'][K]>) {
    this.handlers[k] = f;
  }

  /** Same as tapping a place picture (null clears). */
  toggleWhere(id: string | null) {
    this.selected = id === null || this.selected === id ? null : id;
    for (const b of this.where.querySelectorAll<HTMLButtonElement>('[data-where]')) b.classList.toggle('on', b.dataset.where === this.selected);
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

  /** Driving controls on (horn, where-to row) or off (picker open, out of the car). */
  setDriving(on: boolean) {
    this.horn.hidden = !on;
    this.where.hidden = !on;
  }
  get driving() {
    return !this.horn.hidden;
  }

  honk() {
    this.horn.classList.remove('beep');
    void this.horn.offsetWidth;
    this.horn.classList.add('beep');
  }

  /** Centre of a picker card in game px (tests tap it with a real pointer). */
  cardAt(id: CarId) {
    const b = this.root.querySelector<HTMLButtonElement>(`[data-car="${id}"]`)!;
    let x = b.offsetWidth / 2, y = b.offsetHeight / 2;
    for (let el: HTMLElement | null = b; el && el !== this.root.parentElement; el = el.offsetParent as HTMLElement | null) {
      x += el.offsetLeft;
      y += el.offsetTop;
    }
    return { x, y };
  }

  dispose() {
    this.root.remove();
  }
}
