// Only the static paint lives here. The edge timer is drawn in world units.
import type Phaser from 'phaser';
import { ENEMY_ATTACK_CONFIG as attacks } from '../../Constants';

type Brush = CanvasRenderingContext2D;
const tau = Math.PI * 2;
const glyphs = {
  steel:
    'M0 -12 L3 -6 L2 3 L7 2 L6 5 L1.5 5 L1.5 8 L3 9 L0 12 L-3 9 L-1.5 8 L-1.5 5 L-6 5 L-7 2 L-2 3 L-3 -6 Z M0 -8 L-1 2 L.5 2 Z',
  thorn: 'M0 11 Q-2 2 -10 -4 L-5 -3 L-7 -9 L-2 -5 L0 3 L2 -5 L7 -9 L5 -3 L10 -4 Q2 2 0 11Z',
  moon: 'M4 -10 A10 10 0 1 0 9 4 A9 9 0 0 1 4 -10 Z M6 -6 L8 -2 L6 1 L4 -2 Z',
  fire: 'M-2 11 Q-12 7 -6 -5 Q-6 0 -3 0 Q2 -5 0 -12 Q6 -8 5 -2 L8 -5 Q11 7 2 11 Q5 5 0 1 Q-4 5 -2 11Z',
  frost: 'M0 -12 L4 -4 L10 -6 L4 2 L0 12 L-4 2 L-10 -6 L-4 -4Z M0 -7 L-2 0 L0 6 L2 0Z',
  eye: 'M-12 0 Q0 -13 12 0 Q0 13 -12 0Z M-8 0 Q0 9 8 0 Q0 -9 -8 0Z M0 -4 L2 0 L0 4 L-2 0Z',
  storm: 'M2 -11 L8 -11 L2 -2 L8 -2 L-5 12 L-2 2 L-8 2Z',
  dragon:
    'M0 11 L-5 2 L-12 -2 L-8 -2 L-12 -10 L-3 -5 L0 3 L3 -5 L12 -10 L8 -2 L12 -2 L5 2 Z M0 -9 L2 -5 L0 -1 L-2 -5 Z',
  venom: 'M0 -11 C-2 -6 -8 0 -7 4 A7 7 0 0 0 7 4 C8 0 2 -6 0 -11 Z M-4 0 Q-8 7 0 8 Q-4 6 -4 0Z',
  arrow: 'M0 -11 L6 -3 L1 -5 L1 3 L5 1 L5 6 L0 10 L-5 6 L-5 1 L-1 3 L-1 -5 L-6 -3 Z',
  stone: 'M0 -11 L9 -5 L8 2 L0 11 L-8 2 L-9 -5Z M0 -7 L-6 -4 L0 0 L6 -4 Z M-5 0 L0 7 L5 0 L0 3Z',
  shade: 'M-9 -7 Q4 -4 0 10 Q-2 0 -9 -7Z M-3 -9 Q9 -6 4 5 Q5 -2 -3 -9Z M3 -10 Q12 -9 8 -1Z',
};
export type Motif = keyof typeof glyphs;
// Base, lit metal, and inlay. Dark edges remain visible against snow and grass.
const inks: Record<Motif, [string, string, string]> = {
  steel: ['#ba3e35', '#ff9068', '#ffeaba'],
  thorn: ['#893c21', '#ffa457', '#ffedae'],
  moon: ['#ac184b', '#ff5884', '#ffe1d7'],
  fire: ['#cc300b', '#ff8b32', '#fff2ab'],
  frost: ['#245dac', '#69eaff', '#e9fcff'],
  eye: ['#6038a1', '#bd8dff', '#ffe6ff'],
  storm: ['#4331aa', '#8eafff', '#c8ffff'],
  dragon: ['#bc1714', '#ff5942', '#ffe190'],
  venom: ['#467328', '#bcf04f', '#f5ffb2'],
  arrow: ['#a12e21', '#ff9e55', '#fff0b5'],
  stone: ['#7f3e30', '#ff966c', '#fff0ca'],
  shade: ['#792179', '#ea7adc', '#ffdcf6'],
};

export type WarningShape = 'mark' | 'ring' | 'portal' | 'arc' | 'combo' | 'line' | 'rush' | 'ray';
type Paint = { base: string; edge: string; light: string; seal: Path2D };
const paintCache = new Map<Motif, Paint>();
function paintFor(motif: Motif) {
  let paint = paintCache.get(motif);
  if (!paint) {
    const [base, edge, light] = inks[motif];
    paint = { base, edge, light, seal: new Path2D(glyphs[motif]) };
    paintCache.set(motif, paint);
  }
  return paint;
}

function stroke(c: Brush, style: string | CanvasGradient, width: number) {
  c.strokeStyle = style;
  c.lineWidth = width;
  c.stroke();
}

function rim(c: Brush, p: Paint) {
  stroke(c, '#150e1da8', 3.7);
  stroke(c, p.edge, 1.9);
  stroke(c, p.light + 'a6', 0.7);
}
function stamp(c: Brush, p: Paint, x: number, y: number, size: number, rotation = 0) {
  c.save();
  c.translate(x, y);
  c.rotate(rotation);
  c.scale(size / 24, size / 24);
  c.lineWidth = 2.6;
  c.strokeStyle = '#190e1cb8';
  c.stroke(p.seal);
  c.fillStyle = p.light;
  c.fill(p.seal, 'evenodd');
  c.restore();
}
function diamond(c: Brush, x: number, y: number, r: number) {
  c.beginPath();
  c.moveTo(x, y - r);
  c.lineTo(x + r * 0.55, y);
  c.lineTo(x, y + r);
  c.lineTo(x - r * 0.55, y);
  c.closePath();
  c.fill();
}

// Edge lighting is clipped to the actual disk / annulus. No wash in the safe hole.
function seal(c: Brush, p: Paint, r: number, inner: number, portal: boolean) {
  const ring = inner > 0;
  const band = r - inner;
  const grad = c.createRadialGradient(0, 0, inner, 0, 0, r);
  grad.addColorStop(0, ring ? p.edge + '85' : p.base + '48');
  if (ring) grad.addColorStop(0.18, p.base + '53');
  grad.addColorStop(0.54, p.base + '36');
  grad.addColorStop(0.84, p.base + '61');
  grad.addColorStop(1, p.edge + '97');
  c.beginPath();
  c.arc(0, 0, r, 0, tau);
  if (ring) {
    c.moveTo(inner, 0);
    c.arc(0, 0, inner, 0, tau, true);
  }
  c.fillStyle = grad;
  c.fill('evenodd');
  rim(c, p);
  const pieces = ring ? 8 : r > 85 ? 6 : 3;
  const inset = Math.min(band * 0.18, r > 75 ? 8 : 5);
  c.fillStyle = p.light;
  for (let i = 0; i < pieces; i++) {
    c.save();
    c.rotate((i * tau) / pieces);
    const half = Math.PI / pieces;
    c.beginPath();
    c.arc(0, 0, r - inset, -half * 0.75, half * 0.75);
    stroke(c, p.light + 'a0', 1);
    c.rotate(half);
    if (ring && i % 2 === 0) stamp(c, p, r - band / 2, 0, Math.min(band * 0.56, 24), Math.PI / 2);
    c.rotate(Math.PI / 2);
    diamond(c, 0, -r + inset, inset * 0.75);
    c.restore();
  }
  if (!ring && !portal) stamp(c, p, 0, 0, Math.min(28, r * 0.57));
}
function crescent(c: Brush, p: Paint, r: number, double: boolean) {
  const a = attacks.slashArc;
  const grad = c.createRadialGradient(0, 0, 0, 0, 0, r);
  grad.addColorStop(0, p.base + '05');
  grad.addColorStop(0.62, p.base + '45');
  grad.addColorStop(0.9, p.base + '92');
  grad.addColorStop(1, p.edge + 'bb');
  c.beginPath();
  c.moveTo(0, 0);
  c.arc(0, 0, r, -a, a);
  c.closePath();
  c.fillStyle = grad;
  c.fill();
  stroke(c, p.edge + 'c4', 1.25);
  c.beginPath();
  c.arc(0, 0, r, -a, a);
  rim(c, p);
  // A swept blade with a tapered tip. A second, shorter edge denotes a combo.
  for (let i = 0; i < (double ? 2 : 1); i++) {
    const outer = r - 4 - 8 * i,
      start = -a + 0.08 + i * 0.2,
      end = a - 0.08 - i * 0.2;
    c.beginPath();
    c.arc(0, 0, outer, start, end);
    for (let j = 16; j >= 0; j--) {
      const t = j / 16,
        theta = start + t * (end - start);
      const rad = outer - (i ? 2.3 : 4.5) * Math.sin(t * Math.PI);
      c.lineTo(Math.cos(theta) * rad, Math.sin(theta) * rad);
    }
    c.closePath();
    c.fillStyle = p.light + (i ? '9c' : 'dd');
    c.fill();
  }
  stamp(c, p, r * 0.67, 0, 17, Math.PI / 2);
}

function lane(c: Brush, p: Paint, length: number, width: number, rush: boolean) {
  const l = length / 2,
    w = width / 2;
  const grad = c.createLinearGradient(0, -w, 0, w);
  grad.addColorStop(0, p.edge + 'a0');
  grad.addColorStop(0.25, p.base + '5b');
  grad.addColorStop(0.5, p.base + '35');
  grad.addColorStop(0.75, p.base + '5b');
  grad.addColorStop(1, p.edge + 'a0');
  c.beginPath();
  if (rush) {
    c.arc(l - w, 0, w, -Math.PI / 2, Math.PI / 2);
    c.arc(-l + w, 0, w, Math.PI / 2, Math.PI * 1.5);
    c.closePath();
  } else c.rect(-l, -w, length, width);
  c.fillStyle = grad;
  c.fill();
  rim(c, p);
  if (rush) {
    for (const x of [-0.22, 0, 0.22]) {
      c.beginPath();
      c.moveTo(length * x - 6, -w * 0.54);
      c.lineTo(length * x + 6, 0);
      c.lineTo(length * x - 6, w * 0.54);
      stroke(c, p.light + 'df', 2.3);
    }
  } else {
    for (const sign of [-1, 1]) {
      c.save();
      c.scale(sign, 1);
      const size = Math.min(width * 0.68, 22, length * 0.16);
      stamp(c, p, l - size * 0.8, 0, size, Math.PI / 2);
      c.beginPath();
      c.moveTo(l - size * 1.55, 0);
      c.lineTo(l * 0.28, 0);
      stroke(c, p.light + '82', 1);
      c.restore();
    }
  }
}

function ray(c: Brush, p: Paint, length: number, width: number) {
  const l = length / 2,
    w = width / 2;
  const f = c.createLinearGradient(-l, 0, l, 0);
  f.addColorStop(0, p.base + '00');
  f.addColorStop(0.18, p.base + '3b');
  f.addColorStop(0.77, p.edge + '4a');
  f.addColorStop(1, p.edge + '00');
  c.fillStyle = f;
  c.fillRect(-l, -w, length, width);
  c.beginPath();
  c.moveTo(-l + 8, 0);
  c.lineTo(l * 0.85, 0);
  stroke(c, '#210e24a8', 3);
  stroke(c, p.edge, 1.45);
  c.beginPath();
  c.moveTo(l - 24, -5);
  c.lineTo(l - 6, 0);
  c.lineTo(l - 24, 5);
  c.lineTo(l - 19, 0);
  c.closePath();
  stroke(c, '#2414269c', 2);
  c.fillStyle = p.light;
  c.fill();
}

export const FRAME_PAD = 3;
export function artworkWidth(shape: WarningShape, width: number) {
  // Bucket moving endpoints to keep texture uploads bounded.
  return shape === 'line' || shape === 'ray' || shape === 'rush'
    ? Math.max(64, Math.round(width / 32) * 32)
    : width;
}
export function warningTexture(
  scene: Phaser.Scene,
  shape: WarningShape,
  motif: Motif,
  width: number,
  height: number,
  inner = 0,
) {
  const w = artworkWidth(shape, width);
  const key = 'warn-' + shape + '-' + motif + '-' + w + '-' + height + '-' + inner;
  if (scene.textures.exists(key)) return key;
  const scale = Math.min(1.5, 440 / (Math.max(w, height) + FRAME_PAD * 2));
  const texture = scene.textures.createCanvas(
    key,
    Math.ceil((w + FRAME_PAD * 2) * scale),
    Math.ceil((height + FRAME_PAD * 2) * scale),
  );
  if (!texture) throw new Error('Missing warning texture');
  const c = texture.getContext();
  c.translate(c.canvas.width / 2, c.canvas.height / 2);
  c.scale(c.canvas.width / (w + FRAME_PAD * 2), c.canvas.height / (height + FRAME_PAD * 2));
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const p = paintFor(motif);
  switch (shape) {
    case 'line':
    case 'rush':
      lane(c, p, w, height, shape === 'rush');
      break;
    case 'ray':
      ray(c, p, w, height);
      break;
    case 'arc':
    case 'combo':
      crescent(c, p, w / 2, shape === 'combo');
      break;
    default:
      seal(c, p, w / 2, inner, shape === 'portal');
  }
  texture.refresh();
  return key;
}

// A hollow, illuminated ward. The guardian remains legible through its centre.
export function wardTexture(scene: Phaser.Scene, motif: Motif) {
  const key = 'ward-' + motif;
  if (scene.textures.exists(key)) return key;
  const size = 352,
    p = paintFor(motif);
  const texture = scene.textures.createCanvas(key, size, size)!;
  const c = texture.getContext();
  c.translate(size / 2, size / 2);
  const lens = c.createRadialGradient(0, 0, 30, 0, 0, 174);
  for (const [r, color] of [
    [0, p.edge + '04'],
    [0.56, p.edge + '15'],
    [0.72, p.edge + '43'],
    [0.8, p.light + '90'],
    [0.807, p.base + '71'],
    [1, p.base + '00'],
  ] as const)
    lens.addColorStop(r, color);
  c.fillStyle = lens;
  c.fillRect(-176, -176, 352, 352);
  c.lineJoin = 'round';
  for (const r of [130, 144, 148]) {
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    stroke(c, p.light + 'c6', r === 144 ? 2.4 : 1);
  }
  for (let i = 0; i < 12; i++) {
    c.save();
    c.rotate((i * tau) / 12);
    c.beginPath();
    c.moveTo(-19, -142);
    c.lineTo(0, -164);
    c.lineTo(19, -142);
    c.lineTo(0, -120);
    c.closePath();
    c.fillStyle = p.base + 'ed';
    c.fill();
    rim(c, p);
    stamp(c, p, 0, -142, 21);
    c.beginPath();
    c.moveTo(0, -115);
    c.quadraticCurveTo(33, -94, 57.5, -99.6);
    stroke(c, p.edge + 'b8', 1.5);
    c.rotate(tau / 24);
    c.fillStyle = p.light;
    diamond(c, 0, -139, 6);
    for (let n = -3; n <= 3; n++) {
      c.rotate(n * 0.035);
      c.fillRect(-0.8, -156, 1.6, 5 - Math.abs(n) * 0.8);
      c.rotate(-n * 0.035);
    }
    c.restore();
  }
  texture.refresh();
  return key;
}
