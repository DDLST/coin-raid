import { BOSS_SPARKS, COMBAT_CONFIG } from '../Constants';
import { stats } from '../combat/CombatRules';
import { type Enemy } from '../enemies/EnemyTypes';
import { type GameScene } from '../GameScene';

/** Однократная победа над врагом, награда и очистка биома. */
export class EnemyDefeatSystem {
  constructor(private readonly context: GameScene) {}

  killEnemy(enemy: Enemy): void {
    const { hero, worldState, journey } = this.context;
    if (enemy.dead || enemy.legend) {
      return;
    }
    enemy.dead = true;
    // Weather can finish an enemy the player hurt. A purely environmental death
    // still pays out resources and advances the world, but earns no personal score.
    const credited = enemy.hitByPlayer === true;
    let paid = 0;
    let awarded = false;
    if (!enemy.training) {
      if (credited) {
        journey.kills++;
        journey.score += enemy.reward * COMBAT_CONFIG.killScoreMultiplier;
      }
      if (enemy.kind === 'boss') {
        const p = journey.progress[enemy.region];
        p.bossDead = true;
        if (!p.rewarded) {
          paid = this.context.economy.grantCoins(enemy.reward, enemy.region, 'boss', credited);
          journey.profile.skillPoints += BOSS_SPARKS;
          awarded = true;
        }
      } else {
        paid = this.context.economy.grantCoins(enemy.reward, enemy.region, 'enemy', credited);
      }
      if (credited) this.context.quests.onQuestEvent('kill');
      hero.hp = Math.min(
        stats(journey.profile).maxHP,
        hero.hp + journey.profile.upgrades.recovery * COMBAT_CONFIG.recoveryHealPerLevel,
      );
    }
    if (credited) this.context.tutorial.lessonEvent('kill');
    if (enemy.training || paid > 0)
      this.context.effects.popup(
        enemy.sprite.x,
        enemy.sprite.y - 50,
        enemy.training ? 'Учебная победа' : `+${paid} ◈`,
        '#baf3ec',
      );
    this.context.tweens.add({
      targets: enemy.sprite,
      angle: enemy.sprite.flipX ? -85 : 85,
      alpha: 0,
      scaleX: enemy.sprite.scaleX * 0.7,
      scaleY: enemy.sprite.scaleY * 0.7,
      duration: 430,
      onComplete: () => {
        enemy.sprite.setVisible(false);
        enemy.shadow.setVisible(false);
      },
    });
    this.context.effects.particles(enemy.sprite.x, enemy.sprite.y, 12, 0xade2df);
    this.context.achievements.syncAchievements();
    if (enemy.kind === 'boss' && !enemy.training) {
      // Рассеивание свиты не считается победой игрока.
      for (const other of worldState.enemies) {
        if (other.dead || other.region !== enemy.region || other.kind === 'boss') continue;
        other.dead = true;
        this.context.effects.particles(other.sprite.x, other.sprite.y, 4, 0xade2df);
        this.context.tweens.add({
          targets: [other.sprite, other.shadow],
          alpha: 0,
          ease: 'Sine.easeInOut',
          duration: 460,
          onComplete: () => {
            other.sprite.setVisible(false);
            other.shadow.setVisible(false);
          },
        });
      }
      worldState.projectiles = worldState.projectiles.filter(
        (p) => p.region !== enemy.region || p.friendly,
      );
      worldState.hazards = worldState.hazards.filter(
        (h) => h.region !== enemy.region || h.kind === 'sigil',
      );
      this.context.bosses.resetBossCountdown();
      if (awarded) {
        this.context.effects.popup(
          enemy.sprite.x,
          enemy.sprite.y - 105,
          `+${BOSS_SPARKS} ИСКРЫ МАСТЕРСТВА`,
          '#ffe0a0',
        );
      }
      this.context.world.checkProgress();
      if (!journey.progress[enemy.region].cleared) this.context.saves.checkpoint();
    }
  }
}
