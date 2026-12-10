// The town camera: a calm, high three-quarter view from the south, always looking north (so "push
// up" always means "drive up the screen", like walking at home). It never swings: it only slides
// after the car, leading a little in the direction of travel so the road ahead stays in view, and
// pulls back a touch at speed. On foot (the park) it comes closer.
import * as THREE from 'three';
import { damp } from '../../core/tween';
import { params } from '../../core/params';

const PITCH = THREE.MathUtils.degToRad(Number(params.raw.get('townpitch')) || 52);
const FOV = 32;
const DIST_CAR = Number(params.raw.get('towndist')) || 22;   // m from the look-at point while driving
const DIST_FOOT = 13;
const LEAD = 0.75;          // s of velocity lead
const LEAD_MAX = 4.5;       // m
const FOLLOW = 2.4;         // 1/s: slow and calm

export class TownCamera {
  readonly camera = new THREE.PerspectiveCamera(FOV, 19.5 / 9, 0.5, 260);
  readonly target = new THREE.Vector3();
  private lead = new THREE.Vector3();
  private dist = DIST_CAR;
  private dir = new THREE.Vector3(0, Math.sin(PITCH), Math.cos(PITCH));
  /** 0 = driving distance, 1 = on foot */
  foot = 0;

  constructor(private bounds: [number, number, number, number]) {}

  private clamp(v: THREE.Vector3) {
    const [x0, z0, x1, z1] = this.bounds;
    v.x = THREE.MathUtils.clamp(v.x, x0 + 6, x1 - 6);
    v.z = THREE.MathUtils.clamp(v.z, z0 + 3, z1 - 1);
    return v;
  }

  snap(x: number, z: number) {
    this.lead.set(0, 0, 0);
    this.clamp(this.target.set(x, 0.4, z));
    this.dist = this.foot ? DIST_FOOT : DIST_CAR;
    this.place();
  }

  /** Follow a point moving with velocity (vx, vz) m/s. */
  update(dt: number, x: number, z: number, vx: number, vz: number) {
    const lx = THREE.MathUtils.clamp(vx * LEAD, -LEAD_MAX, LEAD_MAX), lz = THREE.MathUtils.clamp(vz * LEAD, -LEAD_MAX, LEAD_MAX);
    // the landscape screen shows little ground below the middle: lead less toward the camera
    this.lead.x += (lx - this.lead.x) * damp(1.5, dt);
    this.lead.z += ((lz > 0 ? lz * 0.55 : lz) - this.lead.z) * damp(1.5, dt);
    const want = this.clamp(new THREE.Vector3(x + this.lead.x, 0.4, z + this.lead.z));
    this.target.lerp(want, damp(FOLLOW, dt));
    const speed = Math.hypot(vx, vz);
    const wantDist = (DIST_CAR * (1 + Math.min(1, speed / 6) * 0.08)) * (1 - this.foot) + DIST_FOOT * this.foot;
    this.dist += (wantDist - this.dist) * damp(1.2, dt);
    this.place();
  }

  private place() {
    // wider screens see enough; narrower ones (iPad) back off so the width still shows the road
    const aspect = Math.max(1, this.camera.aspect);
    const d = this.dist * Math.max(1, Math.min(1.35, (19.5 / 9) / aspect));
    this.camera.position.copy(this.target).addScaledVector(this.dir, d);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }
}
