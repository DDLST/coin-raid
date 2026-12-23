import type Phaser from 'phaser';
import { PLAYER_RADIUS, REGIONS } from '../Constants';
import type { GameScene } from '../GameScene';
import { clearLine, clampPoint, findPath, makeGrid, type NavGrid, type Point } from './Navigation';
import { regionEnd, regionStart } from './WorldLayout';

/** Короткий красный маршрут по проходимой поверхности вместо карты. */
export class RouteGuide {
  private grid: NavGrid | null = null;
  private key = '';
  private path: Point[] = [];
  private nextUpdate = 0;

  constructor(private readonly context: GameScene) {}

  draw(g: Phaser.GameObjects.Graphics): void {
    const { worldState: w, journey, visuals, flow } = this.context;
    if (!flow.playing || !['village', 'biome'].includes(w.area)) return;
    const player = visuals.player;
    const index = w.regionIndex;
    const progress = journey.progress[index];
    const chest =
      w.area === 'biome'
        ? w.chests
            .filter((c) => c.region === index && !c.opened && c.quest !== 'training')
            .sort(
              (a, b) =>
                Math.hypot(a.x - player.x, a.y - player.y) -
                Math.hypot(b.x - player.x, b.y - player.y),
            )[0]
        : undefined;
    const target: Point | null =
      chest ??
      (w.area === 'village'
        ? { x: regionStart(w.villageIndex + 1) + 65, y: 550 }
        : progress.cleared && index < REGIONS.length - 1
          ? { x: regionEnd(index) + 85, y: 550 }
          : null);
    if (!target) return;
    const bounds = this.context.world.playerBounds();
    const terrain = this.context.world.activeTerrain();
    const to = clampPoint(target, bounds);
    const key = [w.area, index, w.villageIndex, bounds.left, bounds.width, terrain.length].join(
      ':',
    );
    const now = performance.now();
    if (!this.grid || this.key !== key) {
      this.key = key;
      this.grid = makeGrid(terrain, bounds, 1, PLAYER_RADIUS);
      this.nextUpdate = 0;
    }
    if (now >= this.nextUpdate) {
      this.nextUpdate = now + 200;
      this.path = clearLine(player, to, PLAYER_RADIUS, terrain, bounds)
        ? [to]
        : findPath(player, to, this.grid);
    }
    let from: Point = player;
    let remaining = 420;
    g.lineStyle(4, 0xf25557, 0.88);
    for (const point of this.path) {
      const dx = point.x - from.x,
        dy = point.y - from.y,
        len = Math.hypot(dx, dy);
      if (len < 1) continue;
      for (let offset = 7; offset < Math.min(len, remaining); offset += 23) {
        const end = Math.min(offset + 12, len, remaining);
        g.lineBetween(
          from.x + (dx * offset) / len,
          from.y + (dy * offset) / len,
          from.x + (dx * end) / len,
          from.y + (dy * end) / len,
        );
      }
      remaining -= len;
      if (remaining <= 0) break;
      from = point;
    }
  }
}
