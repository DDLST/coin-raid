import type Phaser from 'phaser';
import { HOUSE_NAMES } from '../Constants';
import { texture } from '../rendering/textures/TexturePrimitives';
import type { Role } from '../story/StoryProgress';
import type { Point } from '../world/Navigation';

const trades = {
  smith: {
    half: 74,
    offset: 0,
    enamel: '#a43e1d',
    mark: 'M-10 -7H4L9 -2L6 1H3V-1H-1V10H-5V-1H-10Z',
  },
  armorer: {
    half: 91,
    offset: 20,
    enamel: '#315980',
    mark: 'M0 -10L9 -6Q9 6 0 11Q-9 6 -9 -6ZM0 -7V7Q5 3 6 -4Z',
  },
  healer: {
    half: 96,
    offset: 11,
    enamel: '#286949',
    mark: 'M-5 -10H5V-7H3V-4C14 6 8 10 0 10S-14 6 -3 -4V-7H-5ZM-1 -7V-3L-5 2Q0 -1 5 2L1 -3V-7Z',
  },
  trader: {
    half: 64,
    offset: 17,
    enamel: '#7d305b',
    mark: 'M0 -10A10 10 0 1 0 0 10A10 10 0 1 0 0 -10ZM0 -7L5 0L0 7L-5 0Z',
  },
} as const;

/** Один мягкий источник света для горна и блика на латуни. */
export function warmLight(scene: Phaser.Scene, x: number, y: number) {
  const key = 'shop-light';
  texture(scene, key, (c) => {
    const light = c.createRadialGradient(32, 32, 1, 32, 32, 32);
    light.addColorStop(0, '#fffacc');
    light.addColorStop(0.21, '#ffcc69ba');
    light.addColorStop(0.54, '#ff8d343d');
    light.addColorStop(1, '#ee5c1600');
    c.fillStyle = light;
    c.fillRect(0, 0, 64, 64);
  });
  return scene.add.image(x, y, key);
}

/** Доска висит под скатом крыши. У всех деревень по одной общей текстуре на ремесло. */
export function shopSign(scene: Phaser.Scene, at: Point, role: Role) {
  const { half: w, offset, enamel, mark } = trades[role];
  const key = 'shop-sign-' + role;
  if (!scene.textures.exists(key)) {
    const texture = scene.textures.createCanvas(key, 4 * (w + 6), 136)!;
    const c = texture.getContext();
    c.save();
    c.scale(2, 2);
    c.translate(w + 6, 40);
    c.lineJoin = 'round';
    const metal = c.createLinearGradient(0, -18, 0, 18);
    metal.addColorStop(0, '#ffe6a2');
    metal.addColorStop(0.32, '#bf7937');
    metal.addColorStop(0.65, '#f4c67b');
    metal.addColorStop(1, '#8d501f');

    // Крепления, звенья и заглублённые шляпки гвоздей.
    for (const x of [24 - w, w - 24]) {
      for (const y of [-33, -27, -21, -15]) {
        c.beginPath();
        c.ellipse(x, y, y === -33 ? 3.5 : 2.2, 4, 0, 0, Math.PI * 2);
        c.strokeStyle = '#22150d';
        c.lineWidth = 3.5;
        c.stroke();
        c.strokeStyle = '#e7b169';
        c.lineWidth = 1.2;
        c.stroke();
      }
    }

    const board = new Path2D(
      `M${-w} -8l8 -9H-18L0 -20L18 -17H${w - 8}l8 9v16l-8 9H18L0 20L-18 17H${8 - w}l-8 -9Z`,
    );
    const grain = c.createLinearGradient(0, -18, 0, 18);
    grain.addColorStop(0, '#98532b');
    grain.addColorStop(0.2, '#532a18');
    grain.addColorStop(0.7, '#351b14');
    grain.addColorStop(1, '#69361c');
    c.save();
    c.shadowColor = '#130805';
    c.shadowOffsetY = 6;
    c.shadowBlur = 5;
    c.lineWidth = 5.5;
    c.strokeStyle = '#210f0a';
    c.stroke(board);
    c.restore();
    c.fillStyle = grain;
    c.fill(board);
    c.lineWidth = 1.8;
    c.strokeStyle = metal;
    c.stroke(board);
    c.save();
    c.clip(board);
    for (let i = -13; i <= 14; i += 3) {
      c.strokeStyle = i % 2 ? '#eab37430' : '#1b070761';
      c.lineWidth = 0.8;
      c.stroke(new Path2D(`M${-w} ${i}q${w / 2} ${Math.sin(i) * 6} ${w} 0t${w} 0`));
    }
    c.restore();
    c.fillStyle = metal;
    c.fill(new Path2D(`M${w - 10} -6l4 6l-4 6l-4 -6Z`));

    // Эмаль и золотой знак ремесла.
    c.save();
    c.translate(20 - w, 0);
    c.beginPath();
    c.arc(0, 0, 17, 0, Math.PI * 2);
    const glaze = c.createRadialGradient(-5, -7, 1, 0, 0, 18);
    glaze.addColorStop(0, '#d79659');
    glaze.addColorStop(0.43, enamel);
    glaze.addColorStop(1, '#221716');
    c.fillStyle = glaze;
    c.fill();
    c.strokeStyle = '#210f0a';
    c.lineWidth = 5;
    c.stroke();
    c.strokeStyle = metal;
    c.lineWidth = 2.2;
    c.stroke();
    if (role === 'smith') c.rotate(0.7);
    const relief = c.createLinearGradient(0, -10, 0, 10);
    relief.addColorStop(0, '#fffbd0');
    relief.addColorStop(0.62, '#f8cd7e');
    relief.addColorStop(1, '#bd752b');
    c.fillStyle = relief;
    c.shadowColor = '#180e05';
    c.shadowOffsetY = 2;
    c.shadowBlur = 2;
    c.fill(new Path2D(mark), 'evenodd');
    c.restore();

    const title = HOUSE_NAMES[role];
    c.font = 'bold 21px Georgia, "Times New Roman", serif';
    c.textAlign = 'center';
    c.lineWidth = 2.4;
    c.strokeStyle = '#25130d';
    c.strokeText(title, 12, 6, w * 2 - 62);
    c.fillStyle = '#ffedbd';
    c.fillText(title, 12, 6, w * 2 - 62);
    c.restore();
    texture.refresh();
  }
  const label = scene.add
    .image(at.x, at.y + offset - 6, key)
    .setScale(0.5)
    .setDepth(12);
  const glint = warmLight(scene, at.x + w - 10, at.y + offset)
    .setDisplaySize(30, 38)
    .setAlpha(0)
    .setDepth(12.1);
  return { label, glint };
}
