import { buildRamparts, type Gates, themes } from './Ramparts';
import Phaser from 'phaser';
import { bakeScenery } from './textures/SceneryTextures';

export type BiomeMood = {
  gates: Gates;
  terrainKeys: { normal: string; haunted: string }[];
  floor: Phaser.GameObjects.Image;
  terrain: Phaser.GameObjects.Image[];
  shade: Phaser.GameObjects.Image;
  graves: Phaser.GameObjects.Image;
  flowers: Phaser.GameObjects.Image;
  cleared?: boolean;
  inside?: boolean;
  foreground?: boolean;
};
export function createBiomeMood(
  scene: Phaser.Scene,
  floor: Phaser.GameObjects.Image,
  terrain: Phaser.GameObjects.Image[],
  start: number,
  width: number,
  height: number,
  index: number,
): BiomeMood {
  const gates = buildRamparts(scene, start, index);
  // Canvas и WebGL одинаково показывают приглушённую листву.
  const terrainKeys = terrain.map((image) => {
    const normal = image.texture.key;
    const haunted = 'haunted-' + normal;
    if (!scene.textures.exists(haunted)) {
      const source = image.texture.getSourceImage() as HTMLCanvasElement;
      const tex = scene.textures.createCanvas(haunted, source.width, source.height)!;
      const ctx = tex.getContext();
      ctx.drawImage(source, 0, 0);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = '#27163188';
      ctx.fillRect(0, 0, source.width, source.height);
      ctx.globalCompositeOperation = 'source-over';
      tex.refresh();
    }
    return { normal, haunted };
  });
  const shadeKey = 'grove-shade-' + index;
  const theme = themes[index];
  if (!scene.textures.exists(shadeKey)) {
    const canvas = scene.textures.createCanvas(shadeKey, 256, 220)!;
    const c = canvas.getContext();
    const fog = c.createRadialGradient(128, 104, 22, 128, 108, 152);
    fog.addColorStop(0, theme.dark + '32');
    fog.addColorStop(0.64, theme.dark + '66');
    fog.addColorStop(1, '#070511cf');
    c.fillStyle = fog;
    c.fillRect(0, 0, 256, 220);
    canvas.refresh();
  }
  const shade = scene.add
    .image(start, 0, shadeKey)
    .setOrigin(0)
    .setDisplaySize(width, height)
    .setDepth(5);
  // Надгробия остаются частью одного фонового слоя даже в больших биомах.
  const key = `grave-field-${index}`;
  const canvas = scene.textures.exists(key)
    ? null
    : scene.textures.createCanvas(key, width, height);
  const flowers = scene.add.graphics().setDepth(4);
  let seed = 7111 + index * 113;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  if (canvas) {
    const c = canvas.getContext();
    const stone = scene.textures.get('stele').getSourceImage() as HTMLCanvasElement;
    // Часть почвы заколдована. Этот слой исчезает вместе с могилами.
    c.drawImage(floor.texture.getSourceImage() as HTMLCanvasElement, 0, 0);
    c.globalCompositeOperation = 'color';
    c.fillStyle = theme.earth;
    c.globalAlpha = 0.86;
    c.fillRect(0, 0, width, height);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = theme.dark;
    c.globalAlpha = 0.27;
    c.fillRect(0, 0, width, height);
    for (let n = 0; n < 78; n++) {
      const x = random() * width,
        y = random() * height;
      const size = 30 + random() * 130;
      const haze = c.createRadialGradient(x, y, 0, x, y, size);
      haze.addColorStop(0, n % 4 === 0 ? theme.light + '34' : '#05010c89');
      haze.addColorStop(1, '#09001100');
      c.fillStyle = haze;
      c.globalAlpha = 0.92;
      c.fillRect(x - size, y - size, 2 * size, 2 * size);
      // Тонкие разломы светятся в цвет печати.
      if (n % 3 === 0) {
        c.save();
        c.translate(x, y);
        c.rotate(random() * 6.28);
        c.beginPath();
        c.moveTo(0, 0);
        for (let k = 1; k <= 8; k++) c.lineTo((k * size) / 10, random() * 17 - 8);
        c.strokeStyle = '#0c0915aa';
        c.lineWidth = 4;
        c.stroke();
        c.strokeStyle = theme.light;
        c.lineWidth = 0.9;
        c.globalAlpha = 0.52;
        c.stroke();
        c.restore();
      }
    }
    c.globalAlpha = 0.86;
    for (let n = 0; n < 16; n++) {
      const x = 55 + random() * (width - 110);
      const y = 90 + random() * (height - 180);
      if (Math.abs(y - height / 2) < 58) continue;
      const size = 32 + random() * 15;
      c.drawImage(stone, x - size / 2, y - size / 2, size, size);
    }
    canvas.refresh();
  }
  for (let n = 0; n < 270; n++) {
    const x = start + 30 + random() * (width - 60);
    const y = 80 + random() * (height - 130);
    flowers.lineStyle(1, 0x587349, 0.75);
    flowers.lineBetween(x, y, x - 1, y - 6);
    flowers.fillStyle([0xbab591, 0xb398a1, 0xd1c7ad, 0x879fb1][n % 4], 0.85);
    flowers.fillCircle(x - 1, y - 7, 1.5 + random());
  }
  const gravesImage = scene.add.image(start, 0, key).setOrigin(0).setDepth(1);
  const flowersImage = bakeScenery(
    scene,
    flowers,
    `flowers-${index}`,
    start,
    width,
    height,
    4,
  ).setVisible(false);
  return { gates, terrainKeys, floor, terrain, shade, graves: gravesImage, flowers: flowersImage };
}
export function setBiomeMood(
  m: BiomeMood,
  cleared: boolean,
  inside = false,
  foreground = true,
): void {
  // Trees near the southern wall are taller than the fog layer. Preserve
  // their normal overlap only when the player is actually in this arena.
  if (m.foreground !== foreground) {
    m.foreground = foreground;
    for (const prop of m.terrain) {
      if (prop.y >= 860 && prop.depth !== 2) prop.setDepth(foreground ? 10 + prop.y * 0.01 : 16);
    }
  }
  if (m.cleared === cleared && m.inside === inside) {
    return;
  }
  m.cleared = cleared;
  m.inside = inside;

  m.floor
    .setTexture('meadow')
    .setDisplaySize(m.graves.width, m.graves.height)
    .setVisible(cleared && !inside);
  m.terrain.forEach((image, i) => {
    const keys = m.terrainKeys[i];
    image.setTexture(cleared ? keys.normal : keys.haunted);
  });
  m.shade.setVisible(!cleared && !inside);
  m.graves.setVisible(!cleared && !inside);
  m.flowers.setVisible(cleared && !inside);
}
