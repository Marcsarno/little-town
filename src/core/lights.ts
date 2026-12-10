// A warm sky/ground hemisphere light plus one sun with a soft shadow map. The shadow box is small
// (sharper shadows) and follows whatever the camera follows.
import * as THREE from 'three';

export class Daylight {
  readonly hemi = new THREE.HemisphereLight(0xfff4e6, 0xb89a8a, 1.6);
  readonly sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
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

  /** Centre the sun (and its shadow box) on a point. */
  follow(p: THREE.Vector3) {
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).addScaledVector(this.dir, 16);
  }
}
