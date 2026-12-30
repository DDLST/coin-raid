import { FOREARM_LENGTH, UPPER_ARM_LENGTH, WEAPONS } from '../Constants';
import { type WeaponId } from '../progression/PlayerProgression';
import { type SkillId } from '../progression/Skills';

const ease = (n: number) => {
  const t = Math.max(0, Math.min(1, n));
  return t * t * (3 - 2 * t);
};
const nearestAngle = (angle: number, reference: number) =>
  reference + Math.atan2(Math.sin(angle - reference), Math.cos(angle - reference));
// Each painting has its own measured hilt pivot. The hand always coincides with it.

export const weaponTexture = (id: WeaponId) => `held-${id}`;
export type WeaponMotion = {
  combo?: number;
  skill?: SkillId | null;
  brace?: number;
  pulses?: number;
  side?: number;
  profile?: boolean;
};

export function weaponPose(
  id: WeaponId,
  face: number,
  time: number,
  windup: number,
  activeEnd: number,
  duration: number,
  arc: number,
  heavy = false,
  motion: WeaponMotion = {},
) {
  const w = WEAPONS.find((w) => w.id === id)!;
  const side = motion.side ?? (Math.cos(face) < 0 ? -1 : 1);
  const combo = motion.combo ?? 0;
  // Give broad blades and staff heads clearance from the muzzle in profile.
  // The strike still follows the original aim, timing and arc.
  const offset = motion.profile
    ? { spear: 0.765, staff: 0.785, sword: 0.79, axe: 0.88, dawnblade: 1.215, runicstaff: 0.805 }[
        id
      ]
    : w.style === 'spear'
      ? 0.36
      : w.style === 'staff'
        ? 0.17
        : 0.66;
  const rest = -Math.PI / 2 + side * offset;
  const aim = nearestAngle(face, rest);
  const wind = ease(time / Math.max(0.001, windup));
  const recovery = ease((time - activeEnd) / Math.max(0.001, duration - activeEnd));
  const travel = Math.min(1, Math.max(0, (time - windup) / Math.max(0.001, activeEnd - windup)));
  const ready = wind * (1 - recovery);
  const thrust = w.style === 'spear' || motion.skill === 'sword_lunge';
  const casting = w.style === 'staff' && time >= 0;
  const guard = ease(motion.brace ?? 0);
  const pulses = motion.pulses ?? 1;
  let angle = rest;
  // Express the wrist path in the direction of the blow and its transverse
  // axis. The blade keeps the original strike angles, even on a return cut.
  const fx = Math.cos(face),
    fy = Math.sin(face);
  const charge = 4 * wind * (1 - wind);
  const settle = 4 * recovery * (1 - recovery);
  const release = ease(
    (time - windup * 0.68) / Math.max(0.001, windup * 0.32 + (activeEnd - windup) * 0.52),
  );
  let drive = 0,
    cross = 0,
    lift = 0,
    lean = 0;
  let swing = ease(travel);
  if (guard) {
    angle = rest + (nearestAngle(aim - side * 1.13, rest) - rest) * guard;
    lean = -2.7 * guard;
  } else if (time >= 0) {
    let from = aim - side * (arc + 0.34),
      to = aim + side * arc;
    if (thrust) {
      from = to = aim + (w.style === 'spear' ? [0, 0.1, -0.1][combo] : 0);
    } else if (casting) {
      from = to = aim + side * [-0.35, 0.3, -0.1][combo];
    } else if (w.style === 'axe') {
      const cleave = combo === 1 || motion.skill === 'axe_cleave' || motion.skill === 'axe_fault';
      from = aim - side * (cleave ? 1.8 : 1.55);
      to = aim + side * (heavy ? Math.PI * 2 : cleave ? 0.42 : arc);
    } else if (pulses > 1) {
      // One uninterrupted curve across all pulses, including recovery
      // from the actual end of an even-numbered series.
      from = aim - side * arc;
      to = aim + side * arc;
      swing = 0.5 - 0.5 * Math.cos(Math.PI * travel * pulses);
    } else if (combo === 1) {
      from = aim + side * arc;
      to = aim - side * arc;
    } else if (combo === 2) {
      from = aim - side * 1.65;
      to = aim + side * 0.55;
    }
    const start = nearestAngle(from, rest);
    const strike = start + (to - from) * swing;
    angle =
      time < windup
        ? rest + (start - rest) * wind
        : strike + (nearestAngle(rest, strike) - strike) * recovery;
    // Separate the wind-up, contact and recovery without holding a static
    // wrist at either end. Each envelope has zero slope at its boundaries.
    if (thrust) {
      // Draw the shaft towards the ribs. Lead with the hands just before the
      // step, stay extended through contact, then drop below the outgoing path.
      const long = heavy || combo === 2 || motion.skill === 'spear_comet';
      drive = ready * (-7.5 + (long ? 16 : 14) * release) - 1.8 * settle;
      lift = ready * (3.1 - 1.4 * release) + 1.7 * charge - 1.6 * settle;
      lean = ready * (-4 + (long ? 11 : 9) * release);
      angle += side * (0.11 * charge + 0.07 * settle);
    } else if (casting) {
      // The casting hand rises, the staff follows, then the wrist recoils.
      // The off hand points out of the body silhouette before closing.
      const high = heavy || motion.skill === 'staff_star' || motion.skill === 'staff_ward';
      drive = ready * (-3.6 + (combo === 2 ? 11 : 9.5) * release - 3.8 * swing);
      lift = ready * (5.4 - 3 * release + 1.8 * swing) + (high ? 4 : 1.9) * charge - 2 * settle;
      lean = ready * (-3.5 + 8 * release - 2.5 * swing);
      // Carry the angular velocity of the casting pulse across both ends
      // of the active interval. Outside that interval taper it to rest.
      const gap = Math.max(windup - time, time - activeEnd, 0);
      const span = Math.max(0.001, Math.min(0.085, windup, duration - activeEnd));
      const carry =
        (gap * Math.max(0, 1 - gap / span) ** 2 * Math.PI) / Math.max(0.001, activeEnd - windup);
      angle +=
        side *
        (0.16 * (Math.sin(Math.PI * travel) - carry) -
          (high ? 0.32 : 0.18) * charge +
          0.1 * settle);
    } else {
      // A cut traces an oval. The wrist reaches furthest in the middle,
      // not at the end. The second cut and alternating pulses reverse it.
      const axe = w.style === 'axe';
      const reverse = !axe && combo === 1 && pulses === 1;
      const sweep = (2 * swing - 1) * (reverse ? -1 : 1);
      const arcReach = 1 - sweep * sweep;
      drive = ready * ((axe ? -4.6 : -3.3) + (axe ? 10.2 : 8.6) * arcReach + 1.6 * sweep);
      cross = ready * sweep * (axe ? 7.5 : 6.4);
      lift = ready * (motion.profile ? 3.5 : 1.1) + (axe ? 2.2 : 1.5) * charge - 1.5 * settle;
      lean = ready * ((axe ? 5.4 : 3.2) * sweep + 3.2 * arcReach);
      angle += side * (reverse ? -1 : 1) * ((axe ? 0.24 : 0.14) * charge + 0.12 * settle);
    }
  }
  const twoHanded = w.style === 'spear' || w.style === 'axe';
  const assist = twoHanded ? 1 : w.style === 'sword' ? Math.max(guard, combo === 2 ? ready : 0) : 0;
  // In a frontal cast the butt of a long staff would otherwise cover the
  // muzzle. Carry the shaft beside the cheek, then ease it back to the belt.
  const frontal = !motion.profile && fy > 0;
  if (frontal && casting) {
    lift -= 4.8 * ready;
    cross -= side * 3.5 * ready;
  } else if (frontal && w.style === 'spear') {
    lift -= 3.2 * ready;
  }
  const reach = 0.8 * guard;
  const clearance = motion.profile
    ? (id === 'dawnblade' ? 4.2 : w.style === 'staff' ? 2.6 : 1.45) * (1 - ready) * (1 - guard)
    : w.style === 'spear' && frontal
      ? 7.2 * ready
      : 0;
  const handX =
    side * clearance +
    side * (motion.profile ? 12.4 : 15.5) -
    side * assist * (motion.profile ? 1.3 : 8.5) +
    fx * drive -
    side * fy * cross +
    Math.cos(angle) * reach * 3;
  const handY =
    -10.8 +
    (motion.profile && id === 'dawnblade' ? 3.25 * (1 - ready) * (1 - guard) : 0) -
    2.6 * assist +
    fy * drive * 0.75 +
    side * fx * cross -
    lift +
    Math.sin(angle) * reach * 3 -
    3 * guard;
  return {
    handX,
    handY,
    otherX: motion.profile
      ? side * (14 + 12 * release)
      : -side * (17 + 5 * release) + fx * release * 5,
    otherY: -24 - 1.6 * charge + fy * release * 6,
    otherAngle: face + Math.PI / 2,
    angle,
    rotation: angle + Math.PI / 2,
    lean: side * lean,
    assist,
    both: assist > 0,
    casting,
    ready,
    behind: Math.sin(face) < -0.25,
  };
}

// Painted upper arm and bracer meet at the elbow; neither segment floats.

export function armElbow(
  shoulder: { x: number; y: number },
  hand: { x: number; y: number },
  bend: number,
) {
  const dx = hand.x - shoulder.x;
  const dy = hand.y - shoulder.y;
  const distance = Math.hypot(dx, dy);
  const d = Math.max(3, Math.min(UPPER_ARM_LENGTH + FOREARM_LENGTH - 0.01, distance));
  const along = (UPPER_ARM_LENGTH ** 2 - FOREARM_LENGTH ** 2 + d * d) / (2 * d);
  const height = Math.sqrt(Math.max(0, UPPER_ARM_LENGTH ** 2 - along * along));
  const ux = distance > 0.001 ? dx / distance : 0;
  const uy = distance > 0.001 ? dy / distance : 1;
  return {
    x: shoulder.x + ux * along - uy * height * bend,
    y: shoulder.y + uy * along + ux * height * bend,
  };
}
