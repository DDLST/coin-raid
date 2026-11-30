import Phaser from 'phaser';
import { PEOPLE } from '../Constants';
import { attachAtlasFrame, INTERIORS } from '../rendering/ArtworkAssets';
import { type Role } from '../story/StoryProgress';
import { type Bounds, type Point, type Terrain } from '../world/Navigation';
import { villagePosition } from '../world/WorldLayout';
import { houseName } from './Residents';

export type House = {
  village: number;
  role: Role;
  x: number;
  y: number;
  door: Point;
  roof: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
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
  const room = scene.add.image(0, 0, '__WHITE').setDisplaySize(350, 350).setTint(0x44342b);
  group.add(room);
  attachAtlasFrame(
    room,
    INTERIORS,
    PEOPLE.findIndex(({ role }) => role === h.role),
    350,
    350,
  );
  const title = scene.add
    .text(0, -183, houseName(h.village, h.role), {
      fontFamily: 'system-ui',
      fontSize: '17px',
      fontStyle: 'bold',
      color: '#f5dfb2',
      backgroundColor: '#172b25',
      padding: { x: 10, y: 6 },
    })
    .setOrigin(0.5);
  group.add(title);
  if (h.role === 'smith') {
    const glow = scene.add.ellipse(-94, -95, 65, 52, 0xff9c43, 0.13);
    group.add(glow);
    scene.tweens.add({
      targets: glow,
      alpha: 0.28,
      yoyo: true,
      repeat: -1,
      duration: 460,
    });
  }
  return group;
}
