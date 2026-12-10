// A warm sky/ground hemisphere light plus one sun with a soft shadow map. The shadow box is small
// (sharper shadows) and follows whatever the camera follows.
import * as THREE from 'three';

export class Daylight {
  readonly hemi = new THREE.HemisphereLight(0xfff6ee, 0xb0968a, 1.6);
  readonly sun = new THREE.DirectionalLight(0xfff2e2, 2.2);
  private dir = new THREE.Vector3(-0.45, 1, 0.55).normalize();

  constructor(scene: THREE.Scene, reach = 8) {
    const s = this.sun;
    s.castShadow = true;
    const coarse = matchMedia('(pointer: coarse)').matches;
    s.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
    s.shadow.bias = -0.0005;
    s.shadow.normalBias = 0.03;
    s.shadow.radius = 3;
    const c = s.shadow.camera;
    c.left = -reach; c.right = reach; c.top = reach; c.bottom = -reach;
    c.near = 0.5; c.far = 40;
    c.updateProjectionMatrix();
    scene.add(this.hemi, s, s.target);
  }

  /** Late afternoon after an outing: a low warm sun and a golden sky. */
  evening(scene?: THREE.Scene) {
    this.hemi.color.setHex(0xffd6a8);
    this.hemi.groundColor.setHex(0x9a7a8a);
    this.hemi.intensity = 1.35;
    this.sun.color.setHex(0xffb070);
    this.sun.intensity = 2.0;
    this.dir.set(-0.85, 0.55, 0.45).normalize();
    if (scene) scene.background = new THREE.Color(0xf2c9a8);
  }

  /** Centre the sun (and its shadow box) on a point. */
  follow(p: THREE.Vector3) {
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).addScaledVector(this.dir, 16);
  }
}
