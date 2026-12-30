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
    body: 'M30 8 H221 V198 L203 194 L180 178 L168 189 L154 164 Q144 186 132 192 L122 183 L103 192 L108 174 Q100 168 111 143 L30 136 Z',
    tail: 'M114 144 L119 184 Q98 214 88 239 L99 264 L30 262 V152 Z',
    root: [111, 155],
  },
  back: {
    cx: 140,
    top: 288,
    scale: 0.31,
    body: 'M72 288 H267 V441 L206 448 Q182 454 153 426 Q144 445 122 464 L118 459 L90 475 L101 447 L72 423 Z',
    tail: 'M154 426 Q168 428 184 444 L268 449 V550 H200 L201 512 Q192 506 177 499 C148 486 130 452 154 426 Z',
    root: [156, 437],
  },
  side: {
    cx: 162,
    top: 826,
    scale: 0.32,
    body: 'M28 826 H245 V1005 L214 1001 L196 986 L188 974 Q183 991 167 1004 L156 997 L143 1001 L137 998 L121 1004 L129 979 L134 956 L137 945 H28 Z',
    tail: 'M140 943 L139 980 Q67 1030 93 1066 L25 1066 L27 958 Z',
    root: [134, 958],
  },
};

// Use a single painted tail around the whole turn. The root stays under
// the belt while foreshortening keeps the downward sweep off the floor.
export function tailPose(direction: View | 'left' | 'right' | number) {
  const swing =
    typeof direction === 'number'
      ? direction
      : direction === 'left'
        ? 1
        : direction === 'front'
          ? -0.68
          : direction === 'back'
            ? 0.68
            : -1;
  const v = views.back;
  const extent = BODY_SIZE * BODY_SCALE;
  return {
    x: 9 * swing,
    y: -10.3 - 2.6 * Math.abs(swing),
    pivotX: 0.5 + ((v.root[0] - v.cx) * v.scale) / extent,
    pivotY: BODY_PIVOT + (-55 + (v.root[1] - v.top) * v.scale) / extent,
    rotation: 0.74 - 0.82 * swing,
    scale: BODY_SCALE * (0.76 + 0.24 * swing * swing),
  };
}

function painting(c: Ctx, sheet: HTMLCanvasElement, outline: string) {
  c.save();
  c.clip(new Path2D(outline));
  c.drawImage(sheet, 0, 0, 1402, 1122);
  c.restore();
}

// The split coat reveals the trousers between the hips. Paint the seat
// behind the hem so the moving legs do not leave a hole up to the belt.
function underHem(c: Ctx, view: View) {
  const waist = view === 'front' ? 153 : view === 'back' ? 141 : 165;
  const y = view === 'front' ? 166 : view === 'back' ? 438 : 976;
  c.save();
  c.translate(waist, y);
  const fabric = c.createLinearGradient(0, 0, 0, 29);
  fabric.addColorStop(0, '#1a100f');
  fabric.addColorStop(0.64, '#38231d');
  fabric.addColorStop(1, '#24151200');
  c.fillStyle = fabric;
  c.fill(new Path2D('M-25 -11 Q0 -26 25 -11 Q27 14 15 30 Q0 22 -15 30 Q-27 14 -25 -11 Z'));
  c.restore();
}

// Round the ends around each pivot so the ankle stays inside the boot
// even when the shin is nearly horizontal during the swing.
const thigh =
  'M112 192 C115 180 148 178 150 190 Q151 197 141 215 Q136 221 117 217 Q108 214 108 206 Z';
const shin =
  'M164 1018 C166 1004 196 1004 200 1018 L202 1036 L198 1038 Q196 1049 198 1058 C198 1073 168 1073 168 1058 L165 1038 L161 1036 Z';
const boot =
  'M167 1063 C167 1043 193 1044 198 1057 Q205 1061 215 1061 L234 1060 L234 1090 H178 Q164 1086 167 1063 Z';

// Each piece is isolated once. A single set of painted joints serves all
// speeds and refresh rates. Never upload a new canvas on a movement frame.
const JOINT_SIZE = 88;
export const JOINT_PIVOT = 0.25;
export const JOINT_SCALE = 0.5;
export const BONE_LENGTH = 13;
export function prepareRun(scene: Phaser.Scene, id: string) {
  const skin = SKINS.find((s) => s.id === id)!;
  if (scene.textures.exists(id + '-streamer')) return;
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
        if (name === 'thigh') {
          // Extend the painted trouser folds over the hip. A direct cut
          // here would also copy a point of the coat onto the moving leg.
          const sx = sheet.width / 1402,
            sy = sheet.height / 1122;
          c.clip(new Path2D(outline));
          c.drawImage(sheet, 115 * sx, 195 * sy, 26 * sx, 19 * sy, 107, 179, 46, 42);
          const shadow = c.createLinearGradient(132, 191, 125, 213);
          shadow.addColorStop(0, '#160a07c0');
          shadow.addColorStop(0.82, '#1c100b00');
          c.fillStyle = shadow;
          c.fillRect(100, 167, 54, 56);
        } else painting(c, sheet, outline);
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
    // Leave several pixels of belt under the ribcage. Both ends of
    // the spine can rotate about the waist without exposing a cut line.
    for (const fitted of [true, false])
      createPose(scene, id + (fitted ? '-fitted-' : '-hips-') + view, skin, (c) => {
        c.translate(BODY_SIZE / 2, BODY_SIZE * BODY_PIVOT);
        c.beginPath();
        if (fitted) {
          const w = view === 'side' ? 11.6 : 13;
          c.rect(-w * pixel, -16 * pixel, 2 * w * pixel, 13.2 * pixel);
        } else c.rect(-BODY_SIZE / 2, -16 * pixel, BODY_SIZE, 31 * pixel);
        c.clip();
        c.translate(0, -55 * pixel);
        c.scale(v.scale * pixel, v.scale * pixel);
        c.translate(-v.cx, -v.top);
        underHem(c, view);
        painting(c, sheet, v.body);
      });
  }
  const v = views.back;
  for (const tip of [false, true])
    createPose(scene, id + (tip ? '-tail-tip' : '-tail-back'), skin, (c) => {
      c.translate(BODY_SIZE / 2, BODY_SIZE * BODY_PIVOT - 55 * pixel);
      c.scale(v.scale * pixel, v.scale * pixel);
      c.translate(-v.cx, -v.top);
      // Overlap on a curved seam along the fur transition.
      c.clip(
        new Path2D(
          tip
            ? 'M166 516Q181 464 250 449L287 447V551H162Z'
            : 'M110 407H262V476Q208 476 183 533H118Z',
        ),
      );
      painting(c, sheet, v.tail);
    });
  createPose(scene, id + '-streamer', skin, (c) => {
    const v = views.side;
    c.translate(BODY_SIZE / 2, BODY_SIZE * BODY_PIVOT - 55 * pixel);
    c.scale(v.scale * pixel, v.scale * pixel);
    c.translate(-v.cx, -v.top);
    painting(c, sheet, 'M28 865L108 864L144 876Q146 905 119 921L78 943H28Z');
  });
}
