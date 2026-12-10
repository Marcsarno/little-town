// Placeholder squishies: cute squashed balls with dot eyes in pastel colours. They breathe a little
// while waiting, and squash-and-pop away when Arianna walks into one.
import * as THREE from 'three';
import { Spring } from '../core/tween';
import type { Rng } from '../core/rng';

const R = 0.12;
const body = new THREE.SphereGeometry(R, 28, 18);
const dot = new THREE.SphereGeometry(R * 0.11, 10, 8);
const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1d1620, roughness: 0.3 });
const cheekMat = new THREE.MeshStandardMaterial({ color: 0xff9aa8, roughness: 0.8 });

export class Squishy {
  readonly object = new THREE.Group();
  private squash = new Spring(1, 3.2, 0.25);
  private shrink = new Spring(1, 5, 0.5);
  private t = Math.random() * 6;
  collected = false;
  readonly color: THREE.Color;

  constructor(readonly id: string, pos: [number, number, number], rng: Rng) {
    // pastel: any hue, soft saturation, high lightness
    this.color = new THREE.Color().setHSL(rng(), 0.55 + rng() * 0.25, 0.74 + rng() * 0.08);
    const ball = new THREE.Mesh(body, new THREE.MeshStandardMaterial({ color: this.color, roughness: 0.55 }));
    ball.scale.set(1.15, 0.78, 1.1);
    ball.position.y = R * 0.78;
    ball.castShadow = true;
    const face = new THREE.Group();
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(dot, eyeMat);
      eye.position.set(side * R * 0.32, R * 0.9, R * 1.02);
      const cheek = new THREE.Mesh(dot, cheekMat);
      cheek.scale.set(1.6, 0.9, 0.6);
      cheek.position.set(side * R * 0.6, R * 0.72, R * 0.94);
      face.add(eye, cheek);
    }
    this.object.add(ball, face);
    this.object.position.set(pos[0], pos[1], pos[2]);
    this.object.rotation.y = (rng() - 0.5) * 1.2;
    this.object.userData.squishy = id;
  }

  /** Start the squash-and-pop; it is gone a moment later. */
  collect() {
    this.collected = true;
    this.squash.kick(-9);
    this.shrink.target = 0;
  }

  wobble() {
    this.squash.kick(-6);
  }

  update(dt: number) {
    this.t += dt;
    if (this.collected) this.object.position.y += dt * 0.6;
    const y = Math.max(0.3, this.squash.step(dt)) + Math.sin(this.t * 2.4) * 0.03;
    const u = Math.max(0, this.shrink.step(dt));
    const xz = 1 / Math.sqrt(y);
    this.object.scale.set(u * xz, u * y, u * xz);
    this.object.visible = u > 0.02;
  }

  /** Fully gone (finished popping). */
  get gone() {
    return this.collected && !this.object.visible;
  }

  dispose() {
    this.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material !== eyeMat && m.material !== cheekMat) (m.material as THREE.Material).dispose();
    });
  }
}
