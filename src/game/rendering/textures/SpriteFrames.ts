import type Phaser from 'phaser';

// Source pixel coordinates, right and bottom excluded. Cut lines go through
// transparent gaps between neighbours, never through a fixed grid cell.
export type Cut = readonly [
  left: number,
  top: number,
  right: number,
  bottom: number,
  seam?: string,
];
export const monsterCuts: Record<string, Cut> = {
  skeleton: [14, 3, 153, 187, 'M0 0H160V187H102V181H0Z'],
  zombie: [158, 2, 293, 190],
  necromancer: [295, 0, 442, 188],
  vampire: [441, 1, 575, 191, 'M440 0H576V179H537V190H440Z'],
  dragon: [0, 181, 178, 384, 'M0 181H102V187H178V253L168 264V384H0Z'],
  wraith: [168, 190, 311, 375, 'M178 190H311V254L302 263V289L269 325V377H168V264L178 253Z'],
  knight: [270, 188, 437, 382, 'M311 188H437V382H270V325L302 289V263L311 254Z'],
  'weapon-reaper': [437, 178, 576, 384, 'M437 190H537V178H576V384H437Z'],
  archer: [7, 0, 153, 194],
  alchemist: [153, 0, 280, 194],
  shade: [289, 7, 442, 188],
  gargoyle: [441, 0, 576, 196],
};

// Include the sparks and trails around each projectile.
export const combatCuts: Record<string, Cut> = {
  sword: [52, 0, 158, 247],
  spear: [269, 0, 361, 246],
  axe: [444, 0, 595, 250],
  staff: [683, 0, 787, 266],
  dawnblade: [50, 248, 160, 490],
  runicstaff: [259, 246, 365, 490],
  'shot-violet': [406, 285, 615, 455],
  'shot-bone': [625, 336, 831, 419],
  'shot-acid': [4, 495, 213, 623],
  'shot-bat': [213, 490, 412, 635],
  'shot-ice': [413, 502, 625, 631],
  'shot-fire': [625, 491, 831, 635],
  'fx-meteor': [3, 623, 212, 831],
  'fx-hurricane': [213, 635, 421, 831],
  'fx-slash': [427, 635, 616, 831],
  'shot-shadow': [616, 658, 832, 808],
};

const cleaned = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
// Some transparent WebP backgrounds contain faint, almost black pixels.
// Clear this noise once, before filtering and downsampling. Keep soft contours.
export function spriteSheet(scene: Phaser.Scene, key: string, cache = false) {
  const image = scene.textures.get(key).getSourceImage() as HTMLImageElement;
  const existing = cleaned.get(image);
  if (existing) return existing;
  const sheet = document.createElement('canvas');
  sheet.width = image.naturalWidth;
  sheet.height = image.naturalHeight;
  const c = sheet.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(image, 0, 0);
  const pixels = c.getImageData(0, 0, sheet.width, sheet.height);
  const data = pixels.data;
  for (let i = 3; i < data.length; i += 4) if (data[i] <= 8) data[i] = 0;
  c.putImageData(pixels, 0, 0);
  if (cache) cleaned.set(image, sheet);
  return sheet;
}

// Isolate at source resolution first. Downsampling a rectangle straight from
// the full sheet can pick up pixels from outside that rectangle.
export function cutSprite(sheet: HTMLCanvasElement, [x, y, right, bottom, seam]: Cut) {
  const piece = document.createElement('canvas');
  piece.width = right - x;
  piece.height = bottom - y;
  const c = piece.getContext('2d')!;
  c.translate(-x, -y);
  if (seam) c.clip(new Path2D(seam));
  c.drawImage(sheet, x, y, piece.width, piece.height, x, y, piece.width, piece.height);
  return piece;
}

export function paintSprite(
  scene: Phaser.Scene,
  sheet: HTMLCanvasElement,
  key: string,
  cut: Cut,
  size: number,
  pad: number,
) {
  const piece = cutSprite(sheet, cut);
  const k = (size - pad * 2) / Math.max(piece.width, piece.height);
  const w = piece.width * k,
    h = piece.height * k;
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const texture = scene.textures.createCanvas(key, size, size);
  if (!texture) throw Error('Cannot create sprite ' + key);
  const c = texture.getContext();
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.drawImage(piece, (size - w) / 2, (size - h) / 2, w, h);
  if (key === 'shot-bat') {
    // Moonlit wings remain distinct from the fireballs and the eyes of the pack.
    const pixels = c.getImageData(0, 0, size, size);
    const data = pixels.data;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const light = Math.max(data[i], data[i + 1], data[i + 2]);
      data[i] = light * 0.83;
      data[i + 1] = light * 0.65;
      data[i + 2] = light * 1.38 + 30;
    }
    c.putImageData(pixels, 0, 0);
  }
  texture.refresh();
}
