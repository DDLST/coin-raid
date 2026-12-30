import type { Point } from '../world/Navigation';
import type { BossStrike } from './BossPatterns';

// All times are in simulation seconds, independent of attack tempo and frame rate.
export const LEGENDS = [
  {
    name: 'Суд клинков',
    openingName: 'Клятва стали',
    beat: 1.56,
    warning: 1.04,
    color: 0xffb75b,
    sigil: 'fx-slash',
  },
  {
    name: 'Восстание могил',
    openingName: 'Зов из глубин',
    beat: 1.49,
    warning: 1.02,
    color: 0xe6b778,
    sigil: 'shot-bone',
  },
  {
    name: 'Сумеречный ореол',
    openingName: 'Лунная завеса',
    beat: 1.65,
    warning: 0.95,
    color: 0xcda2ff,
    sigil: 'shot-bat',
  },
  {
    name: 'Погребальный костёр',
    openingName: 'Пепельный круг',
    beat: 1.38,
    warning: 0.94,
    color: 0xffbf62,
    sigil: 'shot-fire',
  },
  {
    name: 'Полярный разлом',
    openingName: 'Трещины во льду',
    beat: 1.32,
    warning: 0.92,
    color: 0x72eeff,
    sigil: 'shot-ice',
  },
  {
    name: 'Хор забытых душ',
    openingName: 'Шёпот теней',
    beat: 1.27,
    warning: 0.9,
    color: 0xc798ff,
    sigil: 'shot-shadow',
  },
  {
    name: 'Гнев небес',
    openingName: 'Раскаты грома',
    beat: 1.17,
    warning: 0.86,
    color: 0x96bcff,
    sigil: 'shot-spirit',
  },
  {
    name: 'Небо в огне',
    openingName: 'Огненный взлёт',
    beat: 1.08,
    warning: 0.84,
    color: 0xffad54,
    sigil: 'fx-meteor',
  },
] as const;

export type Cast = Point & { wave: number };
export const openingHealthRatio = 0.8;
export const legendDuration = { opening: 30, final: 40 } as const;
export type LegendStage = keyof typeof legendDuration;
export type Legend = {
  stage: LegendStage;
  elapsed: number;
  wave: number;
  casts: Cast[];
  tookDamage: boolean;
};
export const firstCast = 0.6;
export const impactLifetime = 0.42;
// Leave time for the last impact to fade before the ward drops.
export const lastImpact = (stage: LegendStage) => legendDuration[stage] - impactLifetime - 0.06;
export const castTime = (region: number, wave: number) => firstCast + wave * LEGENDS[region].beat;

// Each salvo locks the hero's position ONCE. The shape used for the telegraph
// is also used on impact. All gaps between parallel blades fit a 32 px body.
export function legendaryPattern(region: number, target: Cast, stage: LegendStage): BossStrike[] {
  const { wave, x, y } = target;
  const { sigil } = LEGENDS[region];
  const turn = wave % 2 ? -1 : 1;
  const q = Math.PI / 2;
  const out: BossStrike[] = [];
  const add = (
    px: number,
    py: number,
    radius: number,
    delay: number,
    visual: string = sigil,
    inner = 0,
  ) => {
    const s: BossStrike = {
      x: px,
      y: py,
      shape: inner ? 'ring' : 'mark',
      radius,
      inner,
      angle: 0,
      length: 0,
      width: 0,
      delay,
      visual,
      physical: false,
      scale: 0.8,
    };
    out.push(s);
    return s;
  };
  const cut = (
    a: number,
    offset: number,
    width: number,
    delay: number,
    visual: string = sigil,
    length = 1420,
  ) => {
    const strike = add(
      x - Math.sin(a) * offset,
      y + Math.cos(a) * offset,
      length / 2,
      delay,
      visual,
    );
    Object.assign(strike, { shape: 'line', angle: a, length, width });
  };
  const orbit = (a: number, r: number, size: number, delay: number, visual: string = sigil) =>
    add(x + Math.cos(a) * r, y + Math.sin(a) * r, size, delay, visual);
  switch (region) {
    case 0: {
      // Salvos of swords: straight, crosswise, then diagonal.
      const a = [0, q, q / 2, -q / 2][wave % 4];
      for (let n = -3; n <= 3; n++) cut(a, n * 162, 34, (n * turn + 3) * 0.072);
      break;
    }
    case 1: {
      // Two banks of graves rise from opposite ends of a broken causeway.
      const a = wave % 2 ? q : 0;
      for (let n = -4; n <= 4; n++) {
        const d = (4 - Math.abs(n)) * 0.12;
        orbit(a, n * 119, 49, d);
        const cross = (n % 2 === 0 ? 1 : -1) * 151 * turn;
        add(
          x + Math.cos(a) * n * 119 - Math.sin(a) * cross,
          y + Math.sin(a) * n * 119 + Math.cos(a) * cross,
          42,
          d + 0.09,
        );
      }
      break;
    }
    case 2: // The moon closes in, then the core collapses.
      add(x, y, 296, 0, sigil, 244);
      add(x, y, 162, 0.24, sigil, 110);
      add(x, y, 58, 0.54);
      for (let i = 0; i < 4; i++) orbit(wave * 0.71 + i * q, 395, 56, i * 0.11);
      break;
    case 3: // Counter-rotating pyres, leaving space between the arms.
      add(x, y, 58, 0, 'shot-violet');
      for (let n = 0; n < 6; n++)
        for (const side of [0, Math.PI])
          orbit(side + wave * 0.91 + turn * n * 0.39, 112 + n * 67, 43, 0.085 * n + 0.08);
      break;
    case 4: // A corridor alternates between vertical and horizontal ice walls.
      for (let n = -5; n <= 5; n++) {
        if (n === turn || n === -3 * turn) continue;
        cut(wave % 2 ? 0 : q, n * 106, 31, (5 + n * turn) * 0.041);
      }
      if (wave % 3 === 2) cut(wave % 2 ? q : 0, 0, 28, 0.48);
      break;
    case 5: // Moving spokes with a sliding break on the far side.
      for (let n = 0; n < 3; n++) {
        const a = wave * 0.68 + (n * Math.PI) / 3;
        cut(a, n === 0 ? 0 : turn * 193, 38, n * 0.19);
      }
      for (let n = 0; n < 6; n++) orbit((n * Math.PI) / 3 - wave * 0.57, 313, 46, n * 0.088);
      break;
    case 6: {
      // Staggered thunderclaps along two diagonals.
      const a = wave % 2 ? q / 2 : 0;
      for (let n = -3; n <= 3; n++) {
        orbit(a, n * 139, 52, Math.abs(n) * 0.08);
        if (n) orbit(a + q, n * 139, 48, 0.46 - Math.abs(n) * 0.08);
      }
      if (wave % 3 === 2) cut(a + (turn * q) / 2, 0, 34, 0.48);
      break;
    }
    case 7: {
      // Firestorms pass across the arena, interrupted by a breath attack.
      const a = wave * 0.86;
      if (wave % 3 === 2) {
        for (let n = -2; n <= 2; n++)
          cut(a + 0.04 * n, n * 156, 49, (2 + n * turn) * 0.1, 'shot-fire');
      } else {
        add(x, y, 63, 0);
        for (let n = 0; n < 6; n++) {
          orbit(a + (n * Math.PI) / 3, 182, 50, 0.12 + 0.052 * n);
          orbit(a + ((n + 0.5) * Math.PI) / 3, 382, 57, 0.23 + 0.052 * n);
        }
      }
      break;
    }
  }
  // The opening salvo advances from a different bearing. Apply the same
  // rigid turn to every line and mark so the escape lanes stay intact.
  if (stage === 'opening') {
    const heading = (region % 2 ? -1 : 1) * (q / 3 + Math.sin(wave * 0.67) * 0.24);
    const c = Math.cos(heading),
      s = Math.sin(heading);
    for (const stroke of out) {
      const dx = stroke.x - x,
        dy = stroke.y - y;
      stroke.x = x + dx * c - dy * s;
      stroke.y = y + dx * s + dy * c;
      if (stroke.shape === 'line') stroke.angle += heading;
    }
  }
  return out;
}
