import type Phaser from 'phaser';
import { BODY_SIZE, BODY_SCALE, BODY_PIVOT, createPose } from './CharacterTextures';
import { spriteSheet } from './SpriteFrames';
import { SKINS, PLAYER_CONFIG } from '../../Constants';

export const STRIDE = PLAYER_CONFIG.stride;
const tau = 2 * Math.PI;
const pixel = 1 / BODY_SCALE;
export type View = 'front' | 'back' | 'side';
type Ctx = CanvasRenderingContext2D;

// Distances in world coordinates. Contact occupies 38% of one stride.
// During stance the boot travels backwards as fast as the character moves.
export function footAt(phase: number) {
  const u = phase - Math.floor(phase);
  const contact = 0.38;
  const reach = (STRIDE * contact) / 2;
  if (u < contact) return { x: reach - u * STRIDE, lift: 0, pitch: 0 };
  const t = (u - contact) / (1 - contact);
  const wave = Math.sin(Math.PI * t);
  // Match ground speed at lift-off and touchdown. Two short easing
  // intervals turn the ankle around without snapping the knee straight.
  const turn = Math.min(t, 1 - t);
  const carry = STRIDE * (1 - contact) * turn * (1 - 2 * turn) ** 6;
  return {
    x: -reach * Math.cos(Math.PI * t) + (t < 0.5 ? -carry : carry),
    lift: wave * wave * (10 + 3.6 * Math.cos(Math.PI * t)),
    pitch: wave * wave * (0.24 + 0.56 * Math.cos(Math.PI * t)),
  };
}

export const rise = (phase: number) => 0.93 * (1 - Math.cos((phase - 0.19) * tau * 2));

// Coordinates refer to the design resolution of the original painted atlas.
// Crop the coat along its actual hem, leaving the hip joints underneath.
export const views = {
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

// Each piece is isolated once. A single set of painted joints serves all
// speeds and refresh rates. Never upload a new canvas on a movement frame.
const JOINT_SIZE = 88;
export const JOINT_PIVOT = 0.25;
export const JOINT_SCALE = 0.5;
export const BONE_LENGTH = 13;
export function prepareRun(scene: Phaser.Scene, id: string) {
  const skin = SKINS.find((s) => s.id === id)!;
  if (scene.textures.exists(id + '-torso-side')) return;
  const sheet = spriteSheet(scene, 'armed-motion-atlas', true);
  const pivot = JOINT_SIZE / 2;
  const piece = (name: string, x: number, y: number, outline: string, angle = 0, length = 0) => {
    createPose(
      scene,
      id + '-' + name,
      skin,
      (c) => {
        c.translate(pivot, length ? JOINT_SIZE * JOINT_PIVOT : pivot);
        c.scale(0.3 / JOINT_SCALE, (length ? BONE_LENGTH / length : 0.3) / JOINT_SCALE);
        c.rotate(angle);
        c.translate(-x, -y);
        painting(c, sheet, outline);
      },
      JOINT_SIZE,
    );
  };
  piece('thigh', 132, 191, thigh, Math.atan2(-7, 22), Math.hypot(7, 22));
  piece('shin', 182, 1016, shin, Math.atan2(1, 44), Math.hypot(1, 44));
  piece('boot-side', 183, 1060, boot);
  piece(
    'boot-front',
    188,
    260,
    'M169 260 C169 241 195 240 201 254 Q207 261 222 260 L222 283 L166 283 Z',
  );
  piece('boot-back', 174, 534, 'M156 535 C157 515 187 514 191 533 L195 556 L154 556 Z');
  for (const view of ['front', 'back', 'side'] as const) {
    const v = views[view];
    for (const name of ['tail', 'torso']) {
      createPose(scene, id + '-' + name + '-' + view, skin, (c) => {
        c.translate(BODY_SIZE / 2, BODY_SIZE * BODY_PIVOT - 55 * pixel);
        c.scale(v.scale * pixel, v.scale * pixel);
        c.translate(-v.cx, -v.top);
        painting(c, sheet, name === 'tail' ? v.tail : v.body);
      });
    }
  }
}
