import { type default as Phaser } from 'phaser';
import armedMotion from '../../assets/armed-motion-atlas.webp?url';
import biomes from '../../assets/biome-atlas.webp?url';
import combat from '../../assets/combat-atlas.webp?url';
import enemies from '../../assets/creep-atlas.webp?url';
import details from '../../assets/details-atlas.webp?url';
import equipment from '../../assets/equipment-atlas.webp?url';
import hero from '../../assets/hero-atlas.webp?url';
import interiors from '../../assets/interiors-atlas.webp?url';
import residents from '../../assets/resident-atlas.webp?url';
import roll from '../../assets/roll-atlas.webp?url';
import stride from '../../assets/stride-atlas.webp?url';
import village from '../../assets/village-atlas.webp?url';
import meadow from '../../assets/grove/meadow.webp';
import woodland from '../../assets/grove/woodland.webp';
import { armorArt } from './GroveArt';
import { RESIDENT_ROLES } from '../Constants';

const STARTUP_ATLASES = {
  meadow,
  woodland,
  ...Object.fromEntries(Object.entries(armorArt).map(([id, image]) => ['gear-' + id, image])),
  'hero-atlas': hero,
  'stride-atlas': stride,
  'roll-atlas': roll,
  'armed-motion-atlas': armedMotion,
  'equipment-atlas': equipment,
  'combat-atlas': combat,
  'creep-atlas': enemies,
  'village-atlas': village,
  'resident-atlas': residents,
  'details-atlas': details,
};

type DeferredAtlas = { key: string; url: string; columns: number; rows: number };

export const LANDMARKS: DeferredAtlas = {
  key: 'biome-atlas',
  url: biomes,
  columns: 4,
  rows: 2,
};
export const INTERIOR_ATLAS_KEY = 'interiors-atlas';

export type LoadedArtwork = { key: string; image: HTMLImageElement };

const images = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(url: string): Promise<HTMLImageElement> {
  const cached = images.get(url);
  if (cached) {
    return cached;
  }
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  const request = image.decode().then(
    () => image,
    (error: unknown) => {
      images.delete(url);
      throw error;
    },
  );
  images.set(url, request);
  return request;
}

export function loadStartupArtwork(
  onProgress: (fraction: number) => void,
): Promise<LoadedArtwork[]> {
  const assets = Object.entries(STARTUP_ATLASES);
  let ready = 0;
  return Promise.all(
    assets.map(async ([key, url]) => {
      const image = await loadImage(url);
      onProgress(++ready / assets.length);
      return { key, image };
    }),
  );
}

/** Подготавливает целые рисунки комнат до входа или загрузки сохранения. */
export async function loadInteriorArtwork(scene: Phaser.Scene): Promise<void> {
  if (scene.textures.exists(INTERIOR_ATLAS_KEY)) {
    return;
  }
  const image = await loadImage(interiors);
  if (scene.textures.exists(INTERIOR_ATLAS_KEY)) {
    return;
  }
  const texture = scene.textures.addImage(INTERIOR_ATLAS_KEY, image);
  if (!texture) {
    throw new Error('Не удалось создать текстуру интерьеров.');
  }
  const width = image.naturalWidth / 2;
  const height = image.naturalHeight / 2;
  for (const [index, role] of RESIDENT_ROLES.entries()) {
    texture.add(role, 0, (index % 2) * width, Math.floor(index / 2) * height, width, height);
  }
}

/** Подключает рисунок, когда он готов. Пока видна исходная текстура объекта. */
export function attachAtlasFrame(
  sprite: Phaser.GameObjects.Image,
  atlas: DeferredAtlas,
  frame: number,
  width: number,
  height: number,
): void {
  const { scene } = sprite;
  const frameKey = String(frame);
  const apply = (texture: Phaser.Textures.Texture) => {
    if (!texture.has(frameKey)) {
      const source = texture.getSourceImage() as HTMLImageElement;
      const cellWidth = source.naturalWidth / atlas.columns;
      const cellHeight = source.naturalHeight / atlas.rows;
      texture.add(
        frameKey,
        0,
        (frame % atlas.columns) * cellWidth,
        Math.floor(frame / atlas.columns) * cellHeight,
        cellWidth,
        cellHeight,
      );
    }
    sprite.setTexture(atlas.key, frameKey).setDisplaySize(width, height).clearTint();
  };
  if (scene.textures.exists(atlas.key)) {
    apply(scene.textures.get(atlas.key));
    return;
  }
  void loadImage(atlas.url)
    .then((image) => {
      if (sprite.scene === scene) {
        const texture = scene.textures.exists(atlas.key)
          ? scene.textures.get(atlas.key)
          : scene.textures.addImage(atlas.key, image);
        if (texture) {
          apply(texture);
        }
      }
    })
    .catch(() => {
      // При ошибке загрузки остаётся исходная текстура.
    });
}
