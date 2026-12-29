import type Phaser from 'phaser';
import type { Point } from '../world/Navigation';
import { BODY_PIVOT, BODY_SCALE, BODY_SIZE } from './textures/CharacterTextures';
import {
  BONE_LENGTH,
  footAt,
  JOINT_PIVOT,
  JOINT_SCALE,
  views,
  type View,
} from './textures/RunCycle';

type Sprite = Phaser.GameObjects.Image;
type Direction = 'left' | 'right' | 'front' | 'back';

export function directionFor(angle: number, previous?: Direction): Direction {
  const x = Math.cos(angle);
  const side = previous === 'left' || previous === 'right';
  // Hysteresis keeps the painting stable when the stick hovers on a diagonal.
  return Math.abs(x) >= (previous ? (side ? 0.64 : 0.76) : 0.69)
    ? x < 0
      ? 'left'
      : 'right'
    : Math.sin(angle) < 0
      ? 'back'
      : 'front';
}

export function legPose(
  view: View,
  sign: number,
  phase: number,
  stride: number,
  bob: number,
  forward = 1,
  across = 0,
) {
  const side = view === 'side';
  const depth = view === 'back' ? -1 : 1;
  const step = footAt(phase);
  const lift = step.lift * stride;
  const travel = step.x * stride * forward;
  const strafe = step.x * stride * across;
  // Both roots sit inside the belt, even with the far leg stretched out.
  const hip = { x: sign * (side ? 1.2 : 5.2), y: -7.6 - bob };
  const ankle = side
    ? {
        x: travel + sign * (8.3 - 7 * stride),
        y: 18.1 - lift + 0.18 * strafe - (sign < 0 ? 1.4 : 0),
      }
    : {
        x: sign * (8.9 - 2.15 * stride - 0.09 * lift) + 0.22 * strafe,
        y: 18.4 + depth * travel * 0.185 - lift * 0.59,
      };
  const dx = ankle.x - hip.x,
    dy = ankle.y - hip.y;
  const d = Math.hypot(dx, dy);
  // Foreshortening in a three-quarter view. Limit flexion as the heel rises.
  const slack = 15.3 ** 2 - (d * d) / 4;
  // A soft stop prevents a pop when full extension would lock the knee.
  const fold = Math.sqrt((slack + Math.hypot(slack, 21)) / 2);
  const bend = fold * (0.3 + stride * 0.58);
  const knee = side
    ? {
        x: hip.x + dx * 0.5 + (dy * bend) / d,
        y: hip.y + dy * 0.5 - (dx * bend) / d,
      }
    : {
        x: sign * (6.75 - stride * 0.5 + lift * 0.05),
        y: hip.y + dy * 0.5 - lift * 0.12 * depth,
      };
  const shinAngle = Math.atan2(knee.x - ankle.x, ankle.y - knee.y);
  const pitch = side
    ? step.pitch * stride + (0.29 * Math.max(0, shinAngle) * lift) / 10
    : sign * step.pitch * stride * 0.15;
  return { hip, knee, ankle, pitch, travel };
}

function limb(image: Sprite, a: Point, b: Point, mirror: number) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  image
    .setOrigin(0.5, JOINT_PIVOT)
    .setScale(JOINT_SCALE, (JOINT_SCALE * Math.hypot(dx, dy)) / BONE_LENGTH)
    .setRotation(Math.atan2(-mirror * dx, dy));
}

/** The position of the main sprite remains the collision centre. */
export class HeroMotion {
  private owner?: Sprite;
  private parts: Sprite[] = [];
  private clock = -1;
  private stride = 0;
  private direction?: Direction;
  private turn = 0;
  private brace = 0;
  private yaw = 0;
  private headingX = 0;
  private headingY = 0;
  private angle?: number;
  private previousGrip?: Point;

  hide(): void {
    for (const sprite of this.parts) sprite.setVisible(false);
  }

  sample(
    body: Sprite,
    time: number,
    facing: number,
    velocity: Point,
    roll: boolean,
    aiming: boolean,
    guarding = false,
  ) {
    if (body !== this.owner) {
      this.owner = body;
      this.parts = [];
      this.clock = -1;
    }
    const fresh = this.clock < 0 || time < this.clock || time - this.clock > 0.2;
    const dt = fresh ? 0 : time - this.clock;
    this.clock = time;
    const gap = Math.atan2(Math.sin(facing - this.yaw), Math.cos(facing - this.yaw));
    const limit = dt * 34;
    this.yaw = fresh || roll || aiming ? facing : this.yaw + Math.max(-limit, Math.min(limit, gap));
    const direction = directionFor(this.yaw, fresh ? undefined : this.direction);
    const speed = Math.hypot(velocity.x, velocity.y);
    if (speed > 0) {
      const blend = fresh ? 1 : -Math.expm1(-dt * 33);
      this.headingX += (velocity.x / speed - this.headingX) * blend;
      this.headingY += (velocity.y / speed - this.headingY) * blend;
    }
    const stride = roll || speed < 5 ? 0 : Math.min(1, speed / 184);
    this.stride =
      fresh || roll ? stride : this.stride + (stride - this.stride) * -Math.expm1(-dt * 25);
    if (fresh || roll) {
      this.turn = 0;
      this.angle = undefined;
      this.previousGrip = undefined;
    } else if (direction !== this.direction) this.turn = 1;
    else this.turn *= Math.exp(-dt * 24);
    this.direction = direction;
    const target = guarding ? 1 : 0;
    const step = Math.min(1, dt / 0.075);
    this.brace =
      fresh || roll || (aiming && !guarding)
        ? target
        : this.brace + Math.max(-step, Math.min(step, target - this.brace));
    return { direction, stride: this.stride, turn: this.turn, dt, brace: this.brace };
  }

  // Only ease changes of stance. Active blows must still reach the target on time.
  easeWeapon(target: number, grip: Point, dt: number, striking: boolean) {
    const weight = striking ? 1 : -Math.expm1(-dt * 36);
    const angle = this.angle ?? target;
    this.angle = angle + Math.atan2(Math.sin(target - angle), Math.cos(target - angle)) * weight;
    const start = this.previousGrip ?? grip;
    this.previousGrip = {
      x: start.x + (grip.x - start.x) * weight,
      y: start.y + (grip.y - start.y) * weight,
    };
    return { angle: this.angle, ...this.previousGrip };
  }

  draw(skin: string, view: View, phase: number, bob: number, jump: number, hurt: boolean) {
    const body = this.owner!;
    const mirror = body.flipX ? -1 : 1;
    const depth = body.depth;
    const stride = this.stride;
    const forward =
      view === 'side' ? mirror * this.headingX : view === 'front' ? this.headingY : -this.headingY;
    const across = view === 'side' ? this.headingY : this.headingX;
    const part = (slot: number, key: string, x: number, y: number, z: number, flip: boolean) => {
      const id = skin + '-' + key;
      const sprite = (this.parts[slot] ??= body.scene.add.image(0, 0, id));
      if (sprite.texture.key !== id) sprite.setTexture(id);
      sprite
        .setVisible(true)
        .setPosition(body.x + mirror * x, body.y + y - jump)
        .setDepth(depth + z)
        .setFlipX(flip)
        .setAlpha(body.alpha);
      if (hurt) sprite.setTint(0xa4eaff);
      else sprite.clearTint();
      return sprite;
    };
    for (const sign of [-1, 1]) {
      const { hip, knee, ankle, pitch, travel } = legPose(
        view,
        sign,
        phase + (sign < 0 ? 0.5 : 0),
        stride,
        bob,
        forward,
        across,
      );
      const side = view === 'side';
      const far = side ? sign < 0 : (view === 'back' ? -travel : travel) < 0;
      const id = sign < 0 ? 0 : 3;
      const z = far ? -0.09 : -0.06;
      const thigh = part(id, 'thigh', hip.x, hip.y, z, body.flipX);
      const shin = part(id + 1, 'shin', knee.x, knee.y, z + 0.005, body.flipX);
      const boot = part(
        id + 2,
        'boot-' + view,
        ankle.x,
        ankle.y,
        z + 0.01,
        side ? body.flipX : sign < 0,
      );
      limb(thigh, hip, knee, mirror);
      limb(shin, knee, ankle, mirror);
      boot.setScale(JOINT_SCALE).setRotation(pitch * mirror);
      if (side && far && !hurt) {
        thigh.setTint(0xc4bfba);
        shin.setTint(0xc4bfba);
        boot.setTint(0xc4bfba);
      }
    }
    const v = views[view];
    const rootX = (v.root[0] - v.cx) * v.scale,
      rootY = -55 + (v.root[1] - v.top) * v.scale;
    const wag =
      0.04 * Math.sin(2.6 * this.clock) +
      stride * (0.09 + 0.106 * Math.sin(phase * Math.PI * 2 - 0.63));
    // Rotate the root with the belt during a leap. Only the free length
    // of the tail follows the slower counter-motion.
    const twist = mirror * body.rotation;
    const rootHeight = rootY - bob - jump;
    const tail = part(
      6,
      'tail-' + view,
      rootX * Math.cos(twist) - rootHeight * Math.sin(twist) + (view === 'front' ? 1.4 : 0),
      rootX * Math.sin(twist) + rootHeight * Math.cos(twist) + jump,
      view === 'back' ? 0.13 : -0.13,
      body.flipX,
    );
    const extent = BODY_SIZE * BODY_SCALE;
    tail
      .setOrigin(0.5 + (mirror * rootX) / extent, BODY_PIVOT + rootY / extent)
      .setScale(BODY_SCALE)
      .setRotation(body.rotation + mirror * (view === 'back' ? -1 : 1) * wag);
  }
}
