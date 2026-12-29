import { MAX_MINIONS, REGIONS, SPAWN_CONFIG, WAVE_FIRST, WAVE_SIZE } from '../Constants';
import { type GameScene } from '../GameScene';
import { enemyStats } from './EnemyStats';

/** Появление волн и босса. Все часы обновляются только во время игры. */
export class EnemySpawnSystem {
  private waveClock = WAVE_FIRST;
  private waveNumber = 0;
  private pressure: 'normal' | 'rage' | 'legend' = 'normal';
  private pruneLeft: number = SPAWN_CONFIG.pruneInterval;

  constructor(private readonly context: GameScene) {}

  reset(bossRegion?: number): void {
    this.waveClock =
      bossRegion === undefined ? WAVE_FIRST : this.waveRules(bossRegion, true).interval;
    this.waveNumber = 0;
    this.pressure = 'normal';
    this.pruneLeft = SPAWN_CONFIG.pruneInterval;
  }

  waveRules(index: number, bossActive: boolean): { cap: number; interval: number } {
    const baseCap = bossActive ? SPAWN_CONFIG.bossBaseCap : SPAWN_CONFIG.baseCap;
    const baseInterval = bossActive ? SPAWN_CONFIG.bossBaseInterval : SPAWN_CONFIG.baseInterval;
    return {
      cap: Math.min(MAX_MINIONS, baseCap + index),
      interval: Math.max(
        SPAWN_CONFIG.minimumInterval,
        baseInterval - index * SPAWN_CONFIG.intervalRegionReduction,
      ),
    };
  }

  updateWaves(dt: number): void {
    const { worldState, journey } = this.context;
    this.pruneLeft -= dt;
    if (this.pruneLeft <= 0) {
      this.pruneLeft = SPAWN_CONFIG.pruneInterval;
      worldState.enemies = worldState.enemies.filter((enemy) => {
        if (!enemy.dead || enemy.sprite.visible) {
          return true;
        }
        enemy.sprite.destroy();
        enemy.shadow.destroy();
        return false;
      });
    }
    const index = worldState.regionIndex;
    const progress = journey.progress[index];
    if (worldState.area !== 'biome' || progress.bossDead) {
      return;
    }
    const boss = worldState.enemies.find((e) => !e.dead && e.region === index && e.kind === 'boss');
    const pressure = boss?.legend ? 'legend' : boss?.phase2 ? 'rage' : 'normal';
    const assault = pressure === 'legend';
    const normal = this.waveRules(index, progress.spawned);
    const interval = assault
      ? 2.3 - index * 0.08
      : boss?.phase2
        ? 4.8 - index * 0.2
        : normal.interval;
    const cap = assault
      ? MAX_MINIONS + index
      : boss?.phase2
        ? Math.min(MAX_MINIONS, 12 + index)
        : normal.cap;
    if (this.pressure !== pressure) {
      this.pressure = pressure;
      this.waveClock = Math.min(this.waveClock, assault ? 0.25 : 1);
    }
    this.waveClock -= dt;
    const active = worldState.enemies.filter(
      (enemy) => enemy.region === index && !enemy.dead && enemy.kind !== 'boss',
    ).length;
    // While full, keep the next wave ready for the first free slot.
    if (active >= cap || (this.waveClock > 0 && (progress.spawned || active > 0))) {
      return;
    }
    this.waveClock = interval;
    this.waveNumber++;
    const roster = REGIONS[worldState.regionIndex].roster.flatMap((g) =>
      Array.from({ length: g.count }, () => g.kind),
    );
    for (let n = 0; n < Math.min(assault ? WAVE_SIZE + 1 : WAVE_SIZE, cap - active); n++) {
      const kind = roster[(this.waveNumber * WAVE_SIZE + n) % roster.length];
      const at = this.context.world.freePosition(
        worldState.regionIndex,
        enemyStats(kind, worldState.regionIndex).radius,
        SPAWN_CONFIG.minionDistance,
      );
      const enemy = this.context.enemies.spawnEnemy(
        kind,
        worldState.regionIndex,
        this.waveNumber + n,
        at,
      );
      enemy.stun = SPAWN_CONFIG.waveStun;
      enemy.clock = SPAWN_CONFIG.firstWaveClock;
      worldState.hazards.push({
        ...at,
        region: worldState.regionIndex,
        radius: SPAWN_CONFIG.warningRadius,
        warning: SPAWN_CONFIG.warningDuration,
        left: SPAWN_CONFIG.warningLifetime,
        damage: 0,
        kind: 'ring',
        fired: false,
      });
      this.context.effects.particles(at.x, at.y, 5, REGIONS[worldState.regionIndex].fog);
    }
  }

  spawnBoss(): void {
    const { worldState } = this.context;
    this.waveClock = this.waveRules(worldState.regionIndex, true).interval;
    const boss = this.context.enemies.spawnEnemy(
      'boss',
      worldState.regionIndex,
      0,
      this.context.world.freePosition(
        worldState.regionIndex,
        enemyStats('boss', worldState.regionIndex).radius,
        SPAWN_CONFIG.bossDistance,
      ),
    );
    boss.voiceLeft = SPAWN_CONFIG.bossVoiceDuration;
    boss.stun = SPAWN_CONFIG.bossStun;
    this.context.bosses.resetBossCountdown();
    this.context.audio.play('boss');
    this.context.audio.play('scream');
    this.context.menu.toast('Хранитель пробудился');
    this.context.cameras.main.shake(180, 0.0025);
    this.context.hud.updateHUD();
  }
}
