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
  const offset = w.style === 'spear' ? 0.36 : w.style === 'staff' ? 0.17 : 0.66;
  const rest = -Math.PI / 2 + side * offset;
  const aim = nearestAngle(face, rest);
  const progress = ease(time / duration);
  const wind = ease(time / Math.max(0.001, windup));
  const recovery = ease((time - activeEnd) / Math.max(0.001, duration - activeEnd));
  const travel = Math.min(1, Math.max(0, (time - windup) / Math.max(0.001, activeEnd - windup)));
  const power = Math.sin(Math.PI * progress);
  const ready = wind * (1 - recovery);
  const thrust = w.style === 'spear' || motion.skill === 'sword_lunge';
  const casting = w.style === 'staff' && time >= 0;
  const guard = ease(motion.brace ?? 0);
  const pulses = motion.pulses ?? 1;
  let angle = rest;
  let lean = side * power * (w.style === 'axe' ? 6 : thrust ? 4 : combo === 1 ? -3 : 4);
  let extension = 0;
  if (guard) {
    angle = rest + (nearestAngle(aim - side * 1.13, rest) - rest) * guard;
    lean = -side * 2.7 * guard;
  } else if (time >= 0) {
    let from = aim - side * (arc + 0.34),
      to = aim + side * arc;
    let swing = ease(travel);
    if (thrust) {
      from = to = aim + (w.style === 'spear' ? [0, 0.1, -0.1][combo] : 0);
      extension = -3.6 * ready + Math.sin(swing * Math.PI) * (combo === 2 || heavy ? 16 : 13);
    } else if (casting) {
      from = to = aim + side * [-0.35, 0.3, -0.1][combo];
      extension = power * (combo === 2 ? 7 : 4);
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
      extension = 4 * power;
    }
    const start = nearestAngle(from, rest);
    const strike = start + (to - from) * swing;
    angle =
      time < windup
        ? rest + (start - rest) * wind
        : strike + (nearestAngle(rest, strike) - strike) * recovery;
    if (casting) angle += side * Math.sin(Math.PI * travel) * 0.16;
  }
  const twoHanded = w.style === 'spear' || w.style === 'axe';
  const assist = twoHanded ? 1 : w.style === 'sword' ? Math.max(guard, combo === 2 ? ready : 0) : 0;
  const reach = guard ? 0.8 * guard : power;
  const handX =
    side * (motion.profile ? 12.4 : 15.5) -
    side * assist * (motion.profile ? 1.3 : 8.5) +
    Math.cos(face) * extension +
    Math.cos(angle) * reach * 3;
  const handY =
    -10.8 -
    2.6 * assist +
    Math.sin(face) * extension * 0.63 +
    Math.sin(angle) * reach * 3 -
    3 * guard;
  return {
    handX,
    handY,
    otherX: -side * 10 + Math.cos(face) * power * 8,
    otherY: -13 + Math.sin(face) * power * 7,
    otherAngle: face + Math.PI / 2,
    angle,
    rotation: angle + Math.PI / 2,
    lean,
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
