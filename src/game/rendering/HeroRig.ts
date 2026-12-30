import type Phaser from 'phaser';
import type { GameScene } from '../GameScene';
import type { Point } from '../world/Navigation';
import { BODY_PIVOT, BODY_SCALE, BODY_SIZE } from './textures/CharacterTextures';
import { type View, views } from './textures/RunCycle';
import { earRoot, necks, prepareLayers, RIG_EXTENT, RIG_SCALE } from './textures/TurnFrames';

type Image = Phaser.GameObjects.Image;
type Facing = 'left' | 'right' | 'front' | 'back';
const waist = -13.4;
const tau = 2 * Math.PI;

/** Local coordinates in the painted bind pose. A child inherits its
 * parent's origin, orientation and handedness at a named attachment. */
class Bone {
  private x = 0;
  private y = 0;
  private u = 0;
  private v = 0;
  private c = 1;
  private s = 0;
  angle = 0;
  mirror = 1;
  stretch = 1;
  bind(anchor: Point, u: number, v: number, angle: number, mirror: number, stretch = 1) {
    this.x = anchor.x;
    this.y = anchor.y;
    this.u = u;
    this.v = v;
    this.angle = angle;
    this.mirror = mirror;
    this.stretch = stretch;
    this.c = Math.cos(angle);
    this.s = Math.sin(angle);
  }
  point = (x: number, y: number): Point => {
    const dx = (x - this.u) * this.mirror,
      dy = (y - this.v) * this.stretch;
    return { x: this.x + this.c * dx - this.s * dy, y: this.y + this.s * dx + this.c * dy };
  };
  mount(sprite: Image) {
    return sprite
      .setPosition(this.x, this.y)
      .setRotation(this.angle)
      .setFlipX(this.mirror < 0)
      .setOrigin(0.5 + (this.mirror * this.u) / RIG_EXTENT, BODY_PIVOT + this.v / RIG_EXTENT)
      .setScale(RIG_SCALE, RIG_SCALE * this.stretch);
  }
}

export interface Gesture {
  phase: number;
  stride: number;
  turn: number;
  drive: number;
  guard: number;
  jump: number;
  descent: number;
  /** Signed load transfer, from anticipation through impact and release. */
  weight: number;
}

export class HeroRig {
  private owner?: Image;
  private images: Image[] = [];
  readonly hips = new Bone();
  readonly torso = new Bone();
  readonly head = new Bone();
  private readonly ears = [new Bone(), new Bone()];
  private swing = 0;
  private raise = 0;
  private thrust = 0;
  private breath = 0;
  private profile = false;
  private rear = false;
  private gait = 0;
  private readonly plates: number[] = [];
  private readonly wrist: number[] = [];
  private last = -1;
  private delta = 0;
  private roll = false;
  get rolling() {
    return this.roll;
  }

  hide() {
    for (const part of this.images) part.setVisible(false);
    this.last = -1;
    this.roll = false;
  }

  private start(scene: GameScene, view: View, rolling: boolean) {
    const { player, animationTime: t } = scene.visuals;
    if (this.owner !== player) {
      this.owner = player;
      this.images = [];
      this.last = -1;
    }
    const elapsed = t - this.last;
    const reset = this.last < 0 || elapsed < 0 || elapsed > 0.2 || this.roll !== rolling;
    this.delta = reset ? 1 : elapsed;
    if (reset) {
      this.plates.length = 0;
      this.wrist.length = 0;
    }
    this.last = t;
    this.roll = rolling;
    this.rear = view === 'back';
    this.profile = view === 'side';
  }

  private draw(scene: GameScene, view: View, face: View, twitch: number) {
    const { hero, visuals, journey } = scene;
    const { skin, armor } = journey.profile;
    const root = visuals.player;
    prepareLayers(scene, skin, view);
    if (face !== view) prepareLayers(scene, skin, face);
    const layer = (slot: number, key: string, depth: number) => {
      const image = (this.images[slot] ??= scene.add.image(0, 0, key));
      if (image.texture.key !== key) image.setTexture(key);
      image
        .setDepth(root.depth + depth)
        .setVisible(true)
        .setAlpha(root.alpha);
      if (hero.hurtFlash > 0) image.setTint(0xa4eaff);
      else image.clearTint();
      return image;
    };
    this.torso.mount(
      layer(0, skin + '-rig-' + view + (armor === 'travel' ? '-coat' : '-lining'), 0.028),
    );
    const faceKey = skin + '-rig-' + face;
    this.head.mount(layer(1, faceKey + '-head', 0.16));
    for (const [i, ear] of this.ears.entries()) {
      const pivot = earRoot(face, i);
      ear.bind(
        this.head.point(pivot.x, pivot.y),
        pivot.x,
        pivot.y,
        this.head.angle + this.head.mirror * (i ? -0.56 : 1) * twitch,
        this.head.mirror,
      );
      ear.mount(layer(2 + i, faceKey + '-ear' + i, 0.161));
    }
  }

  pose(scene: GameScene, view: View, look: Facing, lift: number, g: Gesture) {
    this.start(scene, view, false);
    const { player, animationTime: t } = scene.visuals;
    const { stride, phase, turn, guard, drive, weight } = g;
    const mirror = player.flipX ? -1 : 1;
    const headMirror = look === 'left' ? -1 : 1;
    const face = look === 'left' || look === 'right' ? 'side' : look;
    const rest = (1 - stride) * (1 - drive) * (1 - guard);
    const strideAngle = tau * phase;
    const swing = Math.sin(strideAngle - 0.5) * stride;
    const inhale = rest * (Math.sin(t * 2.5 - 0.38) + 0.17 * Math.sin(t * 5 - 0.15));
    const air = g.jump / 12;
    this.swing = swing;
    this.gait = stride;
    this.breath = inhale;
    this.thrust = weight;
    this.raise = guard + drive * 0.6 + air * 0.35;
    this.hips.bind(player, 0, lift, player.rotation, mirror);
    const bend = this.profile
      ? mirror * (0.038 * swing + 0.101 * weight + 0.042 * guard - 0.052 * air + 0.044 * turn)
      : (0.058 * swing + 0.071 * weight) * (this.rear ? -1 : 1);
    const ribs = player.rotation + bend + mirror * (0.022 * inhale - 0.024 * drive);
    const posture =
      1 +
      0.024 * inhale +
      0.014 * stride * Math.sin(2 * strideAngle) -
      0.038 * turn -
      0.045 * guard -
      0.048 * air;
    this.torso.bind(this.hips.point(0, waist), 0, waist, ribs, mirror, posture);
    const neck = necks[view],
      jaw = necks[face];
    const anchor = this.torso.point(neck.x, neck.y);
    // Hold the gaze near the horizon as the shoulders counter-rotate.
    const scanning = face !== view;
    const angle =
      ribs * 0.52 +
      headMirror *
        (0.028 * inhale +
          0.033 * Math.sin(2 * strideAngle - 0.5) * stride +
          0.067 * weight +
          0.072 * guard +
          0.087 * air * g.descent +
          0.055 * turn) +
      0.028 * Math.sin(1.57 * t) * rest;
    this.head.bind(
      {
        x: anchor.x + headMirror * (0.44 * inhale + 0.84 * weight),
        y: anchor.y + (scanning ? (face === 'front' ? 0.9 : 1.75) : 0) + 0.35 * drive,
      },
      jaw.x,
      jaw.y,
      angle,
      headMirror,
    );
    const twitch =
      rest * Math.pow(Math.max(0, Math.cos(t * 1.4)), 30) * 0.1 * Math.sin(t * 16) +
      0.033 * stride * Math.cos(2 * strideAngle - 0.8) +
      0.046 * weight;
    this.draw(scene, view, face, twitch);
  }

  folded(
    scene: GameScene,
    view: View,
    mirror: number,
    point: (x: number, y: number) => Point,
    nod: number,
    stretch: number,
  ) {
    this.start(scene, view, true);
    const angle = scene.visuals.player.rotation;
    this.hips.bind(point(0, waist), 0, waist, angle, mirror, stretch);
    this.torso.bind(point(0, waist), 0, waist, angle, mirror, stretch);
    const root = necks[view];
    this.head.bind(point(root.x, root.y), root.x, root.y, nod, mirror);
    this.draw(scene, view, view, 0);
  }

  // The clavicle slides in the jacket. The weapon stays at the
  // original game anchor even when the ribs rotate away from the hand.
  shoulder(i: number, grip: Point) {
    const sign = i ? -1 : 1;
    const side = this.rear ? -sign : sign;
    const base = this.torso.point(
      this.profile ? (i ? 5.8 : -7.15) : side * 12.8,
      this.profile ? -24.4 : this.rear ? -24 : -24.5,
    );
    const reach = grip.x - base.x;
    const pull = Math.max(-1, Math.min(1, reach / 23));
    const move = this.profile
      ? this.torso.mirror * sign * (1.18 * this.swing + 1.18 * this.thrust)
      : 0;
    return {
      x: base.x + move + pull * (0.7 + 1.12 * this.raise),
      y:
        base.y -
        0.46 * this.breath -
        0.64 * this.raise -
        0.64 * sign * this.swing +
        Math.min(0, (grip.y - base.y) * 0.13),
    };
  }

  freeWrist(index: number, grip: Point) {
    const sign = index ? -1 : 1;
    const forward = this.profile ? this.torso.mirror : sign * (this.rear ? -1 : 1);
    return {
      x: grip.x + forward * (sign * 0.8 * this.breath + 2.3 * this.swing * sign - 0.68 * this.gait),
      y: grip.y - 0.75 * this.breath - this.gait * (1.4 + 1.25 * sign * this.swing),
    };
  }

  // Angular response stays relative to the moving parent. Angle wrapping
  // avoids a full revolution when a bracer crosses the -pi/pi boundary.
  settle(i: number, angle: number, cap = false) {
    const bank = cap ? this.plates : this.wrist;
    const a = angle - this.torso.angle;
    const start = bank[i] ?? a;
    const gap = Math.atan2(Math.sin(a - start), Math.cos(a - start));
    const lag = Math.exp(-this.delta * (cap ? 31 : 63));
    bank[i] = a - Math.sign(gap) * Math.min(cap ? 0.11 : 0.38, Math.abs(gap) * lag);
    return this.torso.angle + bank[i];
  }

  tailTip(scene: GameScene, base: Image, flex: number) {
    const key = scene.journey.profile.skin + '-tail-tip';
    const tip = (this.images[4] ??= scene.add.image(0, 0, key));
    if (tip.texture.key !== key) tip.setTexture(key);
    const art = views.back;
    const dx = ((208 - art.root[0]) * art.scale) / BODY_SCALE;
    const dy = ((483 - art.root[1]) * art.scale) / BODY_SCALE;
    const c = Math.cos(base.rotation),
      s = Math.sin(base.rotation);
    tip
      .setPosition(
        base.x + dx * c * base.scaleX - dy * s * base.scaleY,
        base.y + dx * s * base.scaleX + dy * c * base.scaleY,
      )
      .setOrigin(base.originX + dx / BODY_SIZE, base.originY + dy / BODY_SIZE)
      .setScale(base.scaleX, base.scaleY)
      .setRotation(base.rotation + flex)
      .setVisible(true)
      .setDepth(base.depth + 0.001)
      .setAlpha(base.alpha);
    if (scene.hero.hurtFlash > 0) tip.setTint(0xa4eaff);
    else tip.clearTint();
  }
}
