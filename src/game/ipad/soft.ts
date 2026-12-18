// The world behind the iPad, soft (docs/IPAD.md): drawn at half size into a picture, blurred there (two passes of a
// small Gaussian, wider as the iPad comes up), a little darker at the edges, then laid over the whole screen. While
// the iPad is up nothing in the world moves (game time stands still), so the picture is drawn once and only laid
// down again each frame: cheaper than the normal frame.
import * as THREE from 'three';

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const BLUR = /* glsl */ `
uniform sampler2D tex; uniform vec2 step; varying vec2 vUv;
void main() {
  vec4 c = texture2D(tex, vUv) * 0.2270270270;
  c += texture2D(tex, vUv + step * 1.3846153846) * 0.3162162162;
  c += texture2D(tex, vUv - step * 1.3846153846) * 0.3162162162;
  c += texture2D(tex, vUv + step * 3.2307692308) * 0.0702702703;
  c += texture2D(tex, vUv - step * 3.2307692308) * 0.0702702703;
  gl_FragColor = c;
}`;

const OUT = /* glsl */ `
uniform sampler2D tex; uniform float amt; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tex, vUv).rgb;
  float v = smoothstep(0.85, 0.3, length((vUv - 0.5) * vec2(1.0, 1.2)));
  c *= mix(1.0, 0.72 + 0.2 * v, amt);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class SoftWorld {
  private world: THREE.WebGLRenderTarget | null = null;
  private a: THREE.WebGLRenderTarget | null = null;
  private b: THREE.WebGLRenderTarget | null = null;
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private qScene = new THREE.Scene();
  private qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private blur = new THREE.ShaderMaterial({ uniforms: { tex: { value: null }, step: { value: new THREE.Vector2() } }, vertexShader: VERT, fragmentShader: BLUR, depthTest: false, depthWrite: false, toneMapped: false });
  private out = new THREE.ShaderMaterial({ uniforms: { tex: { value: null }, amt: { value: 1 } }, vertexShader: VERT, fragmentShader: OUT, depthTest: false, depthWrite: false });
  private size = new THREE.Vector2();
  /** The world picture is up to date (the camera has not moved, nothing in the world moved). */
  fresh = false;
  private lastK = -1;

  constructor() {
    this.quad.frustumCulled = false;
    this.qScene.add(this.quad);
  }

  private targets(r: THREE.WebGLRenderer) {
    r.getDrawingBufferSize(this.size);
    const w = Math.max(2, Math.round(this.size.x / 2)), h = Math.max(2, Math.round(this.size.y / 2));
    if (this.world && this.world.width === w && this.world.height === h) return;
    this.dispose();
    // half floats keep the bright parts bright until the tone mapping at the end (bytes where they are not offered)
    const caps = r.capabilities as unknown as { isWebGL2?: boolean };
    const type = caps.isWebGL2 === false ? THREE.UnsignedByteType : THREE.HalfFloatType;
    const make = (depth: boolean) => new THREE.WebGLRenderTarget(w, h, { type, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.world = make(true);
    this.a = make(false);
    this.b = make(false);
    this.fresh = false;
    this.lastK = -1;
  }

  /**
   * Draw the world soft onto the screen: `k` 0..1 how soft (and how dim at the edges). The world is drawn again only
   * when `moved` (or the size changed); the blur only when k changed too.
   */
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, k: number, moved: boolean) {
    this.targets(r);
    const world = this.world!, a = this.a!, b = this.b!;
    const prev = r.getRenderTarget();
    if (moved || !this.fresh) {
      r.setRenderTarget(world);
      r.clear();
      r.render(scene, cam);
      this.fresh = true;
      this.lastK = -1;
    }
    const kk = Math.round(k * 50) / 50;
    if (kk !== this.lastK) {
      this.lastK = kk;
      // two separable passes; the step grows with k (0: the sharp half-size picture)
      const rad = 1.6 * kk;
      this.quad.material = this.blur;
      let src: THREE.WebGLRenderTarget = world;
      for (let pass = 0; pass < 2; pass++) {
        const s = rad * (pass === 0 ? 1 : 1.8);
        this.blur.uniforms.tex.value = src.texture;
        this.blur.uniforms.step.value.set(s / world.width, 0);
        r.setRenderTarget(a);
        r.render(this.qScene, this.qCam);
        this.blur.uniforms.tex.value = a.texture;
        this.blur.uniforms.step.value.set(0, s / world.height);
        r.setRenderTarget(b);
        r.render(this.qScene, this.qCam);
        src = b;
      }
    }
    r.setRenderTarget(prev);
    this.quad.material = this.out;
    this.out.uniforms.tex.value = b.texture;
    this.out.uniforms.amt.value = k;
    r.render(this.qScene, this.qCam);
  }

  dispose() {
    for (const t of [this.world, this.a, this.b]) t?.dispose();
    this.world = this.a = this.b = null;
    this.fresh = false;
  }
}
