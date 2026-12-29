import type Phaser from 'phaser';
import { BODY_SIZE, BODY_SCALE, BODY_PIVOT } from './CharacterTextures';
import { spriteSheet } from './SpriteFrames';
import { SKINS } from '../../Constants';

export const RUN_FRAMES = 20;
export const STRIDE = 80;
const tau = 2 * Math.PI;
const pixel = 1 / BODY_SCALE;
type View = 'front' | 'back' | 'side';
type Ctx = CanvasRenderingContext2D;
type XY = [number, number];

// Distances in world coordinates. Contact occupies 38% of one stride.
// During stance the boot travels backwards as fast as the character moves.
export function footAt(phase: number) {
  const u = phase - Math.floor(phase);
  const contact = 0.38;
  const reach = (STRIDE * contact) / 2;
  if (u < contact) return { x: reach - u * STRIDE, lift: 0, pitch: 0 };
  const t = (u - contact) / (1 - contact);
  const wave = Math.sin(Math.PI * t);
  return {
    x: -reach * Math.cos(Math.PI * t) - 3.2 * Math.sin(t * tau),
    lift: wave * (12 + 4 * Math.cos(Math.PI * t)),
    pitch: wave * (0.35 + 0.61 * Math.cos(Math.PI * t)),
  };
}

export const rise = (phase: number) => 1.65 * (1 - Math.cos((phase - 0.18) * tau * 2));

// Coordinates refer to the design resolution of the original painted atlas.
// Crop the coat along its actual hem, leaving the hip joints underneath.
const views = {
  front: {
    cx: 151,
    top: 9,
    scale: 0.306,
    body: [
      30, 8, 221, 8, 221, 196, 196, 187, 181, 177, 167, 188, 152, 165, 132, 192, 121, 182, 103, 191,
      109, 144, 30, 138,
    ],
    tail: [112, 145, 105, 211, 88, 239, 97, 264, 30, 262, 31, 152],
    root: [111, 155],
  },
  back: {
    cx: 140,
    top: 288,
    scale: 0.31,
    body: [72, 288, 264, 288, 264, 440, 191, 431, 165, 444, 131, 456, 91, 473, 100, 425, 72, 411],
    tail: [
      149, 425, 179, 431, 208, 448, 269, 453, 267, 549, 201, 550, 205, 520, 182, 502, 154, 479, 143,
      456,
    ],
    root: [161, 438],
  },
  side: {
    cx: 162,
    top: 826,
    scale: 0.32,
    body: [
      28, 826, 245, 826, 243, 1004, 210, 999, 188, 977, 164, 1004, 133, 999, 118, 1005, 128, 945,
      30, 945,
    ],
    tail: [139, 944, 118, 1003, 84, 1032, 89, 1065, 26, 1065, 28, 960],
    root: [134, 958],
  },
};

function painting(c: Ctx, sheet: HTMLCanvasElement, poly: number[] | string) {
  c.save();
  if (typeof poly === 'string') c.clip(new Path2D(poly));
  else {
    c.beginPath();
    for (let i = 0; i < poly.length; i += 2) c.lineTo(poly[i], poly[i + 1]);
    c.closePath();
    c.clip();
  }
  c.drawImage(sheet, 0, 0, 1402, 1122);
  c.restore();
}

// Round the ends around each pivot so the ankle stays inside the boot
// even when the shin is nearly horizontal during the swing.
const thigh =
  'M114 190 C118 178 145 173 149 185 Q153 192 147 201 L141 215 Q136 222 122 220 Q108 218 109 208 Z';
const shin =
  'M164 1018 C166 1003 195 1002 200 1018 L202 1036 L198 1038 Q196 1049 198 1059 C198 1075 168 1075 168 1060 L164 1038 L161 1036 Z';
const boot =
  'M167 1062 C167 1045 192 1043 198 1057 Q205 1061 215 1061 L234 1060 L234 1090 L164 1090 Z';

// Map the painted axis of each piece to the joint line. Overlap cuffs at the knee.
function bone(
  c: Ctx,
  sheet: HTMLCanvasElement,
  a: XY,
  b: XY,
  source: XY,
  end: XY,
  outline: string,
  width: number,
) {
  c.save();
  c.translate(...a);
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const sx = end[0] - source[0],
    sy = end[1] - source[1];
  c.rotate(Math.atan2(dy, dx) - Math.PI / 2);
  c.scale(width, Math.hypot(dx, dy) / Math.hypot(sx, sy));
  c.rotate(Math.PI / 2 - Math.atan2(sy, sx));
  c.translate(-source[0], -source[1]);
  painting(c, sheet, outline);
  c.restore();
}

function leg(
  c: Ctx,
  sheet: HTMLCanvasElement,
  view: View,
  phase: number,
  sign: number,
  bob: number,
) {
  const f = footAt(phase);
  const side = view === 'side';
  const depth = view === 'back' ? -1 : 1;
  const hip: XY = [sign * (side ? 2 : 6.7), -5 - bob];
  const ankle: XY = side
    ? [f.x + sign * 1.8, 19 - f.lift]
    : [sign * (9.8 - 0.13 * f.lift), 17.6 + depth * f.x * 0.23 - f.lift * 0.67];
  const dx = ankle[0] - hip[0],
    dy = ankle[1] - hip[1];
  const d = Math.max(1, Math.hypot(dx, dy));
  const bend = Math.sqrt(Math.max(0, 15.6 ** 2 - (d * d) / 4));
  const knee: XY = side
    ? [hip[0] + dx / 2 + (dy / d) * bend, hip[1] + dy / 2 - (dx / d) * bend]
    : [sign * (8 + 0.13 * f.lift), hip[1] + dy * 0.5 - f.lift * 0.12 * depth];
  const width = side ? 0.282 : 0.296 + 0.001 * depth * f.x;
  c.save();
  if (side ? sign < 0 : depth * f.x < 0) c.filter = 'brightness(0.72)';
  bone(c, sheet, hip, knee, [132, 191], [125, 213], thigh, width * 1.08);
  bone(c, sheet, knee, ankle, [182, 1016], [183, 1060], shin, width);
  c.translate(...ankle);
  const shinAngle = Math.atan2(knee[0] - ankle[0], ankle[1] - knee[1]);
  const pitch = f.pitch + 0.34 * Math.max(0, shinAngle) * Math.min(1, f.lift / 12);
  c.rotate(side ? pitch : sign * (0.04 + f.pitch * 0.16));
  c.scale(side ? 0.29 : sign * width, 0.31);
  if (side) {
    c.translate(-183, -1060);
    painting(c, sheet, boot);
  } else if (view === 'front') {
    c.translate(-188, -260);
    painting(c, sheet, 'M169 260 C169 241 195 240 201 254 Q207 261 222 260 L222 283 L166 283 Z');
  } else {
    c.translate(-174, -534);
    painting(c, sheet, 'M156 535 C157 515 187 514 191 533 L195 556 L154 556 Z');
  }
  c.restore();
}

function paint(c: Ctx, sheet: HTMLCanvasElement, view: View, frame: number) {
  const v = views[view];
  const phase = frame / RUN_FRAMES;
  const bob = rise(phase);
  const tail = () => {
    c.save();
    c.translate(0, -55 - bob);
    c.scale(v.scale, v.scale);
    c.translate(-v.cx, -v.top);
    const [x, y] = v.root;
    c.translate(x, y);
    c.rotate((view === 'back' ? -1 : 1) * (0.18 + 0.12 * Math.sin(phase * tau - 0.6)));
    c.translate(-x, -y);
    painting(c, sheet, v.tail);
    c.restore();
  };
  if (view !== 'back') tail();
  leg(c, sheet, view, phase + 0.5, -1, bob);
  leg(c, sheet, view, phase, 1, bob);
  c.save();
  c.translate(0, -55 - bob);
  c.scale(v.scale, v.scale);
  c.translate(-v.cx, -v.top);
  painting(c, sheet, v.body);
  c.restore();
  if (view === 'back') tail();
}

// A single cached sheet per selected skin. The game loop only switches frames.
export function prepareRun(scene: Phaser.Scene, id: string) {
  const key = id + '-gait';
  if (scene.textures.exists(key)) return;
  // The tail swings beyond the old left edge. Keep a transparent gap
  // between frames as well as the padding inside each visible frame.
  const gap = 3;
  const pitch = BODY_SIZE + 2 * gap;
  const texture = scene.textures.createCanvas(key, 10 * pitch, 6 * pitch);
  if (!texture) throw Error('Run sheet unavailable');
  const c = texture.getContext();
  const sheet = spriteSheet(scene, 'armed-motion-atlas', true);
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  for (const [row, view] of (['front', 'back', 'side'] as const).entries()) {
    for (let i = 0; i < RUN_FRAMES; i++) {
      const x = (i % 10) * pitch + gap,
        y = (row * 2 + Math.floor(i / 10)) * pitch + gap;
      c.save();
      c.beginPath();
      c.rect(x, y, BODY_SIZE, BODY_SIZE);
      c.clip();
      c.translate(x + BODY_SIZE / 2, y + BODY_SIZE * BODY_PIVOT);
      c.scale(pixel, pixel);
      paint(c, sheet, view, i);
      c.restore();
      texture.add(view + i, 0, x, y, BODY_SIZE, BODY_SIZE);
    }
  }
  if (id !== 'fox') {
    const filter = (
      {
        'fox-moon': 'grayscale(1) brightness(1.4)',
        'fox-ash': 'grayscale(.85) brightness(.75)',
        'fox-ember': 'saturate(1.5)',
      } as Record<string, string>
    )[id];
    c.save();
    if (filter) {
      c.globalCompositeOperation = 'copy';
      c.filter = filter;
      c.drawImage(c.canvas, 0, 0);
    } else {
      c.globalCompositeOperation = 'source-atop';
      c.globalAlpha = 0.27;
      c.fillStyle = SKINS.find((s) => s.id === id)!.scarf;
      c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    }
    c.restore();
  }
  texture.refresh();
}
