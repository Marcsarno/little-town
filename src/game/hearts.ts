// Little hearts that float up (petting Baxter, the park, the family): one texture, one behaviour.
import * as THREE from 'three';

/** The heart picture (made once, shared, never freed). */
let heartTex: THREE.CanvasTexture | null = null;
export function heartTexture() {
  if (heartTex) return heartTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ff5f8f';
  g.beginPath();
  g.moveTo(32, 56);
  g.bezierCurveTo(4, 36, 6, 8, 24, 10);
  g.bezierCurveTo(30, 11, 32, 16, 32, 18);
  g.bezierCurveTo(32, 16, 34, 11, 40, 10);
  g.bezierCurveTo(58, 8, 60, 36, 32, 56);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath();
  g.ellipse(21, 22, 6, 4, -0.6, 0, Math.PI * 2);
  g.fill();
  heartTex = new THREE.CanvasTexture(c);
  heartTex.colorSpace = THREE.SRGBColorSpace;
  return heartTex;
}
interface Heart { s: THREE.Sprite; v: THREE.Vector3; age: number; life: number }

export class Hearts {
  private list: Heart[] = [];
  constructor(private scene: THREE.Scene) {}

  /** A little burst of hearts rising from a point. */
  burst(at: THREE.Vector3, n = 8) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTexture(), transparent: true, depthWrite: false, toneMapped: false }));
      s.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.2, (Math.random() - 0.5) * 0.3));
      s.scale.setScalar(0.01);
      s.renderOrder = 10;
      this.scene.add(s);
      this.list.push({ s, v: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.7 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3), age: -i * 0.04, life: 1.2 + Math.random() * 0.4 });
    }
  }

  update(dt: number) {
    if (!this.list.length) return;
    for (const h of this.list) {
      h.age += dt;
      if (h.age < 0) continue;
      h.s.position.addScaledVector(h.v, dt);
      const k = h.age / h.life;
      h.s.scale.setScalar(0.2 * Math.min(1, h.age * 7) * (1 + 0.15 * Math.sin(h.age * 9)));
      (h.s.material as THREE.SpriteMaterial).opacity = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
    }
    for (const h of this.list) if (h.age >= h.life) this.drop(h);
    this.list = this.list.filter((h) => h.age < h.life);
  }

  private drop(h: Heart) {
    h.s.removeFromParent();
    (h.s.material as THREE.Material).dispose();
  }

  dispose() {
    for (const h of this.list) this.drop(h);
    this.list = [];
  }
}
