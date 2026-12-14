// The scoreboard behind the far fence: its face (`scoreboard_face`, 3.0 x 1.4 m, UVs 0..1, u right and v up as seen
// from the court) is painted on a canvas texture: the step name and ball count during the lesson, the score in the
// game to 5, "Great lesson!" at the end. The canvas is redrawn only when the text changes.
import * as THREE from 'three';

const W = 640, H = 300;   // 3.0 x 1.4 m
const FONT = "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', 'Nunito', system-ui, -apple-system, sans-serif";

export class Scoreboard {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx2d: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private key = '';
  /** How many times the canvas was painted (the tests check it stays put while the text does). */
  paints = 0;
  /** The words on the board now (for the tests). */
  lines: string[] = [];

  constructor(private readonly face: THREE.Mesh) {
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx2d = this.canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    face.material = new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false });
    this.set(['Tennis!']);
  }

  /** One to three lines, big and friendly; nothing is drawn when they are the same as before. */
  set(lines: string[]) {
    const key = lines.join('\n');
    if (key === this.key) return;
    this.key = key;
    this.lines = lines;
    this.paint(lines);
    this.tex.needsUpdate = true;
  }

  private paint(lines: string[]) {
    const g = this.ctx2d;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#fff7d6');
    grad.addColorStop(1, '#ffe9a8');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    g.lineWidth = 14;
    g.strokeStyle = '#ff6f91';
    g.strokeRect(7, 7, W - 14, H - 14);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#3b3f63';
    const n = lines.length;
    // a score line ("Arianna 3 - 2 Coach Theo"): the two names small on top, the numbers big between them
    const m = n === 1 ? /^(.+?) (\d+) - (\d+) (.+)$/.exec(lines[0]) : null;
    if (m) {
      g.font = `900 52px ${FONT}`;
      g.fillStyle = '#ff6f91';
      g.fillText(m[1], W * 0.27, H * 0.24);
      g.fillStyle = '#3f86d6';
      g.fillText(m[4], W * 0.73, H * 0.24);
      g.fillStyle = '#3b3f63';
      g.font = `900 170px ${FONT}`;
      g.fillText(`${m[2]} - ${m[3]}`, W / 2, H * 0.66);
      this.paints++;
      return;
    }
    lines.forEach((text, i) => {
      // the first line is the big one; a second line (a count) is a little smaller
      let size = n === 1 ? 104 : i === 0 ? 84 : 108;
      const y = n === 1 ? H / 2 : H * (0.3 + i * 0.42);
      g.font = `900 ${size}px ${FONT}`;
      while (g.measureText(text).width > W - 70 && size > 28) {
        size -= 4;
        g.font = `900 ${size}px ${FONT}`;
      }
      g.fillText(text, W / 2, y);
    });
    this.paints++;
  }

  dispose() {
    this.tex.dispose();
    (this.face.material as THREE.Material).dispose();
  }
}
