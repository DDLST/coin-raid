import type Phaser from 'phaser';
import { REGION_WIDTH, WORLD_HEIGHT } from '../Constants';
import { GATE_HALF_HEIGHT } from '../world/Navigation';

// Палитра земли и печати задаётся отдельно от камня, который останется после победы.
export const themes = [
  {
    kind: 'thorn',
    dark: '#131027',
    earth: '#464062',
    stone: '#575464',
    rim: '#aba39b',
    light: '#93f6db',
  },
  {
    kind: 'bone',
    dark: '#201326',
    earth: '#685348',
    stone: '#655347',
    rim: '#ffe6a9',
    light: '#ffbc4a',
  },
  {
    kind: 'moon',
    dark: '#200d1c',
    earth: '#522342',
    stone: '#52323e',
    rim: '#ce8b85',
    light: '#ff3851',
  },
  {
    kind: 'lava',
    dark: '#1e0b13',
    earth: '#70332a',
    stone: '#49343a',
    rim: '#be6552',
    light: '#ff711e',
  },
  {
    kind: 'frost',
    dark: '#06112a',
    earth: '#274562',
    stone: '#345786',
    rim: '#beecff',
    light: '#70eaff',
  },
  {
    kind: 'bone',
    dark: '#081920',
    earth: '#344545',
    stone: '#48484c',
    rim: '#e7d8b5',
    light: '#78ffc0',
  },
  {
    kind: 'storm',
    dark: '#100d31',
    earth: '#343563',
    stone: '#45436e',
    rim: '#a5b0fc',
    light: '#9987ff',
  },
  {
    kind: 'dragon',
    dark: '#1e092a',
    earth: '#492053',
    stone: '#49334c',
    rim: '#e9a951',
    light: '#f376fe',
  },
] as const;
type Theme = (typeof themes)[number];
type C = CanvasRenderingContext2D;
type Sprite = Phaser.GameObjects.Image;
export type Gates = { west: Sprite; east: Sprite };
const mid = WORLD_HEIGHT / 2;
const gap = GATE_HALF_HEIGHT + 40;

function gem(c: C, x: number, y: number, size: number, t: Theme) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.shadowColor = t.light;
  c.shadowBlur = 10;
  c.fillStyle = t.light;
  c.fill(new Path2D('M0 -1 L.58 0 0 1 -.58 0Z'));
  c.shadowBlur = 0;
  c.fillStyle = '#fff9dc';
  c.fill(new Path2D('M0 -1 L0 .24 -.58 0Z'));
  c.fillStyle = '#130c246b';
  c.fill(new Path2D('M0 .24 L.58 0 0 1Z'));
  c.restore();
}

function skull(c: C, t: Theme) {
  const bone = c.createRadialGradient(-4, -6, 2, 0, 0, 15);
  bone.addColorStop(0, '#fff4d8');
  bone.addColorStop(0.6, t.rim);
  bone.addColorStop(1, '#796558');
  c.fillStyle = bone;
  c.strokeStyle = '#1a1216';
  c.lineWidth = 1.6;
  const crown = new Path2D('M-6 10 L-7 6 Q-14 4 -11 -2 C-13 -18 12 -18 11 -2 Q14 4 7 6 L6 10Z');
  c.fill(crown);
  c.stroke(crown);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    c.fillStyle = '#160f1c';
    c.fill(new Path2D('M2 0 L9 -3 Q9 5 4 4 Q2 3 2 0'));
    c.fillStyle = t.light;
    c.fillRect(4, 1, 2, 1);
    c.fillStyle = '#3a2626';
    c.fillRect(2, 7, 1, 3);
    c.fillRect(5, 6, 1, 4);
    c.restore();
  }
  c.fillStyle = '#392728';
  c.fill(new Path2D('M0 2 L2 6 -2 6Z'));
}

function motif(c: C, t: Theme, n: number) {
  c.save();
  c.lineJoin = 'round';
  c.lineWidth = 2;
  c.strokeStyle = t.dark;
  if (t.kind === 'bone') {
    if (n % 2) skull(c, t);
    else
      for (const s of [-1, 1]) {
        c.save();
        c.rotate(s * 0.52);
        c.fillStyle = t.rim;
        const b = new Path2D('M-2 -10 Q-7 -17 0 -16 Q7 -17 2 -10 L2 10 Q7 17 0 16 Q-7 17 -2 10Z');
        c.stroke(b);
        c.fill(b);
        c.restore();
      }
  } else if (t.kind === 'lava' || t.kind === 'storm') {
    const crack = new Path2D(
      n % 2
        ? 'M-12 -18 L3 -8 -4 1 12 10 3 19 M-4 1 L-16 6'
        : 'M3 -18 L-6 -7 6 0 -1 6 9 18 M6 0 L16 -6',
    );
    c.shadowBlur = 8;
    c.shadowColor = t.light;
    c.strokeStyle = t.light;
    c.lineWidth = 3;
    c.stroke(crack);
    c.lineWidth = 1;
    c.strokeStyle = '#fff6ac';
    c.stroke(crack);
  } else if (t.kind === 'frost') {
    for (const a of [-0.68, 0.65, 0]) {
      c.save();
      c.rotate(a);
      c.translate(0, -4);
      gem(c, 0, 0, a === 0 ? 17 : 11, t);
      c.restore();
    }
  } else if (t.kind === 'moon') {
    c.fillStyle = t.light;
    c.shadowColor = t.light;
    c.shadowBlur = 6;
    c.fill(new Path2D('M5 -11 A11 11 0 1 0 5 11 Q-7 0 5 -11'));
    gem(c, 5, 0, 5, t);
  } else {
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      const horn = new Path2D(
        t.kind === 'dragon'
          ? 'M1 9 L8 0 16 -11 14 3 10 1 11 9Z'
          : 'M0 12 Q14 1 12 -17 L7 -7 3 -11 5 -2 0 4Z',
      );
      c.fillStyle = t.rim;
      c.stroke(horn);
      c.fill(horn);
      c.restore();
    }
    if (n % 3 === 0) skull(c, t);
    else gem(c, 0, -1, 8, t);
  }
  c.restore();
}

// Плашки камня, швы, сколы и обвязка рисуются один раз при входе в соседнюю деревню.
function masonry(c: C, t: Theme, extent: number, portal: boolean) {
  c.save();
  c.translate(54, extent / 2);
  const half = extent / 2;
  for (const side of [-1, 1]) {
    c.save();
    c.scale(1, side);
    const start = portal ? gap : 0;
    const shadow = c.createLinearGradient(-52, 0, 52, 0);
    for (const [x, col] of [
      [0, '#03040900'],
      [0.33, '#030209bd'],
      [0.68, '#030209ea'],
      [1, '#03040900'],
    ] as const)
      shadow.addColorStop(x, col);
    c.fillStyle = shadow;
    c.fillRect(-52, start, 104, half - start);
    c.fillStyle = '#130f19';
    c.fillRect(-20, start, 40, half - start);
    for (let n = 0, y = start; y < half; y += 36, n++) {
      const dx = Math.sin(n * 13) * 2,
        h = Math.min(36, half - y);
      c.save();
      c.translate(dx, y);
      const slab = new Path2D('M-20 5 L-15 0 H13 L19 4 V31 L13 36 H-16 L-21 32Z');
      const bevel = c.createLinearGradient(-20, 0, 20, 0);
      for (const [x, col] of [
        [0, t.dark],
        [0.12, t.stone],
        [0.16, t.rim],
        [0.22, t.stone],
        [0.62, t.stone],
        [0.82, t.dark],
        [0.9, t.stone],
        [1, t.dark],
      ] as const)
        bevel.addColorStop(x, col);
      c.scale(1, h / 36);
      c.fillStyle = bevel;
      c.strokeStyle = '#0b0912';
      c.lineWidth = 2;
      c.fill(slab);
      c.stroke(slab);
      c.fillStyle = '#fff7cd40';
      c.fillRect(-14, 2, 25, 1);
      for (let i = 0; i < 32; i++) {
        c.fillStyle = i % 2 ? '#09091445' : '#fff8bd30';
        c.fillRect(
          14 * Math.sin(n * 31 + i * 27),
          16 + 14 * Math.cos(n * 18 + i * 7),
          1 + (i % 3),
          1,
        );
      }
      c.translate(0, 18);
      c.scale(1, side);
      motif(c, t, n);
      c.restore();
    }
    c.restore();
  }
  if (portal) {
    // Кладка порога скрывает стык земли посёлка и биома между башнями.
    const walk = c.createLinearGradient(-54, 0, 54, 0);
    walk.addColorStop(0, t.dark + '00');
    walk.addColorStop(0.42, t.dark);
    walk.addColorStop(0.58, t.dark);
    walk.addColorStop(1, t.dark + '00');
    c.fillStyle = walk;
    c.fillRect(-54, -gap, 108, gap * 2);
    for (let n = -7; n <= 7; n++) {
      c.save();
      c.translate(0, n * 16);
      for (let k = -2; k <= 2; k++) {
        const x = k * 21 - 10 + (n % 2) * 6;
        c.globalAlpha = 1 - Math.abs(k) * 0.36;
        c.fillStyle = t.stone;
        c.fillRect(x, -7, 20, 14);
        c.fillStyle = t.rim;
        c.fillRect(x, -7, 20, 1);
        c.fillStyle = '#120d21aa';
        c.fillRect(x, 5, 20, 2);
      }
      c.restore();
    }
    for (const side of [-1, 1]) {
      c.save();
      c.translate(0, side * (gap + 12));
      for (let r = 40; r >= 13; r -= 5) {
        c.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = ((i + 0.5) * Math.PI) / 4;
          c.lineTo(r * Math.cos(a), r * Math.sin(a));
        }
        c.closePath();
        c.fillStyle = r % 10 === 0 ? t.dark : t.stone;
        c.fill();
        c.strokeStyle = r === 35 || r === 20 ? t.rim : '#100e16';
        c.lineWidth = 1.5;
        c.stroke();
      }
      c.fillStyle = t.dark;
      c.beginPath();
      c.arc(0, 0, 19, 0, Math.PI * 2);
      c.fill();
      c.save();
      c.scale(1.25, 1.25);
      motif(c, t, 3);
      c.restore();
      for (const s of [-1, 1]) {
        gem(c, 27 * s, 0, 5, t);
        gem(c, 0, 27 * s, 5, t);
      }
      // Огонь на парных пилонах указывает границы прохода.
      c.translate(0, -side * 40);
      c.shadowColor = t.light;
      c.shadowBlur = 16;
      c.fillStyle = t.light;
      c.beginPath();
      c.arc(0, 0, 6, 0, 7);
      c.fill();
      c.fillStyle = '#fff8db';
      c.beginPath();
      c.arc(0, 0, 3, 0, 7);
      c.fill();
      c.restore();
    }
  }
  c.restore();
}

function grille(c: C, t: Theme) {
  c.save();
  c.translate(54, gap);
  const glow = c.createLinearGradient(-38, 0, 38, 0);
  glow.addColorStop(0, t.light + '00');
  glow.addColorStop(0.5, t.light + 'a6');
  glow.addColorStop(1, t.light + '00');
  c.fillStyle = glow;
  c.fillRect(-38, -gap, 76, 2 * gap);
  for (let n = -2; n <= 2; n++) {
    c.fillStyle = '#140f1a';
    c.fillRect(n * 7 - 3, -gap, 6, 2 * gap);
    c.fillStyle = t.rim;
    c.fillRect(n * 7 - 2, -gap, 1.25, 2 * gap);
  }
  for (let i = -3; i <= 3; i++) {
    c.fillStyle = t.dark;
    c.fillRect(-18, i * 33 - 5, 36, 10);
    c.fillStyle = t.rim;
    c.fillRect(-18, i * 33 - 4, 36, 2);
    gem(c, 0, i * 33, 5, t);
  }
  c.rotate(Math.PI / 4);
  c.fillStyle = t.dark;
  c.fillRect(-21, -21, 42, 42);
  c.strokeStyle = t.rim;
  c.lineWidth = 2;
  c.strokeRect(-20, -20, 40, 40);
  c.strokeStyle = t.light;
  c.strokeRect(-16, -16, 32, 32);
  c.rotate(-Math.PI / 4);
  gem(c, 0, 0, 15, t);
  c.restore();
}

export function buildRamparts(scene: Phaser.Scene, start: number, index: number): Gates {
  const theme = themes[index];
  const texture = (part: string, height: number, paint: (c: C) => void) => {
    const key = 'rampart-' + part + index;
    if (!scene.textures.exists(key)) {
      const canvas = scene.textures.createCanvas(key, 108, height)!;
      paint(canvas.getContext());
      canvas.refresh();
    }
    return key;
  };
  const wall = texture('side', WORLD_HEIGHT, (c) => masonry(c, theme, WORLD_HEIGHT, true));
  const edge = texture('edge', REGION_WIDTH, (c) => masonry(c, theme, REGION_WIDTH, false));
  const seal = texture('seal', gap * 2, (c) => grille(c, theme));
  for (const y of [12, WORLD_HEIGHT - 10])
    scene.add
      .image(start + REGION_WIDTH / 2, y, edge)
      .setRotation(Math.PI / 2)
      .setDepth(17);
  const gate = (x: number) => {
    scene.add.image(x, mid, wall).setDepth(18);
    return scene.add.image(x, mid, seal).setDepth(18.5);
  };
  return { west: gate(start), east: gate(start + REGION_WIDTH) };
}

export function updateGates(
  g: Gates,
  westClosed: boolean,
  eastClosed: boolean,
  inside: boolean,
): void {
  g.west.setVisible(!inside && westClosed);
  g.east.setVisible(!inside && eastClosed);
}
