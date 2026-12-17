// The playground camera: from the south looking north and down (like the home's), but fitted: a shot
// names the world points that must be on screen (Arianna's head and feet, the equipment she is near,
// every hopscotch square...), and the camera picks the distance and the aim so they all fit the play
// rect with a margin, never so far that Arianna gets under `minGirl` px tall. Smoothed between shots.
import * as THREE from 'three';
import { damp } from '../../core/tween';

const FOV = 30;

export interface Shot {
  points: THREE.Vector3[];
  /** Degrees down from level. */
  pitch: number;
  /** The girl's feet (her height must stay >= minGirl px). */
  girl: THREE.Vector3;
  girlH: number;
  /** Shortest distance (m): keeps free play from zooming in too close. */
  minDist?: number;
  /** Where the middle of the points goes, as a share of the play rect from its top (0.5 = middle). */
  spotY?: number;
  /** An establishing shot: everything fits, she may be small (no minimum height, no keep-in). */
  wide?: boolean;
  /** Her shortest height in px for this shot (default the camera's `minGirl`). */
  minGirl?: number;
  /** Heads to keep below the play rect's top (friends near her) as long as she still fits. */
  keepTop?: THREE.Vector3[];
}

export interface Rect { x: number; y: number; w: number; h: number }

export class PlayCamera {
  readonly camera = new THREE.PerspectiveCamera(FOV, 390 / 844, 0.5, 120);
  private target = new THREE.Vector3(30, 0.6, 2);
  private dist = 16;
  private pitch = 52;
  private tmp = new THREE.Vector3();
  minGirl = 96;
  margin = 24;

  /** Place the camera for (target, dist, pitch) on a column of w x h with the aim at screen y `cy`. */
  private place(target: THREE.Vector3, dist: number, pitch: number, w: number, h: number, cy: number) {
    const p = THREE.MathUtils.degToRad(pitch);
    const cam = this.camera;
    cam.fov = FOV;
    // the depth range hugs what is in view: the lawn and the sand are only a millimetre apart in school.glb, and with
    // a near plane at half a metre a camera 40 m away cannot tell them apart (a striped, flickering ground)
    cam.near = Math.max(0.5, dist * 0.5);
    cam.far = dist * 3 + 40;
    cam.position.set(target.x, target.y + Math.sin(p) * dist, target.z + Math.cos(p) * dist);
    cam.lookAt(target);
    cam.setViewOffset(w, h, 0, h / 2 - cy, w, h);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
  }

  private bbox(points: THREE.Vector3[], w: number, h: number) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of points) {
      const v = this.tmp.copy(q).project(this.camera);
      const x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x0, x1, y0, y1 };
  }

  /** Distance at which `h` metres standing at `at` is `px` tall (pitch-free approximation). */
  private distFor(px: number, hM: number, H: number) {
    const f = H / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    return (hM * f) / px;
  }

  /** The (target, dist) that fits a shot into `rect` (column px). */
  solve(shot: Shot, w: number, h: number, rect: Rect) {
    const m = this.margin;
    const inner = { x: rect.x + m, y: rect.y + m, w: rect.w - 2 * m, h: rect.h - 2 * m };
    const cy = rect.y + rect.h * (shot.spotY ?? 0.5);
    const c = new THREE.Vector3();
    for (const q of shot.points) c.add(q);
    c.multiplyScalar(1 / Math.max(1, shot.points.length));
    const target = c.clone();
    // a standing person seen from `pitch` degrees down is about h x cos(pitch) tall on screen
    const maxD = shot.wide ? Infinity : this.distFor(shot.minGirl ?? this.minGirl, shot.girlH * Math.cos(THREE.MathUtils.degToRad(shot.pitch)), h);
    let dist = Math.max(shot.minDist ?? 4, 4);
    for (let iter = 0; iter < 3; iter++) {
      // the shortest distance at which everything fits (binary search)
      let lo = Math.max(shot.minDist ?? 3, 3), hi = 80;
      for (let k = 0; k < 22; k++) {
        const mid = (lo + hi) / 2;
        this.place(target, mid, shot.pitch, w, h, cy);
        const b = this.bbox(shot.points, w, h);
        const fits = b.x1 - b.x0 <= inner.w && b.y1 - b.y0 <= inner.h;
        if (fits) hi = mid; else lo = mid;
      }
      dist = Math.min(hi, maxD);
      // centre the points' box on the aim (shift the target along the camera's right and up)
      this.place(target, dist, shot.pitch, w, h, cy);
      const b = this.bbox(shot.points, w, h);
      const ppm = this.distFor(1, 1, h) / dist;   // px per metre at the target
      const dx = ((b.x0 + b.x1) / 2 - (inner.x + inner.w / 2)) / ppm;
      const wantY = shot.spotY === undefined ? inner.y + inner.h / 2 : cy;
      const dy = ((b.y0 + b.y1) / 2 - wantY) / ppm;
      const right = new THREE.Vector3(1, 0, 0);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
      target.addScaledVector(right, dx).addScaledVector(up, -dy);
    }
    return { target, dist, pitch: shot.pitch, cy };
  }

  /** Move toward a shot (snap: at once). */
  update(dt: number, shot: Shot, w: number, h: number, rect: Rect, snap = false, rate = 4) {
    const s = this.solve(shot, w, h, rect);
    const k = snap ? 1 : damp(rate, dt);
    this.target.lerp(s.target, k);
    this.dist += (s.dist - this.dist) * k;
    this.pitch += (s.pitch - this.pitch) * k;
    this.place(this.target, this.dist, this.pitch, w, h, s.cy);
    if (!snap && !shot.wide) this.keepIn(shot, w, h, rect, s.cy);
  }

  /** The smoothing lags a walking girl: never let her (with a small margin) leave the play rect. */
  private keepIn(shot: Shot, w: number, h: number, rect: Rect, cy: number) {
    const g = shot.girl;
    const b = this.bbox([g, new THREE.Vector3(g.x, g.y + shot.girlH, g.z)], w, h);
    const half = (b.y1 - b.y0) * 0.25, m = 10;
    let ox = 0, oy = 0;
    if (b.x0 - half < rect.x + m) ox = b.x0 - half - (rect.x + m);
    else if (b.x1 + half > rect.x + rect.w - m) ox = b.x1 + half - (rect.x + rect.w - m);
    if (b.y0 < rect.y + m) oy = b.y0 - (rect.y + m);
    else if (b.y1 > rect.y + rect.h - m) oy = b.y1 - (rect.y + rect.h - m);
    else if (shot.keepTop?.length) {
      // a friend's head over the top edge (the smoothing lags): look up a little, never losing her feet
      const t = this.bbox(shot.keepTop, w, h);
      const over = rect.y + m - t.y0;
      if (over > 0) oy = -Math.min(over, Math.max(0, rect.y + rect.h - m - b.y1));
    }
    if (!ox && !oy) return;
    const ppm = this.distFor(1, 1, h) / this.dist;
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.target.addScaledVector(new THREE.Vector3(1, 0, 0), ox / ppm).addScaledVector(up, -oy / ppm);
    this.place(this.target, this.dist, this.pitch, w, h, cy);
  }

  get look() {
    return this.target;
  }
}
