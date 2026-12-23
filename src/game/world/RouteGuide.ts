import { PLAYER_RADIUS, REGIONS, WORLD_HEIGHT } from '../Constants';
import type { GameScene } from '../GameScene';
import { clearLine, clampPoint, findPath, makeGrid, type NavGrid, type Point } from './Navigation';
import { regionEnd, regionStart } from './WorldLayout';

/** Навигация по земле. Несколько указателей идут общей волной даже на поворотах пути. */
export class RouteGuide {
  private grid: NavGrid | null = null;
  private key = '';
  private path: Point[] = [];
  private nextUpdate = 0;
  private readonly quiet = window.matchMedia('(prefers-reduced-motion: reduce)');
  constructor(private readonly context: GameScene) {}

  draw(lesson: Point | null): void {
    const { worldState: w, journey, visuals, flow } = this.context;
    if (!flow.playing) return;
    const index = w.regionIndex;
    const player = visuals.player;
    let target = lesson;
    if (!target && w.area === 'village' && w.villageIndex + 1 < REGIONS.length)
      target = { x: regionStart(w.villageIndex + 1) + 65, y: WORLD_HEIGHT / 2 };
    if (!target && w.area === 'biome') {
      let nearest = Infinity;
      for (const chest of w.chests) {
        if (chest.opened || chest.region !== index || chest.quest === 'training') continue;
        const distance = Math.hypot(chest.x - player.x, chest.y - player.y);
        if (distance < nearest) {
          target = chest;
          nearest = distance;
        }
      }
      if (!target && journey.progress[index].cleared && index < REGIONS.length - 1)
        target = { x: regionEnd(index) + 85, y: WORLD_HEIGHT / 2 };
    }
    if (!target) return;
    const t = this.quiet.matches ? 0 : visuals.animationTime;
    const distance = Math.hypot(target.x - player.x, target.y - player.y);
    const compact = this.context.touch.enabled;
    const range = compact ? 195 : 345;
    if (distance < range + 100 || lesson) {
      this.context.effects.drawCombatImage(
        'waypoint',
        target.x,
        target.y,
        74 + 4 * Math.sin(t * 3),
        t * 0.32,
        0.94,
      );
    }
    if (distance < 65) return;
    const bounds = this.context.world.playerBounds();
    const terrain = this.context.world.activeTerrain();
    const to = clampPoint(target, bounds);
    const key = [
      w.area,
      index,
      w.villageIndex,
      w.interiorRole,
      bounds.left,
      bounds.width,
      terrain.length,
    ].join(':');
    const now = visuals.animationTime;
    if (this.key !== key) {
      this.key = key;
      this.grid = null;
      this.nextUpdate = 0;
    }
    const end = this.path.at(-1);
    if (now >= this.nextUpdate || (end && Math.hypot(end.x - to.x, end.y - to.y) > 32)) {
      this.nextUpdate = now + 0.18;
      // На прямой дороге сетка вовсе не нужна. Не перестраиваем её при каждом шаге.
      this.path = clearLine(player, to, PLAYER_RADIUS, terrain, bounds)
        ? [to]
        : findPath(player, to, (this.grid ??= makeGrid(terrain, bounds, 1, PLAYER_RADIUS)));
    }
    const step = compact ? 43 : 57;
    let along = 0;
    let mark = 53;
    let from: Point = player;
    for (const point of this.path) {
      const dx = point.x - from.x,
        dy = point.y - from.y;
      const length = Math.hypot(dx, dy);
      if (length < 1) continue;
      const angle = Math.atan2(dy, dx);
      while (mark <= along + length && mark <= range) {
        const pulse = this.quiet.matches
          ? 0.65
          : 0.5 + 0.5 * Math.cos((mark / step) * 1.32 - t * 4);
        const offset = Math.min(length, mark - along + pulse * 5);
        const x = from.x + (dx * offset) / length;
        const y = from.y + (dy * offset) / length;
        if (Math.hypot(x - target.x, y - target.y) > 34) {
          const fade = 1 - (0.48 * mark) / range;
          this.context.effects.drawCombatImage(
            'trail-leaf',
            x,
            y,
            (compact ? 30 : 36) + pulse * 8,
            angle,
            fade * (0.77 + 0.23 * pulse),
          );
        }
        mark += step;
      }
      along += length;
      if (along >= range) break;
      from = point;
    }
  }
}
