// The interior camera: from the south looking north, pitched about 50 degrees down, following
// Arianna smoothly and kept inside the house. Sized for a 19.5:9 landscape phone so she is about
// a fifth of the screen tall with the room around her in view.
import * as THREE from 'three';
import { params } from '../core/params';
import { damp } from '../core/tween';

const PITCH = THREE.MathUtils.degToRad(50);
const FOV = params.fov ?? 24;   // vertical, degrees (a long lens: tall walls lean out less)
const VIEW_H = 3.9;             // metres of floor-ish height in view at her distance (1.2 m girl ≈ 1/5 screen)
const LOOK_Y = 0.55;            // aim at her middle
const FOLLOW = 5;               // 1/s
const AHEAD = 0.35;             // s of velocity lead

export class FollowCamera {
  readonly camera = new THREE.PerspectiveCamera(FOV, 19.5 / 9, 1, 120);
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

  /** bounds: [minX, minZ, maxX, maxZ] the look-at point may move in. */
  constructor(private bounds: [number, number, number, number]) {}

  get distance() {
    // narrower screens (iPad, older phones) back off so the width still shows the room
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const aspect = Math.max(1, this.camera.aspect);
    const byHeight = VIEW_H / 2 / half;
    const byWidth = (VIEW_H * (19.5 / 9)) / 2 / (half * aspect);
    return Math.max(byHeight, Math.min(byWidth, byHeight * 1.35));
  }

  private clampTarget(v: THREE.Vector3) {
    const [x0, z0, x1, z1] = this.bounds;
    // keep a margin so the view does not drift far past the outer walls
    const mx = Math.min(2.5, (x1 - x0) / 2), mz = Math.min(1, (z1 - z0) / 2);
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
    const want = this.clampTarget(new THREE.Vector3(p.x + vx * AHEAD, LOOK_Y, p.z + vz * AHEAD * 0.5));
    this.target.lerp(want, damp(FOLLOW, dt));
    this.place();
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
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
    this.camera.updateMatrixWorld();
  }

  /** Re-place the camera now (after the shot changed). */
  refresh() {
    this.place();
  }
}
