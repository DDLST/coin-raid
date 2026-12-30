import { drawArmor } from './HeroArmor';
import type { HeroRig } from './HeroRig';
import { necks } from './textures/TurnFrames';
import { DODGE_TIME, WEAPON_ART } from '../Constants';
import type { GameScene } from '../GameScene';
import type { WeaponId } from '../progression/PlayerProgression';
import type { Point } from '../world/Navigation';
import { BODY_SCALE, BODY_SIZE, BODY_PIVOT } from './textures/CharacterTextures';
import { coatOpening } from './textures/Coat';
import { BONE_LENGTH, JOINT_PIVOT, JOINT_SCALE, tailPose, type View } from './textures/RunCycle';
import type { HeroRenderer } from './HeroRenderer';
import { legPose } from './HeroMotion';
import { weaponPose, weaponTexture } from './WeaponAnimation';

type Facing = 'right' | 'left' | 'front' | 'back';
type Sprite = GameScene['visuals']['player'];
const extent = BODY_SIZE * BODY_SCALE;
const belt = -7.6;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (v: number) => {
  const u = Math.max(0, Math.min(1, v));
  return u * u * (3 - 2 * u);
};
const turn = (x: number, y: number, a: number) => ({
  x: x * Math.cos(a) - y * Math.sin(a),
  y: x * Math.sin(a) + y * Math.cos(a),
});
const add = (a: Point, b: Point) => ({ x: a.x + b.x, y: a.y + b.y });

// A differentiable support envelope transfers weight from the trailing
// foot to the shoulder and then to the landing boot.
function support(a: number, b: number) {
  const overlap = Math.max(0, 5 - Math.abs(a - b));
  return Math.max(a, b) + (overlap * overlap) / 20;
}

// Capture the last stride in belt space. Reading the world x/y of a
// previous foot directly would also import one frame of dodge velocity.
type Launch = { bob: number; feet: { knee: Point; ankle: Point; boot: number }[] };
const takeoffs = new WeakMap<Sprite, Launch>();
function takeoff(body: Sprite, parts: Sprite[], direction: Facing, rolling: boolean) {
  if (!rolling) {
    takeoffs.delete(body);
    if (parts.length >= 6) {
      const mirror = direction === 'left' ? -1 : 1;
      const x = (parts[0].x + parts[3].x) * 0.5,
        y = (parts[0].y + parts[3].y) * 0.5;
      const fromBelt = (part: Sprite) => ({ x: mirror * (part.x - x), y: part.y - y });
      const feet = [0, 3].map((i) => ({
        knee: fromBelt(parts[i + 1]),
        ankle: fromBelt(parts[i + 2]),
        boot: mirror * parts[i + 2].rotation,
      }));
      feet.sort((a, b) => a.ankle.x - b.ankle.x);
      const bob = Math.max(-0.5, Math.min(2.4, (body.originY - BODY_PIVOT) * extent));
      takeoffs.set(body, { bob, feet });
    }
  }
  return takeoffs.get(body);
}

export function rollPose(direction: Facing, progress: number, launch?: Launch) {
  const u = Math.max(0, Math.min(1, progress));
  const view: View = direction === 'left' || direction === 'right' ? 'side' : direction;
  const side = view === 'side';
  const mirror = direction === 'left' ? -1 : 1;
  const spin = 2 * Math.PI * ease((u - 0.015) / 0.87);
  const tuck = ease(u / 0.32) * ease((1 - u) / 0.32);
  const load = ease(u / 0.13) * ease((0.33 - u) / 0.2);
  const catchStep = ease((u - 0.68) / 0.16) * ease((1 - u) / 0.16);
  const angle = mirror * (spin + 0.51 * tuck + 0.29 * load + 0.35 * catchStep);
  const compression = 1 - 0.24 * tuck - 0.055 * (load + catchStep);
  const local = (x: number, y: number) => turn(mirror * x, (y - belt) * compression, angle);
  const neck = necks[view];
  const joint = local(neck.x, neck.y);
  const nod = angle + mirror * tuck * (side ? 0.85 : 0.33);
  const ear = add(joint, turn(mirror * (side ? 5 : 1), -11, nod));
  const contact = local(side ? -7 : -11, -25);
  let floor = support(15, support(ear.y + 12, contact.y + 8));
  const legs = [-1, 1].map((sign) => {
    const rest = legPose(view, sign, 0, 0, 0);
    const leading = sign > 0;
    const curl =
      ease((u - (leading ? 0 : 0.08)) / 0.27) * ease((1 - u - (leading ? 0.067 : 0)) / 0.322);
    const fold = (leading ? 2.1 : 1.82) * curl;
    const dx = rest.knee.x - rest.hip.x,
      dy = rest.knee.y - rest.hip.y;
    const ex = rest.ankle.x - rest.knee.x,
      ey = rest.ankle.y - rest.knee.y;
    const hip = turn(rest.hip.x * (1 - 0.23 * curl), 0, spin);
    const extension = side ? 1 : 0.7;
    const knee = add(
      hip,
      turn(mix(dx, 0, curl) + Math.sin(fold) * 13.3 * extension, Math.cos(fold) * dy, spin),
    );
    const ankle = add(
      knee,
      turn(
        mix(ex, 0, curl) - Math.sin(curl * (leading ? 0.72 : 1.17)) * 13.5 * extension,
        Math.cos(curl * (leading ? 0.72 : 1.17)) * ey,
        spin,
      ),
    );
    let boot = spin + (side ? 0.67 : 0.28) * curl;
    if (launch && u < 0.18) {
      const start = launch.feet[leading ? 1 : 0];
      const weight = ease(1 - u / 0.18);
      knee.x = mix(knee.x, start.knee.x, weight);
      knee.y = mix(knee.y, start.knee.y, weight);
      ankle.x = mix(ankle.x, start.ankle.x, weight);
      ankle.y = mix(ankle.y, start.ankle.y, weight);
      boot = mix(boot, start.boot, weight);
    }
    const toe = side ? Math.max(0, 10 * Math.sin(boot)) : 0;
    floor = support(floor, support(ankle.y + 7.2 + toe, knee.y + 6));
    return { hip, knee, ankle, boot };
  });
  const height = mix(
    belt - (launch?.bob ?? 0) * ease(1 - u / 0.18),
    25.5 - floor,
    ease(u / 0.1) * ease((1 - u) / 0.1),
  );
  // Keep the rotating mass over the collision centre. Without this
  // compensation the belt would be pinned while the head whipped around it.
  const offset = -0.36 * joint.x * tuck;
  const originX = 0.5 - (offset * Math.cos(angle) + height * Math.sin(angle)) / extent;
  const originY =
    BODY_PIVOT +
    (belt + (offset * Math.sin(angle) - height * Math.cos(angle)) / compression) / extent;
  const visibility = ease(1 - u / 0.205) + ease((u - 0.785) / 0.215);
  return {
    view,
    mirror,
    angle,
    nod,
    compression,
    spin,
    tuck,
    legs,
    height,
    originX,
    originY,
    visibility,
    offset,
    x: joint.x + offset,
    y: height + joint.y,
    local,
  };
}

export function drawRoll(
  scene: GameScene,
  direction: Facing,
  held: boolean,
  id: WeaponId,
  drawArm: HeroRenderer['drawArm'],
  parts: Sprite[],
  rig: HeroRig,
) {
  const { hero, visuals, journey } = scene;
  const { skin } = journey.profile;
  const { player, sword } = visuals;
  const u = 1 - hero.dodgeLeft / DODGE_TIME;
  const r = rollPose(direction, u, takeoff(player, parts, direction, rig.rolling));
  const { view, mirror, angle, compression, tuck, visibility } = r;
  const side = view === 'side';
  const rear = view === 'back';
  const sign = rear ? -1 : mirror;
  const depth = 20 + player.y * 0.01;
  const alpha =
    hero.hurtLeft > 0 && scene.flow.state === 'playing'
      ? 0.84 + Math.sin(visuals.animationTime * 32) * 0.1
      : 1;
  const centre = { x: player.x + r.offset, y: player.y + r.height };
  const point = (x: number, y: number) => add(centre, r.local(x, y));
  const place = (p: Point) => ({ x: centre.x + mirror * p.x, y: centre.y + p.y });
  const paint = (image: Sprite, key: string, z: number, flip = mirror < 0) => {
    image
      .setTexture(key)
      .setFlipX(flip)
      .setDepth(depth + z)
      .setAlpha(alpha);
    if (hero.hurtFlash > 0) image.setTint(0xa4eaff);
    else image.clearTint();
    return image;
  };
  const hipKey = skin + (journey.profile.armor === 'travel' ? '-hips-' : '-fitted-') + view;
  paint(player, hipKey, 0)
    .setOrigin(r.originX, r.originY)
    .setScale(BODY_SCALE, BODY_SCALE * compression)
    .setRotation(angle);
  rig.folded(scene, view, mirror, point, r.nod, compression);
  drawArmor(scene, { view, mirror, point, compression, tuck, phase: u, angle });

  const part = (i: number, name: string, p: Point, z: number, flip = mirror < 0) => {
    const key = skin + '-' + name;
    const image = (parts[i] ??= player.scene.add.image(0, 0, key));
    return paint(image, key, z, flip).setVisible(true).setPosition(p.x, p.y);
  };
  for (const [i, { hip, knee, ankle, boot }] of r.legs.entries()) {
    const z = i === 0 ? -0.09 : -0.06;
    const limb = (index: number, name: string, a: Point, b: Point) => {
      const dx = b.x - a.x,
        dy = b.y - a.y;
      part(index, name, place(a), z + 0.005 * (index % 3))
        .setOrigin(0.5, JOINT_PIVOT)
        .setScale(JOINT_SCALE, (JOINT_SCALE * Math.hypot(dx, dy)) / BONE_LENGTH)
        .setRotation(Math.atan2(-mirror * dx, dy));
    };
    limb(3 * i, 'thigh', hip, knee);
    limb(3 * i + 1, 'shin', knee, ankle);
    part(3 * i + 2, 'boot-' + view, place(ankle), z + 0.01, side ? mirror < 0 : i === 0)
      .setOrigin(0.5)
      .setScale(JOINT_SCALE)
      .setRotation(mirror * boot);
  }
  // The cloth and the free end of the tail trail behind the travelling
  // shoulder and pelvis. Neither rotates through the floor with the boots.
  const flow = side ? mirror : rear ? -0.9 : 0.9;
  const anchor = point(mix(-7.2 * flow * mirror, 0, tuck), mix(-35.8, -28, tuck));
  const wave = Math.sin(2 * Math.PI * u);
  const drape = flow * (mix(side ? -0.13 : -0.31, 0.87, tuck) + 0.14 * wave);
  part(7, 'streamer', anchor, -0.11, false)
    .setOrigin(0.5 - 8 / extent, BODY_PIVOT - 36.76 / extent)
    .setScale(
      BODY_SCALE * flow * (1 - 0.21 * tuck),
      BODY_SCALE * (0.84 + 0.16 * Math.abs(flow) - 0.13 * tuck),
    )
    .setRotation(drape);
  const tail = tailPose(direction);
  const base = point(mirror * tail.x, tail.y);
  const tailSide = tail.x < 0 ? 1 : -1;
  const factor = (tail.scale / BODY_SCALE) * (1 - 0.21 * tuck);
  let sweep = tail.rotation + tailSide * (0.65 * tuck - 0.17 * wave);
  // The tip and outer arc in local world units on the unflipped tail.
  for (let i = 0; i < 3; i++) {
    const a = Math.sin(sweep),
      b = Math.cos(sweep);
    const edge =
      factor *
      Math.max(
        14 * a + 34 * b,
        24 * a + 33 * b,
        30 * a + 27 * b,
        32 * a + 20 * b,
        30 * a + 13 * b,
        25 * a + 9 * b,
      );
    sweep += tailSide * Math.max(0, base.y + edge - player.y - 25) * 0.038;
  }
  part(6, 'tail-back', base, rear ? 0.13 : -0.13, false)
    .setOrigin(tail.pivotX, tail.pivotY)
    .setScale(factor * BODY_SCALE)
    .setRotation(sweep);
  rig.tailTip(scene, parts[6], 0.09 * wave * tailSide);
  visuals.playerShadow
    .setDepth(scene.worldState.area === 'interior' ? 15 : 8)
    .setPosition(player.x, player.y + 25)
    .setScale(1 - 0.15 * tuck);

  const art = WEAPON_ART[id];
  const rest = weaponPose(id, 0, -1, 0.1, 0.2, 0.3, 1, false, { side: sign, profile: side });
  const fold = 1 - visibility;
  const hand = point(
    mix(mirror * rest.handX, side ? 11 : sign * 7, fold),
    mix(rest.handY, -17, fold),
  );
  const relative = { x: hand.x - player.x, y: hand.y - player.y };
  // Project the shaft outwards before folding it behind the forearm.
  // On release the pommel clears the ground even with the longest spear.
  const shaft = art.size * (1 - art.gripY);
  const clearance = Math.acos(Math.max(0, Math.min(1, (24 - relative.y) / shaft)));
  const lean = Math.abs(Math.sin(angle)) * visibility;
  const rotation =
    sign *
    Math.max(clearance, Math.min(1.54, mix(Math.abs(rest.rotation), 1.53, fold) + 0.41 * lean));
  const weaponDepth = depth + (rear ? -0.35 : 0.5);
  sword
    .setTexture(weaponTexture(id))
    .setVisible(held && visibility > 0)
    .clearTint()
    .setDisplaySize(art.size, art.size)
    .setOrigin(art.gripX, art.gripY)
    .setPosition(hand.x, hand.y)
    .setRotation(rotation)
    .setDepth(weaponDepth)
    .setAlpha(alpha * visibility);
  for (const i of [0, 1]) {
    const armSide = i === 0 ? sign : -sign;
    const shoulder = side
      ? point(i ? 5 : -5.5, i ? -24.8 : -24.3)
      : point(armSide * (i ? 11.6 : 12.4), rear ? -24 : -24.6);
    const rim = coatOpening(side, i);
    const opening = point(rim.x, rim.y);
    const extra = held && i === 1 && rest.both;
    const clasp = held && (i === 0 || extra);
    const free = point(
      mix(side ? (i ? 8.6 : 0) : armSide * 13.45, side ? 9 : armSide * 8, fold),
      mix(-4.4, -13.5, fold),
    );
    let grip = i === 0 && held ? hand : free;
    if (extra) {
      const length = id === 'spear' ? 12 : 8;
      const target = {
        x: hand.x - length * Math.sin(rotation),
        y: hand.y + length * Math.cos(rotation),
      };
      grip = { x: mix(target.x, free.x, fold), y: mix(target.y, free.y, fold) };
    }
    const elbow = point(side ? (i ? 6 : -6) : armSide * 15.5, mix(-13.3, -9.4, fold));
    // Place the leading palm, rather than the muzzle, on the floor.
    // Clamp the contact to the reach of the bent arm. The second grip
    // follows the weapon throughout the visible part of the release.
    const plant =
      i === 0
        ? ease((u - 0.135) / 0.095) * ease((0.338 - u) / 0.085)
        : ease((u - 0.565) / 0.095) * ease((0.765 - u) / 0.095);
    if (plant > 0) {
      const reach = plant * (clasp ? ease(fold) : 1);
      const dx = player.x + mirror * (i ? -12 : 16) - shoulder.x;
      const dy = player.y + 20.4 - shoulder.y;
      const amount = Math.min(1, 20.5 / Math.max(1, Math.hypot(dx, dy)));
      grip.x = mix(grip.x, shoulder.x + dx * amount, reach);
      grip.y = mix(grip.y, shoulder.y + dy * amount, reach);
      elbow.x = mix(elbow.x, shoulder.x + dx * amount * 0.5 + mirror * (i ? -3 : 3), reach);
      elbow.y = mix(elbow.y, shoulder.y + dy * amount * 0.5, reach);
      if (i === 0 && held) {
        sword.setPosition(grip.x, grip.y);
        relative.x = grip.x - player.x;
        relative.y = grip.y - player.y;
      }
    }
    const z = clasp ? weaponDepth - 0.24 : depth + (rear ? -0.2 : 0.2);
    drawArm(
      i,
      shoulder,
      grip,
      clasp ? rotation : Math.PI + angle,
      z,
      side,
      sign,
      false,
      elbow,
      clasp ? visibility : 0,
      extra ? weaponDepth + 0.02 : undefined,
      opening,
    );
  }
  return { art, hand, rotation, swing: rotation - Math.PI / 2, lift: 0, relative, centre };
}
