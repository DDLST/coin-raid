import type Phaser from 'phaser';
import type { ArmorId } from '../../progression/PlayerProgression';
import type { View } from './RunCycle';

// All pieces share one drawing grid in the fox's local coordinates.
// Draw from the full resolution shop painting, without its sleeves or hood.
export const armatureScale = 2.5,
  width = 40,
  height = 44,
  collarY = 34;
type Rect = [number, number, number, number];
const layouts: Record<
  ArmorId,
  { upper: Rect; waist: Rect; hip: Rect; lining: string; edge: string }
> = {
  travel: {
    upper: [124, 182, 13, 18],
    waist: [115, 175, 69, 34],
    hip: [71, 179, 57, 58],
    lining: '#422316',
    edge: '#b87c45',
  },
  iron: {
    upper: [99, 46, 103, 142],
    waist: [79, 176, 119, 44],
    hip: [63, 181, 148, 65],
    lining: '#27324b',
    edge: '#dda654',
  },
  ranger: {
    upper: [85, 63, 107, 126],
    waist: [85, 172, 113, 38],
    hip: [59, 181, 150, 63],
    lining: '#433321',
    edge: '#c19860',
  },
  robe: {
    upper: [89, 55, 102, 105],
    waist: [94, 144, 98, 37],
    hip: [77, 169, 136, 74],
    lining: '#362054',
    edge: '#e6b364',
  },
};

export function armorLayers(scene: Phaser.Scene, id: ArmorId, view: View) {
  const key = 'armor-' + id + '-' + view;
  if (scene.textures.exists(key + '-belt')) return key;
  const art = scene.textures.get('gear-' + id).getSourceImage() as HTMLImageElement;
  const spec = layouts[id];
  const side = view === 'side',
    rear = view === 'back';
  const mage = id === 'robe';
  const plate = id === 'iron';
  const front = side ? 2 : 0;
  const surface = (suffix: string, d: string, draw: (c: CanvasRenderingContext2D) => void) => {
    const canvas = scene.textures.createCanvas(
      key + suffix,
      width * armatureScale,
      height * armatureScale,
    )!;
    const c = canvas.getContext();
    c.scale(armatureScale, armatureScale);
    c.translate(width / 2, collarY);
    c.imageSmoothingQuality = 'high';
    const shape = new Path2D(d);
    c.save();
    c.clip(shape);
    c.fillStyle = spec.lining;
    c.fillRect(-20, -34, 40, 44);
    draw(c);
    const shade = c.createLinearGradient(-14 + front, 0, 14 + front, 0);
    shade.addColorStop(0, '#100f15c9');
    shade.addColorStop(0.3, '#10091312');
    shade.addColorStop(0.57, '#ffe5c116');
    shade.addColorStop(0.8, '#27152014');
    shade.addColorStop(1, '#170e1eb3');
    c.fillStyle = shade;
    c.fillRect(-20, -34, 40, 44);
    c.restore();
    c.lineJoin = 'round';
    c.lineWidth = 0.65;
    c.strokeStyle = '#1b111397';
    c.stroke(shape);
    c.save();
    c.clip(shape);
    c.translate(0.06, 0.55);
    c.lineWidth = 0.42;
    c.strokeStyle = spec.edge + '79';
    c.stroke(shape);
    c.restore();
    canvas.refresh();
  };

  if (id === 'travel') {
    const buckle = side
      ? 'M-9 -14.3Q4 -12 11.5 -13.9Q12 -10 11.5 -8.3Q3 -7 -10 -9.4Z'
      : rear
        ? 'M-10 -16.6Q2 -15 10 -16.6L11 -12Q0 -9 -11 -12Z'
        : 'M-10.4 -14.5Q1 -12 10.5 -14L11 -9.3Q.5 -6.6 -11 -9.3Z';
    surface('-belt', buckle, (c) => {
      if (rear) {
        for (const sign of [-1, 1]) {
          c.save();
          c.scale(sign, 1);
          c.drawImage(art, ...spec.upper, -0.5, -17, 12, 7);
          c.restore();
        }
      } else {
        const cut: Rect = side ? [106, 175, 61, 34] : spec.waist;
        c.drawImage(art, ...cut, -11, -14, 24, 7);
      }
    });
    surface('-left', 'M-12 -9L-10 -12Q-6 -12 -3 -11L-5 -3Q-8 -2 -13 -5Z', (c) => {
      c.drawImage(art, ...spec.hip, -13, -12, 10, 10);
    });
    return key;
  }
  const breast = side
    ? 'M-10 -27Q-8 -32 -1 -31Q4 -29 11 -24Q14 -18 11 -15L11 -9Q3 -7 -9 -9L-10 -19Z'
    : rear
      ? 'M-15 -26Q-15 -32 -9 -32Q-2 -29 9 -31L14 -26L11 -20L10 -10Q1 -7 -10 -10L-11 -20Z'
      : 'M-13 -25L-10 -29Q-3 -24 1 -23Q6 -24 11 -29L13 -25L12 -18Q10 -15 10 -9Q0 -7 -10 -9L-11 -17Z';
  surface('-chest', breast, (c) => {
    const [sx, sy, sw, sh] = spec.upper;
    if (rear) {
      for (const sign of [-1, 1]) {
        c.save();
        c.scale(sign, 1);
        c.drawImage(art, sx, sy + 20, sw * 0.45, sh - 20, -0.5, -32, 15, 25);
        c.restore();
      }
      c.fillStyle = spec.lining + '6d';
      c.fillRect(-15, -32, 30, 26);
      c.strokeStyle = spec.edge;
      c.lineWidth = 0.54;
      c.stroke(new Path2D('M-12 -28Q-9 -24 0 -22Q9 -24 12 -28M-11 -18Q-3 -14 0 -15Q6 -15 11 -18'));
      c.fillStyle = spec.edge;
      c.fill(new Path2D('M-2 -22L0 -24L2 -22L0 -19Z'));
      c.fillStyle = spec.lining;
      c.fill(new Path2D('M-.95 -22L0 -23L.95 -22L0 -20.5Z'));
    } else {
      const w = side ? 27 : 29;
      const offset = side ? 9 : 0;
      c.drawImage(
        art,
        sx - offset,
        sy,
        sw - offset,
        sh,
        side ? -12 : -14.5,
        side ? -29.5 : -27.5,
        w,
        side ? 20 : 19,
      );
    }
    // The dark transition under each shoulder meets a curved rim. A
    // broader contact shadow stays hidden beneath the moving pauldron.
    for (const x of side ? [-7] : [-13, 13]) {
      const shade = c.createRadialGradient(x, -24, 2, x, -24, 10);
      shade.addColorStop(0, '#160d16b5');
      shade.addColorStop(0.64, '#1a101643');
      shade.addColorStop(1, '#21141900');
      c.fillStyle = shade;
      c.fillRect(-16, -33, 32, 27);
    }
    // Reflected light on the ribs, cast shadow beneath the scarf.
    const shade = c.createLinearGradient(0, rear ? -30 : -27, 0, -9);
    shade.addColorStop(0, '#0c0c15c9');
    shade.addColorStop(0.36, '#14091500');
    shade.addColorStop(0.75, '#150f1510');
    shade.addColorStop(1, '#130a12c9');
    c.fillStyle = shade;
    c.fillRect(-16, -33, 32, 27);
  });

  for (const sign of [-1, 1]) {
    const hem = mage ? 6 : plate ? 1.5 : 1;
    const edge = side ? 13.4 : 15.3;
    surface(
      sign < 0 ? '-left' : '-right',
      sign < 0
        ? `M-10.5 -13L1.5 -12L.5 ${hem - 4.7}Q-4 ${hem - 1} -9 ${hem}Q-11 ${hem - 1.8} -${edge} ${hem - 1.4}Q-14 -6 -10.5 -13Z`
        : `M10 -13L-1.4 -12L-.8 ${hem - 4.7}Q5 ${hem - 1} 9 ${hem}Q12 ${hem - 1.8} ${edge} ${hem - 1}Q14 -6 10 -13Z`,
      (c) => {
        const [sx, sy, sw, sh] = spec.hip;
        if (rear) c.scale(-1, 1);
        if (plate && sign * (rear ? -1 : 1) > 0) c.scale(-1, 1);
        c.drawImage(art, sx, sy, sw, sh, -15, -13, 30, hem + 13);
        const low = c.createLinearGradient(0, -12, 0, hem);
        low.addColorStop(0, '#100910c7');
        low.addColorStop(0.42, '#10091018');
        low.addColorStop(1, '#16091848');
        c.fillStyle = low;
        c.fillRect(-17, -14, 34, hem + 16);
      },
    );
  }

  const belt = side
    ? 'M-10 -13.5Q-1 -12 11 -14.4L11.5 -9.7Q2 -7 -10 -9.6Z'
    : 'M-11 -14Q0 -12 11 -14L12 -10Q0 -7 -12 -10Z';
  surface('-belt', belt, (c) => {
    const [sx, sy, sw, sh] = spec.waist;
    if (rear) {
      for (const sign of [-1, 1]) {
        c.save();
        c.scale(sign, 1);
        c.drawImage(art, sx + 9, sy, sw * 0.39, sh, -0.5, -15, 13, 8);
        c.restore();
      }
    } else {
      c.drawImage(art, sx, sy, sw - (side ? 18 : 0), sh, -12, side ? -15 : -14.6, 25, 7);
    }
  });
  return key;
}
