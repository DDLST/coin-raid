import type Phaser from 'phaser';
import { SKINS } from '../../Constants';

// All cells have the same vertical shoulder-to-grip axis. Each is a
// complete illustration with one contour, indexed by reach and curvature.
export const ARM_GRID = {
  cols: 24,
  rows: 24,
  width: 44,
  height: 72,
  pivotX: 11,
  pivotY: 9,
  density: 2,
  minReach: 4,
};
type Pen = CanvasRenderingContext2D;

// Draw a single soft silhouette in shoulder space, with the tendon on
// the inside of the bend compressing before the bracer covers it. The
// projected elbow is free to move transversely and longitudinally.
function paintFrame(
  c: Pen,
  material: CanvasImageSource,
  length: number,
  bend: number,
  elbowY = length * 0.455,
) {
  const fore = length - elbowY;
  const upper = Math.hypot(bend, elbowY);
  const lower = Math.hypot(bend, fore);
  const alpha = Math.atan2(bend, elbowY),
    beta = Math.atan2(bend, fore);
  const a = bend / upper,
    b = elbowY / upper,
    f = bend / lower,
    g = fore / lower;
  const flex = (alpha + beta) / Math.PI;
  const half = (beta - alpha) * 0.5;
  // When the wrist is almost at the shoulder, a deep inner crease
  // would cross itself. Collapse that notch into one rounded fold.
  const tuck = Math.max(0, Math.min(1, (length - 4.8) / 5.2));
  const elbowIn = Math.min(tuck, elbowY / 4.6);
  const wristIn = Math.min(tuck, fore / 3.4);
  const crease = Math.min(5.7, 2.74 / Math.cos((alpha + beta) * 0.5));
  const insideX = -2.28 + (bend - crease * Math.cos(half) + 2.28) * tuck;
  const insideY = elbowY - crease * Math.sin(half) * tuck;
  const r = 3.12 + 0.3 * flex;
  const arm = new Path2D();
  arm.moveTo(3.77 * b, -3.77 * a);
  arm.bezierCurveTo(
    bend * 0.26 + 4.61 * b,
    elbowY * 0.26 - 4.61 * a,
    bend * 0.71 + 3.46 * b,
    elbowY * 0.71 - 3.46 * a,
    bend + r * b,
    elbowY - r * a,
  );
  arm.arc(bend, elbowY, r, -alpha, beta);
  arm.bezierCurveTo(
    bend * 0.74 + 3.92 * g,
    elbowY + fore * 0.26 + 3.92 * f,
    bend * 0.44 + 3.15 * g,
    length - fore * 0.44 + 3.15 * f,
    2.37 * g,
    length + 2.37 * f,
  );
  arm.quadraticCurveTo(
    -2.32 * f,
    length + 2.32 * g,
    -2.37 * (1 + (g - 1) * wristIn),
    length - 2.37 * f * wristIn,
  );
  arm.bezierCurveTo(
    (bend * 0.18 - 2.76 * g) * wristIn - 2.37 * (1 - wristIn),
    length - fore * 0.18 - 2.76 * f * wristIn,
    insideX + 1.1 * f * tuck,
    insideY + Math.min(1.8, fore * 0.33),
    insideX,
    insideY,
  );
  arm.bezierCurveTo(
    insideX + 0.78 * a * tuck,
    insideY - Math.min(2.5, elbowY * 0.4),
    (bend * 0.21 - 4.27 * b) * elbowIn - 3 * (1 - elbowIn),
    elbowY * 0.21 + 4.27 * a * elbowIn,
    -3.77 * b * elbowIn - 2.76 * (1 - elbowIn),
    3.77 * a * elbowIn,
  );
  arm.quadraticCurveTo(-3.15 * a, -3.15 * b, 3.77 * b, -3.77 * a);
  arm.closePath();

  c.save();
  c.clip(arm);
  // Original fur continues around the back of the elbow. The darkening
  // at the root follows the upper arm and disappears beneath the sleeve.
  c.fillStyle = '#84461f';
  c.fillRect(-5, -5, 22, length + 10);
  c.save();
  c.rotate(-alpha);
  c.drawImage(material, 697, 465, 55, 108, -4.65, -2, 9.3, upper + 5.8);
  const shade = c.createLinearGradient(-4.2, 0, 4.2, 0);
  shade.addColorStop(0, '#341a10db');
  shade.addColorStop(0.36, '#67310c55');
  shade.addColorStop(0.65, '#f09f5224');
  shade.addColorStop(1, '#28140ab0');
  c.fillStyle = shade;
  c.fillRect(-5, -2, 10, upper + 6);
  const shadow = c.createLinearGradient(0, -1, 0, Math.min(8, upper + 0.5));
  shadow.addColorStop(0, '#29130df7');
  shadow.addColorStop(0.43, '#341605b0');
  shadow.addColorStop(1, '#3a160700');
  c.fillStyle = shadow;
  c.fillRect(-5, -2, 10, upper + 6);
  // Tapered tufts break up the smooth cylinder without forming loose
  // pixels outside the silhouette. They follow the grain of the fur.
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.98;
    const y = upper * (0.43 + 0.08 * Math.sin(7 * i)) - 0.25 * x;
    c.fillStyle = i % 2 === 0 ? '#ffd6955c' : '#40180463';
    c.beginPath();
    c.moveTo(x - 0.51, y);
    c.quadraticCurveTo(x, y + 1.6, x * 0.82 + 0.15, y + 0.33 * upper);
    c.quadraticCurveTo(x + 0.2, y + 1.6, x + 0.23, y - 0.6);
    c.fill();
  }
  c.restore();

  c.save();
  c.translate(bend, elbowY);
  c.rotate(beta);
  const from = Math.min(0.17 * lower, 1.33 - 1.66 * flex);
  const lip = new Path2D();
  lip.moveTo(-4, from + 1.1);
  lip.quadraticCurveTo(-1.9, from - 1.04, 0, from - 0.49);
  lip.quadraticCurveTo(2.4, from + 0.02, 4, from - 0.34);
  const leather = new Path2D(lip);
  leather.lineTo(4, lower + 2.5);
  leather.lineTo(-4, lower + 2.5);
  leather.closePath();
  c.save();
  c.clip(leather);
  c.fillStyle = '#302119';
  c.fillRect(-4, from - 2, 8, lower + 5);
  // A single continuous crop keeps the shoulder-to-wrist stitching
  // intact as the leather cuff and the glove slide over one another.
  c.drawImage(material, 958, 437, 54, 161, -3.99, from - 1, 7.98, lower - from + 3.5);
  const dark = c.createLinearGradient(-3.62, 0, 3.62, 0);
  dark.addColorStop(0, '#100905db');
  dark.addColorStop(0.36, '#63362061');
  dark.addColorStop(0.65, '#d2944b20');
  dark.addColorStop(1, '#130c09b5');
  c.fillStyle = dark;
  c.fillRect(-4, from - 2, 8, lower + 5);
  // The seam wraps around the leather. No rigid ring or cap at the joint.
  c.translate(0, 0.77);
  c.strokeStyle = '#c6915290';
  c.lineWidth = 0.38;
  c.stroke(lip);
  c.restore();
  c.strokeStyle = '#321e0fbc';
  c.lineWidth = 0.73;
  c.stroke(lip);
  c.restore();
  c.strokeStyle = '#24100979';
  c.lineWidth = 0.7;
  c.stroke(arm);
  c.restore();
}

function drawFrames(c: Pen, material: CanvasImageSource) {
  const { rows, cols, width, height, pivotX, pivotY, density, minReach } = ARM_GRID;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      c.save();
      c.translate(i * width + pivotX, j * height + pivotY);
      c.scale(density, density);
      paintFrame(c, material, minReach + i, j * 0.5);
      c.restore();
    }
}

// Only the base sheet and one reusable colour variant stay resident.
// Ordinary movement never causes a full texture upload.
function recolor(c: Pen, id: string, source: HTMLCanvasElement) {
  const { width, height } = source;
  c.save();
  c.globalCompositeOperation = 'copy';
  if (id === 'fox-moon') c.filter = 'grayscale(1) brightness(1.4)';
  else if (id === 'fox-ash') c.filter = 'grayscale(.85) brightness(.75)';
  else if (id === 'fox-ember') c.filter = 'saturate(1.5)';
  if (source !== c.canvas || c.filter !== 'none') c.drawImage(source, 0, 0);
  if (!['fox-moon', 'fox-ash', 'fox-ember'].includes(id)) {
    c.globalCompositeOperation = 'source-atop';
    c.globalAlpha = 0.27;
    c.fillStyle = SKINS.find((s) => s.id === id)!.scarf;
    c.fillRect(0, 0, width, height);
  }
  c.restore();
}
const colors = new WeakMap<Phaser.Textures.CanvasTexture, string>();
export function armFrames(scene: Phaser.Scene, id: string) {
  const { rows, cols, width, height } = ARM_GRID;
  const w = width * cols,
    h = height * rows;
  const base = 'hero-arm-frames';
  const key = id === 'fox' ? base : base + '-variant';
  let atlas: Phaser.Textures.CanvasTexture;
  if (scene.textures.exists(key)) atlas = scene.textures.get(key) as Phaser.Textures.CanvasTexture;
  else {
    const created = scene.textures.createCanvas(key, w, h);
    if (!created) throw Error('Missing fox animation bank');
    atlas = created;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++)
        atlas.add(j * cols + i, 0, i * width, j * height, width, height);
    if (key === base) {
      const material = scene.textures.get('equipment-atlas').getSourceImage() as CanvasImageSource;
      drawFrames(atlas.getContext(), material);
      atlas.refresh();
    }
  }
  if (key !== base && colors.get(atlas) !== id) {
    recolor(atlas.getContext(), id, scene.textures.get(base).getSourceImage() as HTMLCanvasElement);
    colors.set(atlas, id);
    atlas.refresh();
  }
  return key;
}

type FlexCell = {
  key: string;
  frame: number;
  width: number;
  height: number;
  pivotX: number;
  pivotY: number;
  texture: Phaser.Textures.CanvasTexture;
  skin: string;
  length: number;
  bend: number;
  along: number;
};

const flexCells = new WeakMap<Phaser.GameObjects.Image, FlexCell>();

function makeCell(sprite: Phaser.GameObjects.Image) {
  const textures = sprite.scene.textures;
  let slot = 0;
  while (textures.exists('hero-flex-' + slot)) slot++;
  const key = 'hero-flex-' + slot;
  const width = 48,
    height = 96;
  const texture = textures.createCanvas(key, width, height)!;
  texture.add(0, 0, 0, 0, width, height);
  sprite.once('destroy', () => {
    if (textures.exists(key)) textures.remove(key);
    flexCells.delete(sprite);
  });
  const cell = {
    key,
    texture,
    frame: 0,
    pivotX: 12,
    pivotY: 11,
    width,
    height,
    skin: '',
    length: -1,
    bend: -1,
    along: -1,
  };
  flexCells.set(sprite, cell);
  return cell;
}

// A tightly folded wrist can move behind the elbow. Use a tiny reusable
// per-arm cell when that perspective no longer fits the normal pose bank.
// Whole-body translations and rotations reuse the same texels.
export function flexFrame(
  sprite: Phaser.GameObjects.Image,
  skin: string,
  length: number,
  bend: number,
  along: number,
) {
  const cell = flexCells.get(sprite) ?? makeCell(sprite);
  if (
    skin === cell.skin &&
    Math.abs(length - cell.length) < 0.095 &&
    Math.abs(bend - cell.bend) < 0.095 &&
    Math.abs(along - cell.along) < 0.095
  )
    return cell;
  const { texture, width, height, pivotX, pivotY } = cell;
  const c = texture.getContext();
  const material = sprite.scene.textures
    .get('equipment-atlas')
    .getSourceImage() as CanvasImageSource;
  c.clearRect(0, 0, width, height);
  c.save();
  c.translate(pivotX, pivotY);
  c.scale(ARM_GRID.density, ARM_GRID.density);
  paintFrame(c, material, length, bend, along);
  c.restore();
  if (skin !== 'fox') recolor(c, skin, c.canvas);
  texture.refresh();
  cell.skin = skin;
  cell.bend = bend;
  cell.length = length;
  cell.along = along;
  return cell;
}
