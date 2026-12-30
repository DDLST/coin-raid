import type Phaser from 'phaser';
import type { GameScene } from '../GameScene';
import type { Point } from '../world/Navigation';
import type { View } from './textures/RunCycle';
import { armorLayers, armatureScale, collarY, width, height } from './textures/ArmorLayers';

type Sprite = Phaser.GameObjects.Image;
type Place = (x: number, y: number) => Point;
interface Fit {
  view: View;
  mirror: number;
  point: Place;
  angle?: number;
  hipPoint?: Place;
  hipAngle?: number;
  phase?: number;
  stride?: number;
  jump?: number;
  drive?: number;
  turn?: number;
  compression?: number;
  tuck?: number;
}

type Bearing = { angle: number; speed: number };
const attachments = new WeakMap<
  Sprite,
  {
    belt: Sprite;
    skirts: Sprite[];
    clock: number;
    springs: Bearing[];
    kit: string;
  }
>();

// Closed-form damped response. Use elapsed animation time, so a paused
// character cannot accumulate a swing and a slow frame cannot blow up.
function swing(s: Bearing, target: number, rate: number, dt: number, reset: boolean) {
  if (reset) {
    s.angle = target;
    s.speed = 0;
    return target;
  }
  const x = s.angle - target;
  const y = x + s.speed / rate;
  const t = rate * dt;
  const fade = Math.exp(-t);
  const a = Math.cos(t) * fade,
    b = Math.sin(t) * fade;
  s.angle = target + x * a + y * b;
  s.speed = (a - b) * s.speed - 2 * b * rate * x;
  return s.angle;
}

export function hideArmor(scene: GameScene) {
  const sprite = scene.visuals.armorSprite;
  sprite.setVisible(false);
  const extra = attachments.get(sprite);
  if (!extra) return;
  extra.belt.setVisible(false);
  for (const skirt of extra.skirts) skirt.setVisible(false);
  extra.clock = -1;
}

export function drawArmor(scene: GameScene, fit: Fit) {
  const { player, armorSprite: chest, animationTime: t } = scene.visuals;
  const armor = scene.journey.profile.armor;
  if (scene.flow.state === 'dying') {
    hideArmor(scene);
    return;
  }
  const {
    view,
    mirror,
    point,
    angle = player.rotation,
    hipPoint = point,
    hipAngle = angle,
    phase = 0,
    stride = 0,
    jump = 0,
    drive = 0,
    turn = 0,
    compression = 1,
    tuck = 0,
  } = fit;
  const key = armorLayers(scene, armor, view);
  let rig = attachments.get(chest);
  if (!rig) {
    const add = (name: string) => scene.add.image(0, 0, key + name);
    rig = {
      clock: -1,
      kit: '',
      belt: add('-belt'),
      skirts: [add('-left'), add(armor === 'travel' ? '-left' : '-right')],
      springs: Array.from({ length: 4 }, () => ({ angle: 0, speed: 0 })),
    };
    attachments.set(chest, rig);
  }
  const dt = t - rig.clock;
  const reset = rig.clock < 0 || dt < 0 || dt > 0.2 || rig.kit !== armor;
  rig.clock = t;
  rig.kit = armor;
  const side = view === 'side';
  const rear = view === 'back';
  const cycle = 2 * Math.PI * phase;
  const weight = armor === 'iron' ? 0.56 : armor === 'robe' ? 1.22 : 0.95;
  const roll = fit.tuck !== undefined;
  const rise = jump / 12;
  const bob = stride * Math.sin(2 * cycle - 1.32);
  const step = stride * Math.sin(cycle - 0.75);
  const sway = roll ? Math.sin(2 * cycle) * tuck : step;
  const reach = drive * (side ? 1 : rear ? -0.72 : 0.72);
  const rock = swing(
    rig.springs[0],
    weight * (sway * 0.038 + reach * 0.031 + turn * 0.029 + rise * 0.034),
    27,
    dt,
    reset,
  );
  const settle = swing(
    rig.springs[1],
    weight * (bob * 0.49 + 0.59 * rise - 0.42 * drive + 0.27 * turn),
    18,
    dt,
    reset,
  );
  const surface = (
    image: Sprite,
    suffix: string,
    place: Place,
    x: number,
    y: number,
    z: number,
    rotation: number,
    sx: number,
    sy: number,
    offset = 0,
  ) => {
    const p = place(x, y + offset);
    if (image.texture.key !== key + suffix) image.setTexture(key + suffix);
    image
      .setVisible(true)
      .setPosition(p.x, p.y)
      .setFlipX(mirror < 0)
      .setOrigin(0.5 + (mirror * x) / width, (y + collarY) / height)
      .setRotation(rotation)
      .setScale(sx / armatureScale, sy / armatureScale)
      .setAlpha(player.alpha)
      .setDepth(player.depth + z);
    if (scene.hero.hurtFlash > 0) image.setTint(0xa4eaff);
    else image.clearTint();
  };
  if (armor === 'travel') {
    chest.setVisible(false);
    rig.skirts[1].setVisible(false);
    const shift = swing(
      rig.springs[2],
      0.24 * sway + 0.16 * drive + 0.19 * rise + 0.21 * tuck,
      15,
      dt,
      reset,
    );
    surface(
      rig.belt,
      '-belt',
      hipPoint,
      0,
      rear ? -13 : -11,
      0.085,
      hipAngle - mirror * rock * 0.45,
      1,
      compression,
      0.16 * settle,
    );
    surface(
      rig.skirts[0],
      '-left',
      hipPoint,
      -8,
      -11,
      0.096,
      hipAngle + mirror * shift,
      1,
      compression,
      0.25 * settle - (rear ? 2 : 0),
    );
    return;
  }
  // The gorget follows the collar. Keep its lower edge buried under the
  // independent girdle when the chest leans forward over a planted foot.
  const air = (1 - stride) * (1 - drive) * (1 - tuck) * Math.sin(2.5 * t);
  const pitch = angle + mirror * rock;
  const chestHeight = point(0, -25);
  const waist = hipPoint(0, -11);
  const stretch = Math.max(
    0.88 * compression,
    Math.min(compression * 1.13, Math.hypot(waist.x - chestHeight.x, waist.y - chestHeight.y) / 14),
  );
  surface(
    chest,
    '-chest',
    point,
    0,
    -25,
    0.078,
    pitch,
    1 + 0.012 * air - 0.02 * turn,
    stretch,
    0.46 * settle - 0.13 * air,
  );
  surface(
    rig.belt,
    '-belt',
    hipPoint,
    0,
    -11,
    0.097,
    hipAngle - mirror * rock * 0.46,
    1,
    compression,
    0.14 * settle,
  );
  for (const i of [0, 1]) {
    const sign = i ? 1 : -1;
    const hem = side
      ? 0.18 * (stride + 0.35 * rise) + sign * 0.18 * sway
      : 0.095 * sway - sign * 0.081 * stride;
    const lift = sign * (0.093 * rise + 0.054 * tuck + turn * 0.045);
    const target = weight * (hem - lift + 0.088 * reach + 0.12 * tuck * Math.sin(2 * cycle));
    const swingAngle = swing(
      rig.springs[2 + i],
      target,
      armor === 'iron' ? 21 : 13 + i * 2,
      dt,
      reset,
    );
    surface(
      rig.skirts[i],
      i ? '-right' : '-left',
      hipPoint,
      sign * (side ? 4.8 : 6.3),
      -11,
      0.054 + i * 0.002,
      hipAngle + mirror * swingAngle,
      1,
      compression * (1 - 0.17 * tuck - 0.04 * rise),
      0.18 * settle,
    );
  }
}
