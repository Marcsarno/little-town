// The town camera (portrait): a calm, high three-quarter view from the south, always looking north (so "push
// up" always means "drive up the screen", like walking at home). It never swings: it only slides
// after the car, leading a little in the direction of travel so the road ahead stays in view, and
// pulls back a touch at speed. On foot (the park) it comes closer.
import * as THREE from 'three';
import { damp } from '../../core/tween';
import { params } from '../../core/params';

const PITCH = THREE.MathUtils.degToRad(Number(params.raw.get('townpitch')) || 52);
const FOV = 32;
// Portrait framing (docs/PORTRAIT.md 3): the shot is sized from the column, not from a fixed aspect.
// The picture shows at least VIEW_W metres across at the look-at point and at least VIEW_MIN_H
// metres from top to bottom; the look-at point (the car) is shifted down the screen to SPOT of the
// way down the play rect, so the road ahead takes most of the screen.
const VIEW_W = Number(params.raw.get('townw')) || 11;
const VIEW_MIN_H = Number(params.raw.get('townh')) || 20;
const FOOT_W = 6.5;
const FOOT_MIN_H = 11;
const SPOT = 0.74;          // share of the play rect (from its top) where the car stands
const SPOT_FOOT = 0.6;
const LEAD = 0.9;           // s of velocity lead
const LEAD_MAX = 6;         // m
const FOLLOW = 2.4;         // 1/s: slow and calm

export class TownCamera {
  readonly camera = new THREE.PerspectiveCamera(FOV, 390 / 844, 0.5, 260);
  readonly target = new THREE.Vector3();
  private lead = new THREE.Vector3();
  private dist = 40;
  private dir = new THREE.Vector3(0, Math.sin(PITCH), Math.cos(PITCH));
  private screen = { w: 390, h: 844, play: { y: 111, h: 472 } };
  /** Where the look-at point stands in the play rect (share from its top); the scene sets the wish, the camera eases to it. */
  /** Driving zoom wish (1 = the parked framing); the scene sets it, the distance eases to it. */
  zoomWish = 1;
  spotWish = SPOT;
  private spotNow = SPOT;
  /** 0 = driving distance, 1 = on foot */
  foot = 0;

  constructor(private bounds: [number, number, number, number]) {}

  /** Tell the camera the column size and the play rect (column px). Cheap; call every frame. */
  frame(w: number, h: number, play: { y: number; h: number }) {
    const s = this.screen;
    if (s.w === w && s.h === h && s.play.y === play.y && s.play.h === play.h) return;
    this.screen = { w, h, play: { y: play.y, h: play.h } };
    this.camera.aspect = w / h;
    this.place();
  }

  /** Metres from the look-at point to the camera for the current column and foot blend (k = 0 car, 1 foot). */
  private distFor(k: number) {
    const aspect = this.screen.w / this.screen.h;
    const viewH = (w: number, minH: number) => Math.max(w / aspect, minH);
    const h = viewH(VIEW_W, VIEW_MIN_H) * (1 - k) + viewH(FOOT_W, FOOT_MIN_H) * k;
    return h / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)) / this.zoomWish;
  }

  private clamp(v: THREE.Vector3) {
    const [x0, z0, x1, z1] = this.bounds;
    v.x = THREE.MathUtils.clamp(v.x, x0 + 3, x1 - 3);
    v.z = THREE.MathUtils.clamp(v.z, z0 + 3, z1 - 1);
    return v;
  }

  snap(x: number, z: number) {
    this.lead.set(0, 0, 0);
    this.clamp(this.target.set(x, 0.4, z));
    this.dist = this.distFor(this.foot);
    this.spotNow = this.spotWish;
    this.place();
  }

  /** Follow a point moving with velocity (vx, vz) m/s. */
  update(dt: number, x: number, z: number, vx: number, vz: number) {
    const lx = THREE.MathUtils.clamp(vx * LEAD, -LEAD_MAX, LEAD_MAX), lz = THREE.MathUtils.clamp(vz * LEAD, -LEAD_MAX, LEAD_MAX);
    // the car stands low on the screen: lead freely up the road, less toward the camera
    this.lead.x += (lx * 0.6 - this.lead.x) * damp(1.5, dt);
    this.lead.z += ((lz > 0 ? lz * 0.4 : lz) - this.lead.z) * damp(1.5, dt);
    const want = this.clamp(new THREE.Vector3(x + this.lead.x, 0.4, z + this.lead.z));
    this.target.lerp(want, damp(FOLLOW, dt));
    this.dist += (this.distFor(this.foot) - this.dist) * damp(1.2, dt);
    this.spotNow += (this.spotWish - this.spotNow) * damp(2, dt);
    this.place();
  }

  private place() {
    const { h, play } = this.screen;
    // the look-at point is the centre of the picture; the view offset moves the picture so that the
    // point lands SPOT of the way down the play rect
    const k = this.foot;
    const spotY = (play.y + play.h * (this.spotNow * (1 - k) + SPOT_FOOT * k)) / h;
    const dy = -(spotY - 0.5) * h;
    this.camera.setViewOffset(this.screen.w, h, 0, dy, this.screen.w, h);
    this.camera.position.copy(this.target).addScaledVector(this.dir, this.dist);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }
}
