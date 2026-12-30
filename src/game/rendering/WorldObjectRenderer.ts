import { drawArrival } from './LegendaryRenderer';
import { LEGENDS, impactLifetime } from '../enemies/LegendaryPatterns';
import { BOSS_CONFIG, METEOR_WARNING } from '../Constants';
import { type GameScene } from '../GameScene';
import { weaponFor } from '../progression/PlayerProgression';
import type { AttackWarnings } from './AttackWarnings';
import { villagePosition } from '../world/WorldLayout';
import { setBiomeMood } from './Atmosphere';

/** Изображения опасных зон, снарядов, наград и предметов мира. */
export class WorldObjectRenderer {
  constructor(private readonly context: GameScene) {}

  drawBiomeMoods(): void {
    this.context.visuals.gateMist.draw();
    const { worldState, journey } = this.context;
    for (let i = 0; i < worldState.biomeMoods.length; i++) {
      if (worldState.biomeMoods[i]) {
        setBiomeMood(
          worldState.biomeMoods[i],
          journey.progress[i]?.bossDead === true,
          worldState.area === 'interior',
          worldState.area === 'biome' && worldState.regionIndex === i,
        );
      }
    }
  }

  drawHazards(warnings: AttackWarnings): void {
    const { worldState, journey, visuals } = this.context;
    const t = visuals.animationTime;
    const g = visuals.combatInk;
    for (const h of worldState.hazards) {
      if (h.left <= 0) continue;
      if (h.warning > 0 && h.kind !== 'sigil' && !h.environment) {
        warnings.hazard(h);
        if (h.legendSpan && h.bossStrike) drawArrival(this.context, h);
        if (h.kind === 'meteor') {
          const fraction = Math.min(1, h.warning / 1.8);
          this.context.effects.drawCombatImage(
            'fx-meteor',
            h.x - fraction * 105,
            h.y - fraction * 230,
            66,
            0.12,
            0.72,
          );
        }
        continue;
      }
      if (h.kind === 'boss' && h.bossStrike) {
        this.context.bosses.drawBossImpact(
          h.bossStrike,
          h.left,
          h.legendSpan ? impactLifetime : BOSS_CONFIG.hazardLifetime,
          h.legendSpan ? LEGENDS[h.region].color : undefined,
        );
        continue;
      }
      const warning = h.warning > 0;
      const color =
        h.kind === 'sigil'
          ? weaponFor(journey.profile).color
          : h.kind === 'poison'
            ? 0x9eba71
            : h.kind === 'curse'
              ? 0xb19cdb
              : h.kind === 'wave'
                ? 0xe5ca9e
                : h.kind === 'ring'
                  ? 0xb7a5e3
                  : warning
                    ? 0xf38e83
                    : 0xffc485;
      g.fillStyle(color, warning ? 0.1 : 0.19);
      if (h.kind !== 'wave') {
        g.fillCircle(h.x, h.y, h.radius);
      }
      g.lineStyle(warning ? 2 : 3, color, 0.7);
      g.strokeCircle(h.x, h.y, h.radius);
      if (warning) {
        g.lineStyle(1, 0xf2e6bb, 0.55);
        g.strokeCircle(h.x, h.y, h.radius * (1 - Math.min(1, h.warning / 1.7)));
      }
      if (h.kind === 'meteor') {
        const fraction = warning
          ? Math.min(1, h.warning / (h.environment ? METEOR_WARNING : 1.8))
          : 0;
        this.context.effects.drawCombatImage(
          'fx-meteor',
          h.x - fraction * 105,
          h.y - fraction * 230,
          warning ? 92 : 116,
          0.12,
          warning ? 0.9 : Math.max(0, h.left) * 0.7,
        );
      }
      if (h.kind === 'poison' || h.kind === 'curse') {
        this.context.effects.drawCombatImage(
          h.kind === 'poison' ? 'shot-acid' : 'shot-violet',
          h.x,
          h.y,
          50 + Math.sin(t * 5) * 6,
          t * 0.1,
          warning ? 0.35 : 0.6,
        );
      }
    }
  }

  drawProjectiles(): void {
    const { worldState, visuals } = this.context;
    const t = visuals.animationTime;
    const g = visuals.combatInk;
    for (const p of worldState.projectiles) {
      const angle = Math.atan2(p.vy, p.vx);
      const size = p.visual === 'shot-bone' ? 49 : p.visual === 'shot-bat' ? 57 : 44;
      this.context.effects.drawCombatImage(
        p.visual,
        p.x,
        p.y,
        size * (1 + Math.sin(t * 17 + p.x * 0.01) * 0.09),
        angle,
        0.96,
      );
      g.lineStyle(2, p.color, 0.28);
      g.lineBetween(p.x, p.y, p.x - p.vx * 0.07, p.y - p.vy * 0.07);
    }
  }

  drawCollectibles(): void {
    const { worldState, visuals } = this.context;
    const t = visuals.animationTime;
    const g = visuals.combatInk;
    for (const c of worldState.coins) {
      const visible =
        c.region === worldState.regionIndex &&
        (worldState.area === 'biome' || worldState.area === 'tutorial');
      c.sprite.setVisible(visible);
      if (!visible) {
        continue;
      }
      c.sprite
        .setAngle(Math.sin(t * 2 + c.phase) * 9)
        .setScale(45 / 128, (45 / 128) * (0.88 + Math.sin(t * 3 + c.phase) * 0.1));
      const phase = t * 2 + c.phase;
      g.fillStyle(0xbafff9, 0.64);
      g.fillCircle(c.sprite.x + Math.cos(phase) * 13, c.sprite.y + Math.sin(phase) * 7, 1.25);
    }
    for (const c of worldState.chests) {
      c.sprite.setVisible(
        c.region === worldState.regionIndex &&
          (c.quest === 'training' ? worldState.area === 'tutorial' : worldState.area === 'biome'),
      );
      if (c.opened || !c.sprite.visible) {
        continue;
      }
      for (let i = 0; i < 5; i++) {
        const rise = (i / 5 + t * 0.52) % 1;
        g.fillStyle(0xffedab, Math.sin(rise * Math.PI) * 0.94);
        g.fillCircle(c.x + Math.sin(i * 8 + t) * 21, c.y + 4 - rise * 49, 1.6 - rise * 0.6);
      }
    }
    // Firelight rises above the scenery. Keep it inside the current camp.
    if (worldState.area !== 'village' && worldState.area !== 'tutorial') return;
    const camp = villagePosition(worldState.area === 'tutorial' ? -1 : worldState.villageIndex);
    for (const f of worldState.fires) {
      if (Math.abs(f.x - camp.x) > 100) continue;
      if (!f.visible || !this.context.cameras.main.worldView.contains(f.x, f.y)) continue;
      f.setAlpha(0.92 + Math.sin(t * 9) * 0.06).setDisplaySize(64, 64 + Math.sin(t * 10) * 2);
      for (let i = 0; i < 6; i++) {
        const k = (i / 6 + t * 0.56) % 1;
        g.fillStyle(i % 2 ? 0xffb348 : 0xffde87, (1 - k) * 0.88);
        g.fillCircle(
          f.x + Math.sin(t * 2 + i * 4) * (7 + k * 9),
          f.y - 5 - k * 44,
          1.45 - k * 0.65,
        );
      }
    }
  }
}
