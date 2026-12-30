import {
  BOSS_CONFIG,
  COMBAT_CONFIG,
  PATH_INTERVAL,
  PLAYER_RADIUS,
  PROLOGUE_WIDTH,
  REGIONS,
  SPAWN_CONFIG,
  WORLD_HEIGHT,
} from '../Constants';
import { stats } from '../combat/CombatRules';
import { type GameScene } from '../GameScene';
import {
  type Bounds,
  clampPoint,
  clearLine,
  findPath,
  moveCircle,
  type Point,
} from '../world/Navigation';
import { type EnemyKind } from '../world/WorldLayout';
import { enemyChargeSpeed } from './EnemyAttackGeometry';
import { enemyStats } from './EnemyStats';
import { type Enemy } from './EnemyTypes';

/** Создание противников, выбор цели, поиск пути и обновление поведения. */
export class EnemySystem {
  constructor(private readonly context: GameScene) {}
  predict(enemy: Enemy): Point {
    const { hero, visuals } = this.context;
    const d = Math.hypot(enemy.sprite.x - visuals.player.x, enemy.sprite.y - visuals.player.y);
    const speed = Math.hypot(hero.velocity.x, hero.velocity.y);
    const time = speed ? Math.min(0.6 + (enemy.id % 3) * 0.08, d / 450, 150 / speed) : 0;
    return clampPoint(
      {
        x: visuals.player.x + hero.velocity.x * time,
        y: visuals.player.y + hero.velocity.y * time,
      },
      this.enemyBounds(enemy),
    );
  }
  walkEnemy(enemy: Enemy, target: Point, speed: number, dt: number): void {
    const { worldState } = this.context;
    let aim = target;
    const bounds = this.enemyBounds(enemy);
    const terrain = worldState.terrainByRegion[enemy.region];
    if (!clearLine(enemy.sprite, target, enemy.radius, terrain, bounds)) {
      if (enemy.nextPath <= 0) {
        const grid = this.context.world.navigationGrid(enemy.region, enemy.kind === 'boss');
        enemy.path = findPath(enemy.sprite, target, grid);
        enemy.nextPath = PATH_INTERVAL;
      }
      while (
        enemy.path.length > 1 &&
        (Math.hypot(enemy.sprite.x - enemy.path[0].x, enemy.sprite.y - enemy.path[0].y) < 14 ||
          clearLine(enemy.sprite, enemy.path[1], enemy.radius, terrain, bounds))
      ) {
        enemy.path.shift();
      }
      if (enemy.path.length) {
        aim = enemy.path[0];
      }
    } else {
      enemy.path = [];
      enemy.nextPath = 0;
    }
    const dx = aim.x - enemy.sprite.x;
    const dy = aim.y - enemy.sprite.y;
    const len = Math.hypot(dx, dy) || 1;
    const travel = Math.min(speed * dt, len);
    if (enemy.mode === 'chase') {
      enemy.aim = { x: dx / len, y: dy / len };
    }
    let vx = (dx / len) * travel;
    let vy = (dy / len) * travel;
    // A loose front line keeps the fox visible. Never displace the player,
    // a telegraphed strike, or an enemy already in the middle of a charge.
    if (!enemy.training && enemy.kind !== 'boss' && enemy.mode === 'chase') {
      const steer = (near: Point, space: number, weight: number) => {
        let x = enemy.sprite.x - near.x;
        let y = enemy.sprite.y - near.y;
        const d2 = x * x + y * y;
        if (d2 >= space * space) return;
        if (!d2) {
          x = Math.cos(enemy.id * 2.4);
          y = Math.sin(enemy.id * 2.4);
        }
        const d = Math.sqrt(d2) || 1;
        const push = (speed * dt * weight * (1 - d / space)) / d;
        vx += x * push;
        vy += y * push;
      };
      steer(this.context.visuals.player, 68, 3.3);
      for (const other of worldState.enemies)
        if (other !== enemy && other.region === enemy.region && !other.dead && !other.legend)
          steer(other.sprite, enemy.radius + other.radius + 20, 1.55);
      const scale = Math.min(1, (speed * dt) / (Math.hypot(vx, vy) || 1));
      vx *= scale;
      vy *= scale;
    }
    const moved = moveCircle(enemy.sprite, vx, vy, enemy.radius, terrain, bounds);
    enemy.sprite.setPosition(moved.x, moved.y).setFlipX(dx < 0);
  }
  spawnEnemy(kind: EnemyKind, index: number, variant = 0, point?: Point): Enemy {
    const { worldState, journey } = this.context;
    const r = REGIONS[index];
    const boss = kind === 'boss';
    const parameters = enemyStats(kind, index);
    const pos =
      point ?? this.context.world.freePosition(index, parameters.radius, SPAWN_CONFIG.bossDistance);
    const key = boss ? r.bossTexture : kind;
    const { hp, size } = parameters;
    const sprite = this.context.add
      .image(pos.x, pos.y, key)
      .setDisplaySize(size, size)
      .setDepth(20 + pos.y * 0.01);
    const shadow = this.context.add
      .ellipse(
        pos.x,
        pos.y + (boss ? 36 : 21),
        boss ? 66 : kind === 'dragon' ? 53 : 35,
        boss ? 22 : 14,
        0x092a27,
        0.32,
      )
      .setDepth(8);
    const enemy: Enemy = {
      id: journey.nextId++,
      region: index,
      kind,
      variant,
      sprite,
      shadow,
      hp,
      maxHP: hp,
      radius: parameters.radius,
      damage: parameters.damage,
      reward: parameters.reward,
      speed: parameters.speed,
      mode: 'chase',
      clock: 1.7 + variant * 0.22,
      nextPath: 0,
      path: [],
      aim: { x: 1, y: 0 },
      target: { ...pos },
      hasHit: false,
      stun: 0,
      flash: 0,
      phase2: false,
      openingUsed: false,
      legendUsed: false,
      enraged: worldState.enemies.some(
        (e) => !e.dead && e.region === index && e.kind === 'boss' && (e.phase2 || !!e.legend),
      ),
      dead: false,
      move: 'slash',
      moveIndex: variant,
      training: false,
      chain: 0,
      markLeft: 0,
      markTick: 1,
      recoil: 0,
      voiceLeft: 0,
    };
    worldState.enemies.push(enemy);
    return enemy;
  }

  updateEnemies(dt: number): void {
    const { worldState, journey, visuals } = this.context;
    for (const enemy of [...worldState.enemies]) {
      if (
        enemy.dead ||
        enemy.region !== worldState.regionIndex ||
        (worldState.area !== 'biome' && worldState.area !== 'tutorial') ||
        (worldState.area === 'tutorial') !== enemy.training
      ) {
        continue;
      }
      enemy.recoil = Math.max(0, enemy.recoil - dt);
      enemy.voiceLeft = Math.max(0, enemy.voiceLeft - dt);
      enemy.stun = Math.max(0, enemy.stun - dt);
      enemy.flash = Math.max(0, enemy.flash - dt);
      enemy.nextPath -= dt;
      if (this.context.legends.update(enemy, dt)) continue;
      if (enemy.markLeft > 0) {
        enemy.markLeft -= dt;
        enemy.markTick -= dt;
        if (enemy.markTick <= 0) {
          enemy.markTick = COMBAT_CONFIG.markInterval;
          const damage = this.context.legends.damage(
            enemy,
            stats(journey.profile).damage * COMBAT_CONFIG.markDamageScale,
          );
          if (damage > 0) enemy.hitByPlayer = true;
          enemy.flash = 0.1;
          this.context.effects.particles(enemy.sprite.x, enemy.sprite.y, 3, 0xc3abff);
          if (enemy.hp === 0) {
            this.context.defeats.killEnemy(enemy);
          }
        }
      }
      if (enemy.dead) {
        continue;
      }
      if (enemy.legend || enemy.stun > 0) {
        continue;
      }
      // Оглушение, урон от метки и эффекты продолжают идти в реальном игровом времени.
      const tempo = enemy.kind === 'boss' ? BOSS_CONFIG.tempo : enemy.enraged ? 1.22 : 1;
      enemy.clock -= dt * tempo;
      const bounds = this.enemyBounds(enemy);
      const distance = Math.hypot(
        visuals.player.x - enemy.sprite.x,
        visuals.player.y - enemy.sprite.y,
      );
      if (
        visuals.player.x < bounds.left! ||
        visuals.player.x > bounds.width - bounds.margin ||
        distance > 1100
      ) {
        continue;
      }
      const slow = this.context.weather.groundSpeed(enemy.sprite, false);

      if (enemy.mode === 'windup') {
        if (enemy.clock <= 0) {
          this.context.enemyAttacks.executeEnemyAttack(enemy);
        }
        continue;
      }
      if (enemy.mode === 'charge') {
        const speed = enemyChargeSpeed(enemy.kind, enemy.phase2) * slow * tempo;
        const moved = moveCircle(
          enemy.sprite,
          enemy.aim.x * speed * dt,
          enemy.aim.y * speed * dt,
          enemy.radius,
          worldState.terrainByRegion[enemy.region],
          bounds,
        );
        enemy.sprite.setPosition(moved.x, moved.y).setFlipX(enemy.aim.x < 0);
        if (
          !enemy.hasHit &&
          Math.hypot(enemy.sprite.x - visuals.player.x, enemy.sprite.y - visuals.player.y) <
            enemy.radius + PLAYER_RADIUS + 9 &&
          clearLine(
            enemy.sprite,
            visuals.player,
            3,
            worldState.terrainByRegion[enemy.region],
            bounds,
          )
        ) {
          this.context.player.damagePlayer(enemy.damage, enemy.sprite, false, enemy);
          enemy.hasHit = true;
        }
        if (enemy.clock <= 0) {
          enemy.mode = 'recover';
          enemy.clock = enemy.kind === 'boss' ? (enemy.phase2 ? 0.64 : 0.95) : 0.85;
        }
        continue;
      }
      if (enemy.mode === 'recover') {
        if (enemy.clock <= 0) {
          enemy.mode = 'chase';
          enemy.clock =
            enemy.kind === 'boss'
              ? enemy.phase2
                ? 0.8
                : 1.2
              : enemy.kind === 'necromancer'
                ? 1.9
                : Math.max(0.5, 0.88 - enemy.region * 0.06);
        }
        continue;
      }
      const ranged =
        enemy.kind === 'archer' ||
        enemy.kind === 'alchemist' ||
        enemy.kind === 'necromancer' ||
        enemy.kind === 'dragon' ||
        enemy.kind === 'wraith' ||
        (enemy.kind === 'boss' &&
          (REGIONS[enemy.region].bossTexture === 'necromancer' ||
            REGIONS[enemy.region].bossTexture === 'dragon'));
      const travelSpeed = enemy.speed * (enemy.phase2 ? 1.14 : enemy.enraged ? 1.18 : 1) * slow;
      if (ranged && distance < 200) {
        const dx = enemy.sprite.x - visuals.player.x;
        const dy = enemy.sprite.y - visuals.player.y;
        const len = Math.hypot(dx, dy) || 1;
        this.walkEnemy(
          enemy,
          clampPoint(
            {
              x: enemy.sprite.x + (dx / len) * 150,
              y: enemy.sprite.y + (dy / len) * 150,
            },
            bounds,
          ),
          travelSpeed,
          dt,
        );
      } else if (!ranged || distance > 350) {
        let target = this.predict(enemy);
        if (enemy.kind === 'skeleton' && distance > 120) {
          const a = Math.atan2(target.y - enemy.sprite.y, target.x - enemy.sprite.x);
          const side = Math.sin(enemy.id * 3 + journey.elapsed * 0.8) * 55;
          target = clampPoint(
            {
              x: target.x - Math.sin(a) * side,
              y: target.y + Math.cos(a) * side,
            },
            bounds,
          );
        }
        this.walkEnemy(enemy, target, travelSpeed, dt);
      }
      const reach =
        enemy.kind === 'boss'
          ? 640
          : enemy.kind === 'necromancer' ||
              enemy.kind === 'dragon' ||
              enemy.kind === 'archer' ||
              enemy.kind === 'alchemist'
            ? 520
            : enemy.kind === 'wraith'
              ? 400
              : enemy.kind === 'vampire' || enemy.kind === 'shade' || enemy.kind === 'gargoyle'
                ? 300
                : enemy.kind === 'knight'
                  ? 210
                  : enemy.kind === 'zombie'
                    ? 125
                    : 110;
      if (enemy.clock <= 0 && distance < reach) {
        this.context.enemyAttacks.startEnemyAttack(enemy);
      }
    }
  }

  enemyBounds(enemy: Enemy): Bounds {
    return enemy.training
      ? {
          width: PROLOGUE_WIDTH - 20,
          height: WORLD_HEIGHT,
          margin: 35,
          top: 65,
          left: 35,
        }
      : this.context.world.regionBounds(enemy.region);
  }
}
