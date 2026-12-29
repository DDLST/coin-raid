import { EnemyMotion } from './EnemyMotion';
import { drawWard } from './LegendaryRenderer';
import type { Enemy } from '../enemies/EnemyTypes';
import { LEGENDS } from '../enemies/LegendaryPatterns';
import type { AttackWarnings } from './AttackWarnings';
import { enemyStats } from '../enemies/EnemyStats';
import { type GameScene } from '../GameScene';

/** Видимость и позы врагов, предупреждения их атак и полосы здоровья. */
export class EnemyRenderer {
  private readonly motions = new WeakMap<Enemy, EnemyMotion>();
  constructor(private readonly context: GameScene) {}

  draw(warnings: AttackWarnings): void {
    const { worldState, visuals } = this.context;
    const t = visuals.animationTime;
    const g = visuals.combatInk;
    for (const enemy of worldState.enemies) {
      const visible =
        enemy.region === worldState.regionIndex &&
        (worldState.area === 'biome' || worldState.area === 'tutorial') &&
        (worldState.area === 'tutorial') === enemy.training;
      if (!visible || enemy.dead) this.motions.get(enemy)?.hide(enemy);
      if (!visible) {
        enemy.sprite.setVisible(false);
        enemy.shadow.setVisible(false);
        continue;
      }
      if (enemy.dead) {
        continue;
      }
      enemy.sprite.setVisible(true);
      const size = enemyStats(enemy.kind, enemy.region).size;
      const anticipates = enemy.mode === 'windup';
      let motion = this.motions.get(enemy);
      if (!motion) {
        motion = new EnemyMotion(this.context, enemy);
        this.motions.set(enemy, motion);
      }
      const tint =
        enemy.flash > 0 ? 0xdfffe1 : enemy.stun > 0 ? 0x99d1e4 : anticipates ? 0xf1beb6 : 0xffffff;
      const pose = motion.pose(enemy, t, size, tint, visuals.player);
      const { x, y, hit: kick, charge } = pose;

      if (enemy.legend) drawWard(this.context, enemy, pose);
      // A single effect follows the hand, the point of the blade or the dragon's jaw.
      const casts =
        enemy.kind === 'boss' ||
        ['fan', 'breath', 'nova', 'snipe', 'summon', 'curse', 'poison', 'meteor'].includes(
          enemy.move,
        );
      if (casts && enemy.kind !== 'archer' && !enemy.legend && (pose.wind > 0 || kick > 0)) {
        const boss = enemy.kind === 'boss';
        const theme = LEGENDS[enemy.region];
        const angle = Math.atan2(enemy.aim.y, enemy.aim.x);
        const effect = boss ? theme.sigil : this.context.projectiles.enemyProjectileTexture(enemy);
        const strength = Math.min(1, pose.wind + kick);
        const radius =
          (boss ? 0.175 : 0.126) *
          pose.w *
          (0.28 + 0.72 * strength + 0.36 * kick + 0.055 * Math.cos(t * 13));
        const anchor = pose.source;
        this.context.effects.drawCombatImage(
          effect,
          anchor.x,
          anchor.y,
          radius * 2.47,
          angle,
          strength * 0.93,
        );
        if (strength > 0.05) {
          const color = boss
            ? theme.color
            : effect === 'shot-acid'
              ? 0xd1f796
              : effect === 'shot-fire'
                ? 0xffb46a
                : 0xe2c7ff;
          for (let i = 0; i < 4; i++) {
            const a = t * 4 + i * Math.PI * 0.5;
            g.fillStyle(color, strength * 0.83).fillCircle(
              anchor.x + radius * Math.cos(a),
              anchor.y + radius * Math.sin(a),
              1.2 * strength,
            );
          }
        }
      }
      enemy.shadow
        .setPosition(enemy.sprite.x, enemy.sprite.y + size * 0.394)
        .setVisible(true)
        .setScale(1 + charge * 0.26)
        .setAlpha(0.32 - 0.17 * charge);
      if (anticipates) warnings.windup(enemy);
      if (
        enemy.hp < enemy.maxHP &&
        enemy.kind !== 'boss' &&
        enemy.region === worldState.regionIndex
      ) {
        const top = y - size * 0.54 - 6;
        g.fillStyle(0x102a22, 0.8);
        g.fillRect(enemy.sprite.x - 22, top, 44, 4);
        g.fillStyle(0xcc9e9a, 0.9);
        g.fillRect(enemy.sprite.x - 22, top, (44 * enemy.hp) / enemy.maxHP, 4);
      }
      if (enemy.kind === 'boss' && !enemy.legend) {
        // Keep the ring on the ground and the crown above the entire head.
        visuals.warningInk.lineStyle(2, 0xd9bda5, 0.55);
        visuals.warningInk.strokeCircle(enemy.sprite.x, enemy.sprite.y, enemy.radius + 14);
        const top = y - size * 0.54;
        g.lineStyle(2, 0xdfc7a2, 0.8);
        g.beginPath();
        g.moveTo(x - 13, top);
        g.lineTo(x - 12, top - 10);
        g.lineTo(x - 5, top - 5);
        g.lineTo(x, top - 15);
        g.lineTo(x + 5, top - 5);
        g.lineTo(x + 12, top - 10);
        g.lineTo(x + 13, top);
        g.strokePath();
      }
    }
  }
}
