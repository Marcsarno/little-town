// The interior camera: from the south looking north, pitched down, following Arianna smoothly and
// kept inside the house. Framed for the portrait column (docs/PORTRAIT.md 3): she stands a little
// over half-way down the play rect and is about 110 px tall on a 390 x 844 phone, so the tall screen
// shows the room ahead (north) of her. The aspect follows the column (Stage.render sets it).
import * as THREE from 'three';
import { params } from '../core/params';
import { damp } from '../core/tween';

const PITCH = THREE.MathUtils.degToRad(52);
const FOV = params.fov ?? 30;   // vertical, degrees
/** Metres of picture height at her distance (her 1.2 m comes out about 110 px tall on 844 px). */
const VIEW_H = 5.6;
const LOOK_Y = 0.55;            // aim at her middle
const FOLLOW = 5;               // 1/s
const AHEAD = 0.35;             // s of velocity lead
/** Where her middle sits, as a share of the way down the play rect. */
const PLAY_SPOT = 0.6;

export class FollowCamera {
  readonly camera = new THREE.PerspectiveCamera(FOV, 390 / 844, 1, 120);
  readonly target = new THREE.Vector3();
  private dir = new THREE.Vector3(0, Math.sin(PITCH), Math.cos(PITCH));
  private last = new THREE.Vector3();
  /** Close-up shot (stations): where the camera sits and looks, blended in by `shotBlend` 0..1. */
  readonly shotPos = new THREE.Vector3();
  readonly shotLook = new THREE.Vector3();
  shotFov = 40;
  shotBlend = 0;
  private tmpPos = new THREE.Vector3();
  private tmpLook = new THREE.Vector3();
  /** Column size and where her middle should be on it (share of the column height from the top). */
  private screen = { w: 390, h: 844, spotY: 0.45 };
  private shift = 0;
  /** A quest camera move (src/game/quests/camkit.ts): while set, the camera is exactly this pose (lens shift included). */
  cine: { pos: THREE.Vector3; look: THREE.Vector3; fov: number; shift: number } | null = null;

  /** The title screen's own view, 1 on the title, eased to 0 after Play: close and low, she stands between her name and Play. */
  titleK = 0;

  /** bounds: [minX, minZ, maxX, maxZ] the look-at point may move in. */
  constructor(private bounds: [number, number, number, number]) {}

  /**
   * Tell the camera the column size and the play rect (column px), so she stands PLAY_SPOT of the
   * way down the play rect. Cheap; call every frame.
   */
  frame(w: number, h: number, play: { y: number; h: number }) {
    const spotY = (play.y + play.h * PLAY_SPOT) / h;
    const s = this.screen;
    if (s.w === w && s.h === h && Math.abs(s.spotY - spotY) < 1e-4) return;
    this.screen = { w, h, spotY };
    this.camera.aspect = w / h;
    this.place();
  }

  private get viewH() {
    return VIEW_H;
  }

  get distance() {
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    return this.viewH / 2 / half;
  }

  /** Half the floor width in view at her distance (m). */
  private get halfWidth() {
    return (this.viewH * this.camera.aspect) / 2;
  }

  private clampTarget(v: THREE.Vector3) {
    const [x0, z0, x1, z1] = this.bounds;
    // keep the view from drifting far past the outer walls, but never so far that she leaves the
    // narrow portrait picture
    const mx = Math.max(0, Math.min(2.5, this.halfWidth - 0.75, (x1 - x0) / 2));
    const mz = Math.min(1, (z1 - z0) / 2);
    v.x = THREE.MathUtils.clamp(v.x, x0 + mx, x1 - mx);
    v.z = THREE.MathUtils.clamp(v.z, z0 + mz, z1 - 0.3);
    return v;
  }

  /** Jump straight to a subject (no smoothing). */
  snap(p: THREE.Vector3) {
    this.clampTarget(this.target.set(p.x, LOOK_Y, p.z));
    this.last.copy(p);
    this.place();
  }

  update(dt: number, p: THREE.Vector3) {
    const lead = (d: number) => THREE.MathUtils.clamp(d / Math.max(dt, 1e-4), -4, 4);  // m/s, capped (teleports)
    const vx = lead(p.x - this.last.x), vz = lead(p.z - this.last.z);
    this.last.copy(p);
    // a narrow screen: little sideways lead, more lead to the north (the long way of the picture)
    const want = this.clampTarget(new THREE.Vector3(p.x + vx * AHEAD * 0.45, LOOK_Y, p.z + vz * AHEAD * (vz < 0 ? 0.8 : 0.4)));
    this.target.lerp(want, damp(FOLLOW, dt));
    this.place();
  }

  /** The view without a quest camera move (the kit eases from and back to it). */
  basePose() {
    const pos = new THREE.Vector3().copy(this.target).addScaledVector(this.dir, this.distance);
    const look = this.target.clone();
    const k = this.shotBlend;
    if (k > 0) { pos.lerp(this.shotPos, k); look.lerp(this.shotLook, k); }
    return { pos, look, fov: FOV + (this.shotFov - FOV) * k, shift: (this.screen.spotY - 0.5) * (1 - k) };
  }

  private place() {
    const pos = this.tmpPos.copy(this.target).addScaledVector(this.dir, this.distance);
    const look = this.tmpLook.copy(this.target);
    let fov = FOV;
    const k = this.shotBlend;
    if (k > 0) {
      pos.lerp(this.shotPos, k);
      look.lerp(this.shotLook, k);
      fov = FOV + (this.shotFov - FOV) * k;
    }
    // lens shift (not a tilt): her middle sits at spotY of the column instead of the centre;
    // close-ups centre their work again
    // (the view offset is given in column px, so the camera keeps the column's real aspect: three's
    // setViewOffset sets aspect = fullWidth / fullHeight)
    let shift = (this.screen.spotY - 0.5) * (1 - k);
    if (this.titleK > 0) {
      const t = this.titleK * this.titleK * (3 - 2 * this.titleK);
      const at = new THREE.Vector3(this.last.x, 0.62, this.last.z);
      pos.lerp(at.clone().add(new THREE.Vector3(0, Math.sin(0.42) * 4.75, Math.cos(0.42) * 4.75)), t);
      look.lerp(at, t);
      fov += (40 - fov) * t;
      shift += (0.1 - shift) * t;
    }
    if (this.cine) { pos.copy(this.cine.pos); look.copy(this.cine.look); fov = this.cine.fov; shift = this.cine.shift; }
    const cam = this.camera;
    const { w, h } = this.screen;
    if (cam.fov !== fov || this.shift !== shift || !cam.view || cam.view.fullWidth !== w || cam.view.fullHeight !== h) {
      cam.fov = fov;
      this.shift = shift;
      cam.setViewOffset(w, h, 0, -shift * h, w, h);   // also updates the projection
    }
    cam.position.copy(pos);
    cam.lookAt(look);
    cam.updateMatrixWorld();
  }

  /** Re-place the camera now (after the shot changed). */
  refresh() {
    this.place();
  }
}
