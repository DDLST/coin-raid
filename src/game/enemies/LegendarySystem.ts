import { BOSS_CONFIG } from '../Constants';
import type { GameScene } from '../GameScene';
import type { Enemy } from './EnemyTypes';
import {
  LEGENDS,
  castTime,
  impactLifetime,
  lastImpact,
  legendaryPattern,
  type Cast,
  type Legend,
} from './LegendaryPatterns';

/** All sources of damage, including weather and periodic mark damage, enter the same phase gate. */
export class LegendarySystem {
  constructor(private readonly game: GameScene) {}

  damage(enemy: Enemy, amount: number, floor = 0): number {
    if (enemy.dead || enemy.legend) return 0;
    const old = enemy.hp;
    enemy.hp = Math.max(floor, old - amount);
    if (
      enemy.kind === 'boss' &&
      !enemy.phase2 &&
      enemy.hp <= enemy.maxHP * BOSS_CONFIG.rageHealthRatio
    ) {
      enemy.hp = Math.min(old, enemy.maxHP * BOSS_CONFIG.rageHealthRatio);
      this.begin(enemy);
    }
    return old - enemy.hp;
  }

  private begin(boss: Enemy) {
    const { worldState, hero, audio, telemetry, effects, ui } = this.game;
    boss.phase2 = true;
    boss.legend = { elapsed: 0, wave: 0, casts: [] };
    boss.mode = 'recover';
    const dx = this.game.visuals.player.x - boss.sprite.x;
    const dy = this.game.visuals.player.y - boss.sprite.y;
    const distance = Math.hypot(dx, dy) || 1;
    boss.aim = { x: dx / distance, y: dy / distance };
    boss.bossPlan = undefined;
    boss.clock = boss.stun = boss.markLeft = boss.recoil = 0;
    boss.voiceLeft = BOSS_CONFIG.rageVoiceDuration;
    if (hero.counterTarget === boss.id) {
      hero.counterTarget = -1;
      hero.counterLeft = 0;
    }
    // Never replace the array while a sigil is iterating it.
    for (const h of worldState.hazards) if (h.ownerId === boss.id || h.environment) h.left = 0;
    ui.hudLeft = 0;
    telemetry.record('phase_changed', { stage: 'boss_enraged' });
    effects.addEffect('ring', boss.sprite, LEGENDS[boss.region].color, 112);
    audio.play(boss.region === 7 ? 'roar' : 'boss');
  }

  private place(boss: Enemy, cast: Cast, age: number) {
    const { warning } = LEGENDS[boss.region];
    for (const attack of legendaryPattern(boss.region, cast)) {
      const span = warning + attack.delay;
      const remaining = span - age;
      if (remaining <= 0 || castTime(boss.region, cast.wave) + span > lastImpact(boss.region))
        continue;
      this.game.worldState.hazards.push({
        x: attack.x,
        y: attack.y,
        region: boss.region,
        radius: attack.radius,
        warning: remaining,
        left: remaining + impactLifetime,
        damage: boss.damage * attack.scale,
        kind: 'boss',
        fired: false,
        bossStrike: attack,
        ownerId: boss.id,
        legendSpan: span,
      });
    }
  }

  restore(boss: Enemy, saved: Legend) {
    boss.legend = { ...saved, casts: saved.casts.slice() };
    boss.phase2 = true;
    boss.mode = 'recover';
    for (const cast of saved.casts)
      this.place(boss, cast, saved.elapsed - castTime(boss.region, cast.wave));
  }

  update(boss: Enemy, dt: number) {
    if (boss.kind !== 'boss') return false;
    if (!boss.phase2 && boss.hp <= boss.maxHP * BOSS_CONFIG.rageHealthRatio) this.begin(boss);
    const state = boss.legend;
    if (!state) return false;
    const { worldState, visuals, audio, effects, ui } = this.game;
    const { duration, color, warning } = LEGENDS[boss.region];
    state.elapsed += dt;
    if (state.elapsed >= duration) {
      boss.legend = undefined;
      boss.mode = 'recover';
      boss.clock = 1.02;
      boss.voiceLeft = 0;
      ui.hudLeft = 0;
      for (const h of worldState.hazards) if (h.ownerId === boss.id) h.left = 0;
      effects.addEffect('ring', boss.sprite, color, 94);
      effects.particles(boss.sprite.x, boss.sprite.y, 18, color);
      audio.play('parry');
      this.game.enemyAttacks.summonMinions(boss, BOSS_CONFIG.rageMinions);
      return true;
    }
    const time = castTime(boss.region, state.wave);
    if (state.elapsed >= time && time + warning <= lastImpact(boss.region)) {
      const cast = { x: visuals.player.x, y: visuals.player.y, wave: state.wave++ };
      state.casts.push(cast);
      if (state.casts.length > 2) state.casts.shift();
      // HazardSystem ticks later in this frame.
      this.place(boss, cast, state.elapsed - time - dt);
      audio.play(boss.region === 7 ? 'meteor' : boss.region === 0 ? 'slash' : 'cast');
    }
    return true;
  }
}
