// The decorate view (docs/WARDROBE.md): at the easel in her room the camera pulls back over the
// whole bedroom; five round slot buttons sit in the thumb zone, tapping one shows a row of its
// choices, and a tap on a choice changes the room at once with a pop and a sparkle. Choices open
// with her star total (never spent); a locked one wiggles and says how many stars are missing.
import * as THREE from 'three';
import { audio } from '../core/audio';
import { save, writeSave } from '../core/save';
import { totalStars } from './stars';
import { chosen, isOpen, type DecorChoice, type DecorSlot, type RoomDecor } from './decor';
import { fitShot, type Rect } from './stations/frame';
import { Panel, panelTop, restart, swatch, tapOn, type RoomView, type Spot, type ViewDeps } from './wardrobe-ui';

/** The bedroom's floor rect, from the house data (fallback: the decorations' own box). */
function roomRect(d: ViewDeps, at: { x: number; z: number }) {
  const r = d.data.rooms.find((q) => at.x >= q.rect[0] && at.x <= q.rect[2] && at.z >= q.rect[1] && at.z <= q.rect[3]);
  return r ? r.rect : ([at.x - 2.5, at.z - 3, at.x + 2.5, at.z + 3] as [number, number, number, number]);
}

/** Choices that opened since the decorate view was last open. */
export const newDecor = (slots: DecorSlot[], seen = save.decor.seen, stars = totalStars()) =>
  slots.flatMap((s) => s.choices.filter((c) => c.stars > seen && c.stars <= stars).map((c) => c.id + '@' + s.id));

export class DecorView implements RoomView {
  readonly id = 'decorate' as const;
  onBack: () => void = () => {};
  private panel: Panel | null = null;
  private slot: DecorSlot;
  private news: Set<string>;
  private standAt: THREE.Vector3;

  constructor(private d: ViewDeps, private spot: Spot, private decor: RoomDecor) {
    this.slot = decor.slots[0];
    this.news = new Set(newDecor(decor.slots));
    this.standAt = new THREE.Vector3(spot.pos[0], 0, spot.pos[1]);
  }

  stand() {
    return { x: this.standAt.x, z: this.standAt.z, yaw: this.spot.yaw };
  }

  /** From the door side, high up: the whole floor and the top of the far wall in the picture. */
  shot() {
    const s = this.d.stage;
    const [x0, z0, x1, z1] = roomRect(this.d, this.standAt);
    const fov = 42;
    const pitch = THREE.MathUtils.degToRad(56);
    const back = new THREE.Vector3(0.12, Math.sin(pitch), Math.cos(pitch)).normalize();
    const top = s.safe.top + 8 + 40, bottom = panelTop(s) - 8;
    const rect: Rect = { x: 6, y: top, w: s.width - 12, h: bottom - top };
    const pts = [
      new THREE.Vector3(x0 + 0.1, 0, z1 - 0.2), new THREE.Vector3(x1 - 0.1, 0, z1 - 0.2),
      new THREE.Vector3(x0 + 0.1, 2.2, z0 + 0.1), new THREE.Vector3(x1 - 0.1, 2.2, z0 + 0.1),
      new THREE.Vector3(x0 + 0.1, 0, z0 + 0.1), new THREE.Vector3(x1 - 0.1, 0, z0 + 0.1),
    ];
    const shot = fitShot(back, fov, s.width, s.height, pts.map((p) => ({ p, rect })), 0.5);
    return { pos: shot.pos, look: shot.look, fov };
  }

  enter() {
    const d = this.d;
    d.baxter.follow = false;
    d.baxter.actor.rest = 'sit';
    d.baxter.actor.stop();
    d.player.actor.yaw = this.spot.yaw;
    const panel = (this.panel = new Panel(d.stage, 'decorate', () => this.onBack()));
    const r2 = panel.row(2);
    for (const s of this.decor.slots) {
      const b = document.createElement('button');
      b.className = 'wr-btn wr-slot' + (s === this.slot ? ' on' : '');
      b.dataset.id = 'slot-' + s.id;
      b.dataset.tab = s.id;
      b.setAttribute('aria-label', s.label);
      const n = s.choices.filter((c) => this.news.has(c.id + '@' + s.id)).length;
      b.innerHTML = `<i class="emo">${s.icon}</i>${n ? '<span class="wr-dot"></span>' : ''}`;
      tapOn(b, () => this.setSlot(s));
      r2.appendChild(b);
    }
    const label = document.createElement('div');
    label.className = 'wr-label';
    panel.row(1).appendChild(label);
    this.fill();
    // what was new is seen now (the "New!" tags stay up until she leaves)
    save.decor.seen = Math.max(save.decor.seen, totalStars());
    writeSave();
    audio.sparkle(0.08);
  }

  private setSlot(s: DecorSlot) {
    if (!this.panel) return;
    this.slot = s;
    audio.pop(1.2);
    for (const b of this.panel.el.querySelectorAll<HTMLElement>('.wr-slot')) b.classList.toggle('on', b.dataset.tab === s.id);
    this.fill();
  }

  /** The open slot's choices in one row (the first, "plain", is the house as it was). */
  private fill() {
    const p = this.panel!;
    const row = p.row(3);
    row.innerHTML = '';
    (p.row(1).querySelector('.wr-label') as HTMLElement).textContent = this.slot.label;
    const now = chosen(this.slot);
    for (const c of [...this.slot.choices].sort((a, b) => a.stars - b.stars)) {
      const inner = c.colour ? `<span class="wr-chip" style="background:${c.colour}"></span><i class="emo wr-chip-emo">${c.icon}</i>` : `<i class="emo">${c.icon}</i>`;
      const b = swatch(inner, { id: c.id, tab: this.slot.id, locked: !isOpen(c), stars: c.stars, isNew: this.news.has(c.id + '@' + this.slot.id), on: c.id === now.id, label: c.label });
      tapOn(b, () => this.pick(c, b));
      row.appendChild(b);
    }
  }

  private pick(c: DecorChoice, b: HTMLElement) {
    const p = this.panel!;
    if (!isOpen(c)) {
      restart(b, 'wiggle');
      const n = c.stars - totalStars();
      p.say(n === 1 ? '1 more star!' : `${n} more stars!`);
      audio.pop(0.7);
      return;
    }
    if (chosen(this.slot).id === c.id) {
      restart(b, 'wiggle');
      return;
    }
    this.decor.choose(this.slot, c);
    for (const x of p.el.querySelectorAll<HTMLElement>('.wr-sw')) x.classList.toggle('on', x.dataset.id === c.id);
    restart(b, 'chosen');
    audio.pop(1.4);
    audio.sparkle(0.12);
    // a sparkle where the room changed
    for (const n of c.show.length ? c.show : (c.recolour?.nodes ?? c.hide)) {
      const o = this.decor.node(n) ?? this.d.house.getObjectByName(n);
      if (!o) continue;
      const box = new THREE.Box3().setFromObject(o);
      if (box.isEmpty()) continue;
      this.d.burst(box.getCenter(new THREE.Vector3()), 0xfff2a8, 16);
    }
    if (c.id !== this.slot.choices[0].id) void this.d.player.actor.playOnce('cheer');
  }

  capture = null;

  work() {
    const [x0, z0, x1, z1] = roomRect(this.d, this.standAt);
    return [new THREE.Vector3(x0 + 0.3, 0.1, z1 - 0.3), new THREE.Vector3(x1 - 0.3, 0.1, z1 - 0.3), new THREE.Vector3((x0 + x1) / 2, 0.1, (z0 + z1) / 2)];
  }

  update(dt: number) {
    this.panel?.update(dt);
    this.d.player.actor.yaw = this.spot.yaw;
  }

  leave() {
    this.panel?.remove();
    this.panel = null;
  }

  describe() {
    return {
      slot: this.slot.id,
      said: this.panel?.said ?? null,
      panelTop: panelTop(this.d.stage),
      buttons: this.panel?.boxes() ?? [],
      news: [...this.news],
      decor: this.decor.describe(),
    };
  }
}
