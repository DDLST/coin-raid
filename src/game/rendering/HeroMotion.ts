import type { Gesture, HeroRig } from './HeroRig';
import { BODY_SIZE, BODY_SCALE, BODY_PIVOT } from './textures/CharacterTextures';
import type Phaser from 'phaser';
import type { Point } from '../world/Navigation';
import {
  BONE_LENGTH,
  footAt,
  JOINT_PIVOT,
  JOINT_SCALE,
  tailPose,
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
  tilt = 0,
  jump = 0,
  lateral = view === 'side' ? 1 : 0,
  depth = view === 'back' ? -1 : 1,
  previous?: Point,
  maxStep = Infinity,
  action?: Gesture,
) {
  const side = view === 'side';
  const profile = Math.abs(lateral);
  const step = footAt(phase);
  const lift = step.lift * stride;
  // Keep the stride in screen space when the painting changes. A turn
  // changes the projection of a planted foot, never the phase of that foot.
  const travel = step.x * stride * (side ? forward : across);
  const strafe = step.x * stride * (side ? across : forward);
  // Both roots sit inside the belt, even with the far leg stretched out.
  const hipX = sign * (5.2 - 4 * profile);
  const hipY = -7.6 - bob - jump;
  const hip = {
    x: hipX * Math.cos(tilt) - hipY * Math.sin(tilt),
    y: hipX * Math.sin(tilt) + hipY * Math.cos(tilt) + jump,
  };
  const spread = 8.9 - 2.15 * stride - 0.09 * lift;
  const offset = spread + profile * profile * (8.3 - 7 * stride - spread);
  const ankle = {
    x: sign * offset + travel * (0.18 + 0.82 * profile * profile),
    y: 18.4 + 0.18 * strafe - lift * (0.59 + 0.41 * profile) - profile + sign * lateral * 0.7,
  };
  // The axe leap already has a world-space arc. Lift the trailing heel
  // first, then let the leading foot extend to meet the ground.
  const air = action ? jump / 12 : 0;
  const lead = (1 + sign * lateral) * 0.5;
  const landing = action?.descent ?? 0;
  const transfer = action?.weight ?? 0;
  const plant = Math.max(0, transfer) * (1 - stride) * (1 - air);
  ankle.x +=
    lateral * (air * (lead * 6 - 4 + 1.8 * landing) + 3.9 * plant * lead) +
    sign * (1 - profile) * (air * 1.6 + 1.7 * plant);
  ankle.y -=
    air * (7.7 - 3.4 * lead - landing * lead * 3.7) +
    Math.max(0, -transfer) * 1.9 * lead * (1 - stride) * (1 - air);
  // On a sharp reversal move the ankle before solving the knee. Moving
  // the boot alone would separate the cuff from the shin for a few frames.
  if (previous) {
    const x = ankle.x - previous.x;
    const y = ankle.y - previous.y;
    const distance = Math.hypot(x, y);
    if (distance > maxStep) {
      ankle.x = previous.x + (x * maxStep) / distance;
      ankle.y = previous.y + (y * maxStep) / distance;
    }
  }
  const dx = ankle.x - hip.x,
    dy = ankle.y - hip.y;
  const d = Math.hypot(dx, dy);
  // Foreshortening in a three-quarter view. Limit flexion as the heel rises.
  const slack = 15.3 ** 2 - (d * d) / 4;
  // A soft stop prevents a pop when full extension would lock the knee.
  const fold = Math.sqrt((slack + Math.hypot(slack, 21)) / 2);
  const bend = fold * (0.3 + stride * 0.58 + air * (0.51 - 0.35 * stride) + 0.19 * plant);
  const knee = {
    x: hip.x + dx * 0.5 + (dy * bend * lateral) / d + sign * (1 - profile) * 0.7,
    y: hip.y + dy * 0.5 - (dx * bend * lateral) / d - lift * 0.12 * depth * (1 - profile),
  };
  const shinAngle = Math.atan2(knee.x - ankle.x, ankle.y - knee.y);
  const pitch =
    lateral * air * (0.52 - 0.55 * lead - 0.15 * landing) +
    step.pitch * stride * (lateral + sign * (1 - profile) * 0.15) +
    0.029 * lateral * Math.max(0, shinAngle * lateral) * lift;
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
  parts: Sprite[] = [];
  private clock = -1;
  private stride = 0;
  private direction?: Direction;
  private turn = 0;
  private brace = 0;
  private yaw = 0;
  private glance?: Direction;
  private readonly palms: Point[] = [];
  private headingX = 0;
  private headingY = 0;
  private angle?: number;
  private previousGrip?: Point;
  private readonly bends: Point[] = [];
  private readonly gait = {
    time: -1,
    x: 0,
    y: 0,
    lateral: 0,
    stride: 0,
    tail: 0,
    cloth: 0,
    lead: 1,
  };
  private readonly feet: Point[] = [];
  private turnBlend = 0;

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
    beforeContact = 0,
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
    // Integrate the constant-speed portion and the soft stop separately,
    // so a dropped frame does not change which way a reversal turns.
    const stop = 0.74;
    const rate = aiming ? Math.max(32, Math.abs(gap) / Math.max(0.001, beforeContact + dt)) : 25;
    const distance = Math.abs(gap);
    const fast = Math.max(0, distance - stop);
    const delta = rate * dt;
    const left =
      delta < fast ? distance - delta : Math.min(stop, distance) * Math.exp((fast - delta) / stop);
    const lock = fresh || roll || (aiming && beforeContact <= 0);
    const remaining = lock || left < 0.002 ? 0 : Math.sign(gap) * left;
    this.yaw = facing - remaining;
    const direction = directionFor(this.yaw, fresh ? undefined : this.direction);
    const lead = Math.sign(remaining) * Math.min(0.55, Math.abs(remaining));
    this.glance = directionFor(this.yaw + lead, lock ? direction : this.glance);
    if (!remaining) this.glance = direction;
    const lateral = Math.abs(Math.cos(this.yaw));
    const viewMix = lateral * lateral * (3 - 2 * lateral);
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
      this.bends.length = 0;
      this.palms.length = 0;
    } else {
      const target = Math.min(1, distance / 1.16);
      this.turn += (target - this.turn) * -Math.expm1(-dt * (target > this.turn ? 46 : 22));
    }
    this.turnBlend =
      (this.turn > 0.06 || this.direction !== direction) && !fresh && !roll
        ? Math.exp(-dt * 31)
        : 0;
    this.direction = direction;
    const target = guarding ? 1 : 0;
    const step = Math.min(1, dt / 0.075);
    this.brace =
      fresh || roll || (aiming && !guarding)
        ? target
        : this.brace + Math.max(-step, Math.min(step, target - this.brace));
    return {
      direction,
      look: this.glance,
      viewMix,
      stride: this.stride,
      turn: this.turn,
      dt,
      brace: this.brace,
    };
  }

  // The hand follows the turn in local space. Never smooth absolute
  // coordinates, as that would pull the arm off a travelling torso.
  followPalm(index: number, target: Point) {
    const prev = this.palms[index];
    const t = this.turnBlend;
    const grip =
      prev && t > 0
        ? {
            x: target.x + (prev.x - target.x) * t,
            y: target.y + (prev.y - target.y) * t - 0.11 * Math.abs(prev.x - target.x) * t,
          }
        : target;
    this.palms[index] = grip;
    return grip;
  }

  // Dampen curvature, never the hand. The local residual rides on the
  // shoulder-to-wrist line, so a dash cannot pull the elbow off the limb.
  followElbow(
    index: number,
    shoulder: Point,
    grip: Point,
    target: Point,
    active: boolean,
    dt: number,
  ) {
    const from = this.bends[index];
    const dx = grip.x - shoulder.x,
      dy = grip.y - shoulder.y;
    const x = shoulder.x + 0.46 * dx,
      y = shoulder.y + 0.46 * dy;
    const bend = { x: target.x - x, y: target.y - y };
    if (from) {
      const t = Math.max(this.turnBlend, Math.exp(-dt * (active ? 44 : 33)));
      const straighten = Math.min(1, Math.max(0, (27 - Math.hypot(dx, dy)) / 5));
      const lag = t * straighten;
      bend.x += (from.x - bend.x) * lag;
      bend.y += (from.y - bend.y) * lag;
    }
    this.bends[index] = bend;
    return { x: x + bend.x, y: y + bend.y };
  }

  // Only ease changes of stance. Active blows must still reach the target on time.
  easeWeapon(target: number, grip: Point, dt: number, windup: number) {
    // Release the smoothing progressively before contact. A binary switch
    // at the end of the wind-up used to skip the last few degrees.
    const weight = 1 - Math.exp(-dt * 36) * (1 - windup * windup);
    const angle = this.angle ?? target;
    this.angle = angle + Math.atan2(Math.sin(target - angle), Math.cos(target - angle)) * weight;
    const start = this.previousGrip ?? grip;
    this.previousGrip = {
      x: start.x + (grip.x - start.x) * weight,
      y: start.y + (grip.y - start.y) * weight,
    };
    return { angle: this.angle, ...this.previousGrip };
  }

  draw(
    skin: string,
    view: View,
    phase: number,
    bob: number,
    jump: number,
    hurt: boolean,
    viewMix = Math.abs(Math.cos(this.yaw)),
    action?: Gesture,
    rig?: HeroRig,
  ) {
    const body = this.owner!;

    const depth = body.depth;
    const pose = this.gait;
    const dt = this.clock - pose.time;
    const reset = !this.parts.length || dt < 0 || dt > 0.2;
    pose.time = this.clock;
    const blend = reset ? 1 : -Math.expm1(-dt * 26);
    const facing = Math.cos(this.yaw);
    const toward = Math.sin(this.yaw);
    // Settle onto the nearer stance. If the stride stops halfway through,
    // a fixed leading foot would slide through the other planted boot.
    if (reset) pose.lead = 1;
    else if (this.stride < pose.stride && pose.stride > 0.65 && Math.abs(pose.lateral) > 0.8) {
      pose.lead = this.feet[0].x < this.feet[1].x ? 1 : -1;
    }
    pose.stride += (this.stride - pose.stride) * blend;
    pose.x += (this.headingX - pose.x) * blend;
    pose.y += (this.headingY - pose.y) * blend;
    pose.lateral += (Math.sign(facing) * viewMix - pose.lateral) * blend;
    const stride = pose.stride < 0.001 ? 0 : pose.stride;
    const profile = Math.abs(pose.lateral);
    const side = view === 'side';
    const part = (slot: number, key: string, x: number, y: number, z: number, flip: boolean) => {
      const id = skin + '-' + key;
      const sprite = (this.parts[slot] ??= body.scene.add.image(0, 0, id));
      if (sprite.texture.key !== id) sprite.setTexture(id);
      sprite
        .setVisible(true)
        .setPosition(body.x + x, body.y + y - jump)
        .setDepth(depth + z)
        .setFlipX(flip)
        .setAlpha(body.alpha);
      if (hurt) sprite.setTint(0xa4eaff);
      else sprite.clearTint();
      return sprite;
    };
    for (let foot = 0; foot < 2; foot++) {
      const sign = foot === 0 ? -pose.lead : pose.lead;
      const { hip, knee, ankle, pitch } = legPose(
        view,
        sign,
        phase + (foot === 0 ? 0.5 : 0),
        stride,
        bob,
        side ? pose.x : pose.y,
        side ? pose.y : pose.x,
        body.rotation,
        jump,
        pose.lateral,
        toward,
        reset ? undefined : this.feet[foot],
        dt * 300,
        action,
      );
      this.feet[foot] = ankle;
      const far = sign * pose.lateral < 0;
      const id = foot * 3;
      const z = far ? -0.09 : -0.06;
      const thigh = part(id, 'thigh', hip.x, hip.y, z, body.flipX);
      const shin = part(id + 1, 'shin', knee.x, knee.y, z + 0.005, body.flipX);
      const toe = sign * (1 - profile) + pose.lateral;
      const bootView =
        profile > 0.68 ? 'side' : toward < 0 || Math.abs(toe) < 0.32 ? 'back' : 'front';
      const boot = part(id + 2, 'boot-' + bootView, ankle.x, ankle.y, z + 0.01, toe < 0);
      limb(thigh, hip, knee, 1);
      limb(shin, knee, ankle, 1);
      boot
        .setOrigin(0.5)
        .setScale(JOINT_SCALE * (0.8 + 0.2 * Math.abs(toe)), JOINT_SCALE)
        .setRotation(pitch);
      if (profile > 0.65 && far && !hurt) {
        thigh.setTint(0xc4bfba);
        shin.setTint(0xc4bfba);
        boot.setTint(0xc4bfba);
      }
    }
    const wag =
      0.04 * Math.sin(2.6 * this.clock) +
      stride * (0.09 + 0.106 * Math.sin(phase * Math.PI * 2 - 0.63));
    // Rotate the root with the belt during a leap. Only the free length
    // of the tail follows the slower counter-motion.
    const goal = Math.max(-1, Math.min(1, -1.4 * facing - 0.68 * toward));
    pose.tail += (goal - pose.tail) * (reset ? 1 : -Math.expm1(-dt * 18));
    const plume = tailPose(pose.tail);
    const baseX = plume.x;
    const rootHeight = plume.y - bob - jump;
    const twist = body.rotation;
    const tail = part(
      6,
      'tail-back',
      baseX * Math.cos(twist) - rootHeight * Math.sin(twist),
      baseX * Math.sin(twist) + rootHeight * Math.cos(twist) + jump,
      view === 'back' ? 0.13 : -0.13,
      false,
    );
    // One continuous loose end across all four silhouettes. The
    // fabric follows the shoulder a little later than the head.
    const flow = Math.max(-1, Math.min(1, 1.28 * facing + 0.9 * toward));
    pose.cloth += (flow - pose.cloth) * (reset ? 1 : -Math.expm1(-dt * 16));
    const length = pose.cloth;
    const arch = -35.8 - bob - jump;
    const pivot = -7.2 * length;
    const extent = BODY_SIZE * BODY_SCALE;
    const cloth = part(
      7,
      'streamer',
      pivot * Math.cos(twist) - arch * Math.sin(twist),
      pivot * Math.sin(twist) + arch * Math.cos(twist) + jump,
      -0.11,
      false,
    );
    if (rig) {
      const p = rig.torso.point(pivot * rig.torso.mirror, -35.8);
      cloth.setPosition(p.x, p.y);
    }
    cloth
      .setOrigin(0.5 - 8 / extent, BODY_PIVOT - 36.76 / extent)
      .setScale(
        BODY_SCALE * (Math.abs(length) < 0.03 ? 0.03 : length),
        BODY_SCALE * (0.84 + 0.16 * Math.abs(length)),
      )
      .setRotation(
        (rig?.torso.angle ?? twist) + length * (wag - 0.13 * (1 - stride) - 0.18 * (1 - profile)),
      );
    // The tip trails the hip slightly as the foot leaves the ground.
    const stretch = stride * 0.023 * Math.sin(phase * Math.PI * 2 - 1.76);
    tail
      .setOrigin(plume.pivotX, plume.pivotY)
      .setScale(plume.scale * (1 + stretch), plume.scale * (1 - stretch))
      .setRotation(
        body.rotation +
          plume.rotation -
          pose.tail * (wag + 0.078 * (action?.weight ?? 0) + (0.14 * jump) / 12),
      );
  }
}
