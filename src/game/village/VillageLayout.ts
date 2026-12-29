import Phaser from 'phaser';
import { PEOPLE } from '../Constants';
import { INTERIOR_ATLAS_KEY } from '../rendering/ArtworkAssets';
import { type Role } from '../story/StoryProgress';
import { type Bounds, type Point, type Terrain } from '../world/Navigation';
import { villagePosition } from '../world/WorldLayout';
import { warmLight } from './ShopSign';

export type House = {
  village: number;
  role: Role;
  x: number;
  y: number;
  door: Point;
  roof: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Image;
  glint: Phaser.GameObjects.Image;
};

export function housePoint(village: number, role: Role): Point {
  const at = villagePosition(village);
  const index = PEOPLE.findIndex((n) => n.role === role);
  return { x: at.x + (index % 2 ? 205 : -205), y: index < 2 ? 285 : 805 };
}
export function interiorBounds(h: Point): Bounds {
  return {
    left: h.x - 143,
    width: h.x + 143,
    top: h.y - 143,
    height: h.y + 143,
    margin: 18,
  };
}
export function interiorObstacles(h: Point): Terrain[] {
  return [
    { kind: 'ruin', x: h.x - 72, y: h.y - 70, radius: 26 },
    { kind: 'ruin', x: h.x + 77, y: h.y - 70, radius: 27 },
  ];
}
export function interiorArt(scene: Phaser.Scene, h: House): Phaser.GameObjects.Container {
  const group = scene.add.container(h.x, h.y).setDepth(13);
  group.add(scene.add.image(0, 0, INTERIOR_ATLAS_KEY, h.role).setDisplaySize(350, 350));
  if (h.role === 'smith') {
    const glow = warmLight(scene, -106, -89).setDisplaySize(114, 80).setAlpha(0.18);
    group.add(glow);
    glow.once('destroy', () => scene.tweens.killTweensOf(glow));
    scene.tweens.add({
      targets: glow,
      alpha: 0.6,
      ease: 'Sine.easeInOut',
      yoyo: true,
      repeat: -1,
      duration: 460,
    });
  }
  return group;
}
