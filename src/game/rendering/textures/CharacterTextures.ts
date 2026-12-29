import type Phaser from 'phaser';
import { HERO_DIRECTIONS, SKINS } from '../../Constants';
import { type Cut, cutSprite, spriteSheet } from './SpriteFrames';

type Skin = (typeof SKINS)[number];

// The art is still aligned to the old 128px pose and 32px arm coordinates.
export const BODY_SCALE = 92 / 128;
const BODY_PAD = 10;
export const BODY_SIZE = 128 + 2 * BODY_PAD;
export const BODY_PIVOT = (BODY_PAD + 128 * 0.68) / BODY_SIZE;
export const ARM_SCALE = 40 / 32;
export const ARM_PIVOT = 4 / 40;
export const HAND_PIVOT = (4 + 32 * 0.36) / 40;

function createPose(
  scene: Phaser.Scene,
  key: string,
  skin: Skin,
  paint: (c: CanvasRenderingContext2D) => void,
  size = BODY_SIZE,
) {
  const t = scene.textures.createCanvas(key, size, size);
  if (!t) throw Error('Pose texture unavailable: ' + key);
  const c = t.getContext();
  c.imageSmoothingQuality = 'high';
  c.save();
  if (skin.id === 'fox-moon') c.filter = 'grayscale(1) brightness(1.4)';
  else if (skin.id === 'fox-ash') c.filter = 'grayscale(.85) brightness(.75)';
  else if (skin.id === 'fox-ember') c.filter = 'saturate(1.5)';
  paint(c);
  c.restore();
  if (!['fox', 'fox-moon', 'fox-ash', 'fox-ember'].includes(skin.id)) {
    c.save();
    c.globalCompositeOperation = 'source-atop';
    c.globalAlpha = 0.27;
    c.fillStyle = skin.scarf;
    c.fillRect(0, 0, size, size);
    c.restore();
  }
  t.refresh();
}

export function createHeroArtwork(scene: Phaser.Scene): void {
  const sheet = spriteSheet(scene, 'hero-atlas');
  for (let row = 0; row < 2; row++) {
    for (const [dir, direction] of HERO_DIRECTIONS.entries()) {
      const top = row === 0 ? 0 : 184;
      const piece = cutSprite(sheet, [dir * 144, top, (dir + 1) * 144, row === 0 ? 184 : 384]);
      for (const skin of SKINS) {
        const key =
          row === 0 && dir === 0 ? skin.id : skin.id + '-' + direction + (row ? '-run' : '');
        createPose(scene, key, skin, (c) =>
          c.drawImage(
            piece,
            BODY_PAD + 16,
            BODY_PAD + ((top - row * 192) * 2) / 3,
            96,
            (piece.height * 2) / 3,
          ),
        );
      }
    }
  }
}

// Actual source bounds and spine pivots, in the 842 x 674 sheet.
const standing: readonly [Cut, number][] = [
  [[16, 3, 135, 171], 90.7],
  [[41, 171, 163, 336], 82.3],
  [[21, 336, 165, 496, 'M20 336H165V493H104V496H20Z'], 73.9],
  [[14, 493, 149, 655, 'M14 496H104V493H150V655H14Z'], 96.7],
];

export function createArmedMotionArtwork(scene: Phaser.Scene, selected = 'fox'): void {
  if (scene.textures.exists(selected + '-armed-front')) return;
  const skin = SKINS.find((s) => s.id === selected);
  if (!skin) return;
  const sheet = spriteSheet(scene, 'armed-motion-atlas', true);
  for (const [row, direction] of HERO_DIRECTIONS.entries()) {
    const [bounds, spine] = standing[row];
    const piece = cutSprite(sheet, bounds);
    const k = 116 / piece.height;
    createPose(scene, selected + '-armed-' + direction, skin, (c) =>
      c.drawImage(
        piece,
        BODY_SIZE / 2 + (bounds[0] - spine) * k,
        BODY_PAD + 8,
        piece.width * k,
        116,
      ),
    );
  }
  const upper = scene.textures.get('arm-upper').getSourceImage() as CanvasImageSource;
  createPose(scene, selected + '-arm-upper', skin, (c) => c.drawImage(upper, 0, 0), 40);
}

export function createRollArtwork(scene: Phaser.Scene, selected = 'fox'): void {
  if (scene.textures.exists(selected + '-front-roll-0')) return;
  const skin = SKINS.find((s) => s.id === selected);
  if (!skin) return;
  const sheet = spriteSheet(scene, 'roll-atlas', true);
  // Only the separators move. Keep the original grip and shoulder coordinates.
  const columns = [0, 152, 285, 432, 576];
  const rows = [0, 144, 282, 422, 576];
  const k = 128 / 144;
  for (const [row, direction] of HERO_DIRECTIONS.entries()) {
    for (let i = 0; i < 4; i++) {
      const left = i === 3 && row >= 2 ? 424 : columns[i];
      const right = i === 2 && row >= 2 ? 424 : columns[i + 1];
      const piece = cutSprite(sheet, [left, rows[row], right, rows[row + 1]]);
      createPose(scene, selected + '-' + direction + '-roll-' + i, skin, (c) =>
        c.drawImage(
          piece,
          BODY_PAD + (left - i * 144) * k,
          BODY_PAD + (rows[row] - row * 144) * k,
          piece.width * k,
          piece.height * k,
        ),
      );
    }
  }
}
