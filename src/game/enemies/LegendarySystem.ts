import { BOSS_CONFIG } from '../Constants';
import type { GameScene } from '../GameScene';
import type { Enemy } from './EnemyTypes';
import {
  LEGENDS,
  legendDuration,
  openingHealthRatio,
  type LegendStage,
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
    if (enemy.dead || enemy.legend || amount <= 0) return 0;
    const old = enemy.hp;
    enemy.hp = Math.max(floor, old - amount);
    if (enemy.kind === 'boss') this.checkThresholds(enemy, old);
    return old - enemy.hp;
  }

  private rally(boss: Enemy, active = true) {
    boss.enraged = active;
    for (const e of this.game.worldState.enemies)
      if (!e.dead && e.region === boss.region) e.enraged = active;
  }

  private checkThresholds(boss: Enemy, before: number) {
    if (boss.dead || boss.legend) return;
    // Clamp before evaluating rage, even on lethal damage. Further hits
    // cannot spend the remaining HP until this ward has run its course.
    const first = boss.maxHP * openingHealthRatio;
    if (!boss.openingUsed && !boss.phase2 && boss.hp <= first) {
      boss.hp = Math.min(before, first);
      this.begin(boss, 'opening');
      return;
    }
    const threshold = boss.maxHP * BOSS_CONFIG.legendHealthRatio;
    if (!boss.phase2 && boss.hp <= boss.maxHP * BOSS_CONFIG.rageHealthRatio) {
      boss.phase2 = true;
      this.rally(boss);
      this.game.ui.hudLeft = 0;
      this.game.telemetry.record('phase_changed', { stage: 'boss_enraged' });
      if (boss.hp > threshold) {
        boss.voiceLeft = BOSS_CONFIG.rageVoiceDuration;
        this.game.effects.addEffect('ring', boss.sprite, 0xffaa58, 98);
        this.game.audio.play('roar');
      }
    }
    // The hit crossing 10% pays only the damage above the shield. No queued overflow.
    if (!boss.legendUsed && boss.hp <= threshold) {
      boss.hp = Math.min(before, threshold);
      this.begin(boss, 'final');
    }
  }

  resume(boss: Enemy) {
    if (boss.phase2 || boss.legend) this.rally(boss);
    this.checkThresholds(boss, boss.hp);
  }

  private begin(boss: Enemy, stage: LegendStage) {
    const { worldState, hero, audio, telemetry, effects, ui } = this.game;
    boss.openingUsed = true;
    boss.legendUsed = stage === 'final';
    this.rally(boss);
    boss.legend = { stage, elapsed: 0, wave: 0, casts: [], tookDamage: false };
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
    telemetry.record('legend_started', {});
    effects.addEffect('ring', boss.sprite, LEGENDS[boss.region].color, 112);
    audio.play(boss.region === 7 ? 'roar' : 'boss');
  }

  private place(boss: Enemy, stage: LegendStage, cast: Cast, age: number) {
    const { warning } = LEGENDS[boss.region];
    for (const attack of legendaryPattern(boss.region, cast, stage)) {
      const span = warning + attack.delay;
      const remaining = span - age;
      if (remaining <= 0 || castTime(boss.region, cast.wave) + span > lastImpact(stage)) continue;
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
    boss.openingUsed = true;
    boss.phase2 = boss.legendUsed = saved.stage === 'final';
    this.rally(boss);
    const threshold = boss.phase2 ? BOSS_CONFIG.legendHealthRatio : openingHealthRatio;
    boss.hp = Math.min(boss.hp, boss.maxHP * threshold);
    boss.mode = 'recover';
    for (const cast of saved.casts)
      this.place(boss, saved.stage, cast, saved.elapsed - castTime(boss.region, cast.wave));
  }

  update(boss: Enemy, dt: number) {
    if (boss.kind !== 'boss') return false;
    if (!boss.legendUsed) this.checkThresholds(boss, boss.hp);
    const state = boss.legend;
    if (!state) return false;
    const { worldState, visuals, audio, effects, ui } = this.game;
    const { stage } = state;
    const duration = legendDuration[stage];
    const { color, warning } = LEGENDS[boss.region];
    state.elapsed += dt;
    if (state.elapsed + 1e-9 >= duration) {
      this.game.telemetry.record('legend_survived', { flawless: !state.tookDamage });
      this.game.achievements.survived(state.tookDamage);
      boss.legend = undefined;
      boss.mode = 'recover';
      boss.clock = 1.02;
      boss.voiceLeft = 0;
      ui.hudLeft = 0;
      for (const h of worldState.hazards) if (h.ownerId === boss.id) h.left = 0;
      effects.addEffect('ring', boss.sprite, color, 94);
      effects.particles(boss.sprite.x, boss.sprite.y, 18, color);
      audio.play('parry');
      // The opening assault temporarily empowers the escort. The permanent
      // rage phase still begins at 50% HP, without changing its normal stats.
      if (stage === 'opening') this.rally(boss, false);
      else this.game.enemyAttacks.summonMinions(boss, BOSS_CONFIG.rageMinions);
      return true;
    }
    const time = castTime(boss.region, state.wave);
    if (state.elapsed >= time && time + warning <= lastImpact(stage)) {
      const cast = { x: visuals.player.x, y: visuals.player.y, wave: state.wave++ };
      state.casts.push(cast);
      if (state.casts.length > 2) state.casts.shift();
      // HazardSystem ticks later in this frame.
      this.place(boss, stage, cast, state.elapsed - time - dt);
      audio.play(boss.region === 7 ? 'meteor' : boss.region === 0 ? 'slash' : 'cast');
    }
    return true;
  }
}
