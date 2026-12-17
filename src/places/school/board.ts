// The whiteboard: a canvas texture on the board's face (`board_face` in school.glb, the plane of the
// grey-box), so the room and the question card agree: the sum or the word of the question is written
// on it, and on a right answer the "?" becomes the answer with a star.
import * as THREE from 'three';
import { subjectOf, type Question } from './types';

const W = 1024, H = 448;

export interface BoardText {
  /** The big line (the sum, the word, the sequence). */
  big: string;
  /** A small line above it ("Reading", "Math", "Story time"). */
  small: string;
  /** The answer, shown in green after a right tap. */
  answer?: string;
  done?: boolean;
}

/** What goes on the board for a question: the key bit of the prompt (cheap rules, never the whole card). */
export function boardFor(q: Question, answered = false): BoardText {
  const sub = subjectOf(q.skill);
  const small = q.skill === 'passage' ? 'Story time' : sub === 'math' ? 'Math' : 'Reading';
  const right = q.choices[q.answer]?.text ?? '';
  const p = q.prompt;
  let big = '';
  const expr = p.match(/^\s*([\d\s+−\-=?]+\?)\s*$/);
  const box = p.match(/(\d+\s*☐\s*\d+)/);
  const caps = p.match(/\b[A-Z][A-Z'’]+(?:\s[A-Z][A-Z'’]+)*\b/);
  const quoted = p.match(/"([^"]{1,18})"/);
  const seq = p.match(/:\s*([\d_ ,]+)$/);
  // a sentence with a blank: the word before it, the blank and the word after ("Arianna ___ rope")
  const blank = p.match(/([A-Za-z'’]+[ ,]+)?_{2,}([ ,]+[A-Za-z'’]+)?/);
  if (expr) big = expr[1].replace(/\s+/g, ' ').trim();
  else if (box) big = box[1];
  else if (seq) big = seq[1].trim();
  else if (blank) big = blank[0].replace(/,/g, '').replace(/_{2,}/, '___').replace(/\s+/g, ' ').trim();
  else if (caps && caps[0].length >= 2 && caps[0] !== 'I') big = caps[0];
  else if (quoted) big = `"${quoted[1]}"`;
  else if (p.length <= 22) big = p;
  else big = sub === 'math' ? '1 2 3' : 'A b c';
  if (answered && right) {
    // only a "?" that stands for the missing number or word ("3 - 2 = ?", "bed + time = ?") is filled in; a whole
    // question ("Is 41 even or odd?") stays as it is and the answer goes on a line of its own under it
    if (big.includes('?') && /(=\s*|^\s*)\?\s*$/.test(big)) return { big: big.replace('?', right), small, done: true };
    if (big.includes('☐')) return { big: big.replace('☐', right), small, done: true };
    if (big.includes('_')) return { big: big.replace(/_+/, right), small, done: true };
    return { big, small, answer: right, done: true };
  }
  return { big, small };
}

export class Board {
  readonly canvas = document.createElement('canvas');
  readonly texture: THREE.CanvasTexture;
  /** Last text drawn (for the test hooks). */
  text: BoardText = { big: '', small: '' };

  constructor(flipY = true) {
    this.canvas.width = W;
    this.canvas.height = H;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = flipY;
    this.texture.anisotropy = 4;
    this.greet();
  }

  /** The morning board (before a question, and after the lesson). */
  greet(line = 'Good morning!') {
    this.draw({ big: line, small: 'A B C   1 2 3' });
  }

  draw(t: BoardText) {
    this.text = t;
    const g = this.canvas.getContext('2d')!;
    g.fillStyle = '#fdfdf8';
    g.fillRect(0, 0, W, H);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#7aa7e0';
    g.font = 'bold 56px system-ui, sans-serif';
    g.fillText(t.small, W / 2, 62);
    // the big line, shrunk to fit
    const lines = t.answer ? [t.big, t.answer] : [t.big];
    const hBig = t.answer ? 120 : 170;
    lines.forEach((line, i) => {
      let size = hBig;
      g.font = `bold ${size}px system-ui, sans-serif`;
      while (g.measureText(line).width > W - 90 && size > 40) {
        size -= 6;
        g.font = `bold ${size}px system-ui, sans-serif`;
      }
      g.fillStyle = i === 1 || (t.done && !t.answer) ? '#2f9a52' : '#3b4a8c';
      const y = t.answer ? 190 + i * 140 : 250;
      g.fillText(line, W / 2, y);
    });
    if (t.done) this.star(g, W - 110, 110, 62);
    // a marker squiggle under it
    g.strokeStyle = '#f2c14e';
    g.lineWidth = 12;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(180, 400);
    g.bezierCurveTo(380, 370, 640, 430, 844, 392);
    g.stroke();
    this.texture.needsUpdate = true;
  }

  private star(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.45 : r;
      g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    g.closePath();
    g.fillStyle = '#ffd34d';
    g.fill();
    g.strokeStyle = '#d99a1e';
    g.lineWidth = 8;
    g.stroke();
  }

  dispose() {
    this.texture.dispose();
  }
}
