import type Phaser from 'phaser';
import { ARMORS } from '../../Constants';
import { texture, ellipse } from './TexturePrimitives';

// Allow filtering around the edge when these pieces rotate independently.
export const ARMOR_SCALE = 64 / 60;
function insetArmor(c: CanvasRenderingContext2D) {
  c.translate(2, 2);
  c.scale(1 / ARMOR_SCALE, 1 / ARMOR_SCALE);
}

/** Нагрудник и мантия используют материал предмета из лавки. Контур оставляет открытыми голову, лапы и пояс. */
export function createGroveArtwork(scene: Phaser.Scene): void {
  const sheet = scene.textures.get('woodland').getSourceImage() as HTMLImageElement;
  const tiles = ['tree', 'stump', 'rock', 'fire', 'chest', 'chest-open', 'stele', 'ruin', 'soul'];
  for (const [i, key] of tiles.entries()) {
    texture(scene, key, (c) => {
      const crystal = key === 'soul';
      if (crystal || key === 'fire') {
        const halo = c.createRadialGradient(32, 32, 4, 32, 32, 32);
        halo.addColorStop(0, crystal ? '#aaffffaa' : '#ffb135b8');
        halo.addColorStop(1, crystal ? '#90fffc00' : '#ffb13500');
        ellipse(c, 32, 32, 32, 32, halo);
      }
      if (!crystal) {
        const base = key === 'tree' ? 53 : key === 'stump' || key === 'rock' ? 48 : 51;
        ellipse(c, 33, base, 22, 6, '#0a1b2240');
        ellipse(c, 32, base, 16, 4, '#04151542');
      }
      const pad = crystal ? 9 : 0;
      c.drawImage(
        sheet,
        (i % 3) * 192,
        Math.floor(i / 3) * 192,
        192,
        192,
        pad,
        pad,
        64 - 2 * pad,
        64 - 2 * pad,
      );
    });
  }
  for (const item of ARMORS) {
    const art = scene.textures.get('gear-' + item.id).getSourceImage() as HTMLImageElement;
    // Плечо и корпус берём из одного рисунка. У капюшонов срез проходит под мордочкой.
    const [x, y, w, h] = {
      iron: [7, 15, 91, 116],
      ranger: [24, 34, 91, 99],
      robe: [25, 40, 91, 91],
      travel: [43, 69, 80, 85],
    }[item.id];
    texture(scene, 'pauldron-' + item.id, (c) => {
      insetArmor(c);
      c.imageSmoothingQuality = 'high';
      const outline = new Path2D('M2 19 Q6 2 30 1 Q55 1 60 29 Q62 50 34 57 L9 62 Q0 50 2 19Z');
      c.clip(outline);
      c.drawImage(art, x, y, w, h, 0, 0, 64, 64);
    });
    for (const pose of ['front', 'back', 'side']) {
      texture(scene, 'armor-' + item.id + '-' + pose, (c) => {
        insetArmor(c);
        c.imageSmoothingQuality = 'high';
        const side = pose === 'side';
        const outline = new Path2D(
          side
            ? 'M4 15 Q16 1 44 4 Q55 4 60 17 Q64 29 53 43 L57 57 Q33 64 6 57 L10 38Z'
            : 'M1 13 Q8 4 18 3 Q32 9 46 3 Q58 4 63 13 L57 31 L51 35 L54 55 Q32 66 10 55 L13 35 L7 31Z',
        );
        c.save();
        c.clip(outline);
        const dark = { travel: '#18403c', iron: '#283350', robe: '#3a2157', ranger: '#374127' }[
          item.id
        ];
        c.fillStyle = dark;
        c.fillRect(0, 0, 64, 64);
        if (pose === 'back') {
          // Симметричные складки под воротником, поверх них застёжка.
          const swatch = {
            iron: [25, 115, 58, 123],
            robe: [18, 99, 72, 135],
            ranger: [54, 54, 62, 83],
            travel: [49, 87, 61, 91],
          }[item.id];
          for (let i = 0; i < 2; i++) {
            c.drawImage(art, swatch[0], swatch[1], swatch[2], swatch[3], 0, 0, 33, 64);
            c.translate(64, 0);
            c.scale(-1, 1);
          }
          c.fillStyle = dark + '55';
          c.fillRect(0, 0, 64, 64);
          c.strokeStyle = '#e6be73';
          c.lineWidth = 1.8;
          c.stroke(new Path2D('M5 12 Q32 33 59 12 M9 51 Q32 60 55 51'));
          ellipse(c, 32, 23, 5, 5, '#eabd66');
          ellipse(c, 32, 23, 3, 3, dark);
        } else {
          const top = { iron: 25, ranger: 38, robe: 47, travel: 78 }[item.id];
          const center = item.id === 'iron' ? 151 : 135;
          const span = side ? 146 : 190;
          c.drawImage(art, center - span / 2 - (side ? 23 : 0), top, span, 237 - top, 0, 0, 64, 64);
        }
        const shadow = c.createLinearGradient(0, 0, 64, 0);
        shadow.addColorStop(0, '#000b');
        shadow.addColorStop(0.27, '#0000');
        shadow.addColorStop(0.72, '#0000');
        shadow.addColorStop(1, '#0009');
        c.fillStyle = shadow;
        c.fillRect(0, 0, 64, 64);
        c.restore();
        c.lineWidth = 1.4;
        c.strokeStyle = '#231811b3';
        c.stroke(outline);
      });
    }
  }
  // Асимметричный наконечник с золотой огранкой и бирюзовой сердцевиной.
  texture(scene, 'trail-leaf', (c) => {
    const aura = c.createRadialGradient(31, 32, 2, 31, 32, 32);
    aura.addColorStop(0, '#ffdf7799');
    aura.addColorStop(0.6, '#ffd56732');
    aura.addColorStop(1, '#ffcf6100');
    ellipse(c, 32, 32, 32, 32, aura);
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(52, 32);
    c.quadraticCurveTo(32, 27, 15, 13);
    c.quadraticCurveTo(20, 25, 30, 32);
    c.quadraticCurveTo(20, 39, 15, 51);
    c.quadraticCurveTo(32, 37, 52, 32);
    c.closePath();
    c.strokeStyle = '#14372d';
    c.lineWidth = 4;
    c.stroke();
    const gold = c.createLinearGradient(14, 12, 16, 52);
    gold.addColorStop(0, '#ffffdc');
    gold.addColorStop(0.51, '#ffe696');
    gold.addColorStop(0.55, '#dda048');
    gold.addColorStop(1, '#fff5bf');
    c.fillStyle = gold;
    c.fill();
    c.beginPath();
    c.moveTo(9, 32);
    c.lineTo(17, 26);
    c.lineTo(24, 32);
    c.lineTo(17, 38);
    c.closePath();
    c.strokeStyle = '#113935';
    c.lineWidth = 3;
    c.stroke();
    c.fillStyle = '#85ffea';
    c.fill();
  });
  texture(scene, 'waypoint', (c) => {
    const halo = c.createRadialGradient(32, 32, 9, 32, 32, 32);
    halo.addColorStop(0, '#fff9a800');
    halo.addColorStop(0.56, '#f7e88655');
    halo.addColorStop(1, '#ffe78a00');
    ellipse(c, 32, 32, 32, 32, halo);
    for (let i = 0; i < 4; i++) {
      c.save();
      c.translate(32, 32);
      c.rotate((i * Math.PI) / 2);
      c.strokeStyle = '#274335';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(0, 0, 23, 0.14, Math.PI / 2 - 0.14);
      c.stroke();
      c.strokeStyle = '#fff1ae';
      c.lineWidth = 1.7;
      c.stroke();
      c.beginPath();
      c.moveTo(18, 0);
      c.lineTo(23, -3);
      c.lineTo(29, 0);
      c.lineTo(23, 3);
      c.closePath();
      c.strokeStyle = '#274335';
      c.lineWidth = 1;
      c.stroke();
      c.fillStyle = '#fff1ae';
      c.fill();
      c.restore();
    }
  });
}
