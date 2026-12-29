import { expireBlessing } from '../player/Blessing';
import Phaser from 'phaser';
import {
  GAME_CONFIG,
  PROLOGUE_WIDTH,
  REGIONS,
  ROAD_WIDTH,
  VILLAGE_NAMES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../Constants';
import { stats } from '../combat/CombatRules';
import { type GameScene } from '../GameScene';
import { newQuests } from '../quests/TrialRules';
import { housePoint, interiorBounds, interiorObstacles } from '../village/VillageLayout';
import {
  type Bounds,
  clampPoint,
  freePoint,
  makeGrid,
  type NavGrid,
  type Point,
  type Terrain,
} from './Navigation';
import { regionEnd, regionStart, villagePosition } from './WorldLayout';

/** Границы, переходы между областями, камера, контрольные точки и возрождение. */
export class WorldSystem {
  constructor(private readonly context: GameScene) {}
  regionBounds(index: number): Bounds {
    return {
      width: regionEnd(index),
      height: WORLD_HEIGHT,
      margin: 35,
      top: 65,
      left: regionStart(index) + 35,
    };
  }
  navigationGrid(index: number, large = false): NavGrid {
    const { worldState } = this.context;
    const grids = large ? worldState.bossNav : worldState.nav;
    return (grids[index] ??= makeGrid(
      worldState.terrainByRegion[index],
      this.regionBounds(index),
      1,
      large ? 35 : 20,
    ));
  }
  playerBounds(): Bounds {
    const { worldState, journey } = this.context;
    if (worldState.area === 'interior') {
      return interiorBounds(
        housePoint(worldState.villageIndex, worldState.interiorRole ?? 'smith'),
      );
    }
    if (worldState.area !== 'biome') {
      return {
        gates:
          worldState.area === 'tutorial'
            ? undefined
            : worldState.villageIndex < 0
              ? [regionStart(0)]
              : [regionEnd(worldState.villageIndex), regionStart(worldState.villageIndex + 1)],
        width:
          worldState.area === 'tutorial'
            ? PROLOGUE_WIDTH - 20
            : regionStart(worldState.villageIndex + 1) + 100,
        height: WORLD_HEIGHT,
        margin: 35,
        top: 65,
        left:
          worldState.villageIndex < 0
            ? 35
            : journey.progress[worldState.villageIndex]?.cleared
              ? regionEnd(worldState.villageIndex) - 140
              : regionEnd(worldState.villageIndex) + 25,
      };
    }
    const p = journey.progress[worldState.regionIndex];
    return {
      gates: [regionStart(worldState.regionIndex), regionEnd(worldState.regionIndex)],
      width: p.cleared
        ? Math.min(WORLD_WIDTH, regionEnd(worldState.regionIndex) + ROAD_WIDTH + 105)
        : regionEnd(worldState.regionIndex),
      height: WORLD_HEIGHT,
      margin: 35,
      top: 65,
      left: p.bossDead
        ? worldState.regionIndex === 0
          ? 35
          : regionEnd(worldState.regionIndex - 1) + 25
        : regionStart(worldState.regionIndex) + 35,
    };
  }
  activeTerrain(): Terrain[] {
    const { worldState } = this.context;
    return worldState.area === 'interior'
      ? interiorObstacles(housePoint(worldState.villageIndex, worldState.interiorRole ?? 'smith'))
      : worldState.terrain;
  }
  configureCamera(): void {
    const { worldState, visuals } = this.context;
    const cam = this.context.cameras.main;
    cam.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    const { width, height } = this.context.scale;
    const touch = this.context.touch.enabled;
    cam.setZoom(
      touch
        ? worldState.area === 'interior'
          ? Math.min(1.4, width / 500, height / 425)
          : Math.max(height / WORLD_HEIGHT, width > height ? 0.64 : 0.72)
        : worldState.area === 'interior'
          ? Math.min(1.7, this.context.scale.height / 430)
          : Math.max(
              this.context.scale.width < 700 ? 0.82 : 1,
              this.context.scale.height / WORLD_HEIGHT,
            ),
    );
    if (worldState.area === 'interior') {
      const at = housePoint(worldState.villageIndex, worldState.interiorRole ?? 'smith');
      cam.stopFollow();
      cam.centerOn(at.x, at.y + 5);
    } else if (visuals.player) {
      cam.startFollow(visuals.player, true, 0.11, 0.11);
    }
  }
  freePosition(index: number, radius: number, away = 0): Point {
    const { worldState, visuals } = this.context;
    const bounds = this.regionBounds(index);
    const terrain = worldState.terrainByRegion[index];
    for (let n = 0; n < 100; n++) {
      const point = {
        x: Phaser.Math.FloatBetween(regionStart(index) + 110, regionEnd(index) - 105),
        y: Phaser.Math.FloatBetween(140, WORLD_HEIGHT - 130),
      };
      if (
        freePoint(point, radius + 8, terrain, bounds) &&
        Math.hypot(point.x - visuals.player.x, point.y - visuals.player.y) > away
      ) {
        return point;
      }
    }
    const grid = this.navigationGrid(index, radius > 25);
    const id = grid.free.findIndex(Boolean);
    return {
      x: grid.originX + ((id % grid.cols) + 0.5) * grid.cell,
      y: (Math.floor(id / grid.cols) + 0.5) * grid.cell,
    };
  }
  clearActors(): void {
    this.context.projectiles.reset();
    this.context.hazards.reset();
    this.context.effects.reset();
    const { hero, worldState, visuals } = this.context;
    this.context.story.clearReaper();
    this.context.actors.hideArms();
    visuals.weaponTrail = [];
    for (const image of visuals.attackImages) {
      image.setVisible(false);
    }
    visuals.warningInk.clear();
    for (const image of visuals.warningImages) image.setVisible(false);
    this.context.village.clearInterior();
    hero.counterTarget = -1;
    hero.counterLeft = 0;
    hero.counterStrike = false;
    hero.activeSkill = null;
    hero.skillCooldowns = {};
    hero.shieldLeft = 0;
    visuals.effects = [];
    for (const e of worldState.enemies) {
      this.context.tweens.killTweensOf(e.sprite);
      e.sprite.destroy();
      e.shadow.destroy();
    }
    for (const c of worldState.coins) {
      c.sprite.destroy();
    }
    for (const c of worldState.chests) {
      c.sprite.destroy();
    }
    worldState.enemies = [];
    worldState.coins = [];
    worldState.chests = [];
    hero.ultimateLeft = 0;
  }
  startRegion(index: number, respawn = false, preserve = false): void {
    const { hero, worldState, journey, ui, visuals } = this.context;
    this.context.village.clearInterior();
    this.context.scenery.ensureRegionArt(index);
    this.context.scenery.ensureVillageArt(index - 1);
    this.context.scenery.ensureVillageArt(index);
    this.context.bosses.resetBossCountdown();
    worldState.area = 'biome';
    worldState.regionIndex = index;
    this.configureCamera();
    this.context.enemySpawner.reset();
    this.context.music.reset();
    this.context.element('training-panel').hidden = true;
    this.context.tutorial.updateTeachingUI();
    if (!preserve) {
      journey.progress[index] = {
        coins: 0,
        elapsed: journey.progress[index]?.elapsed ?? 0,
        spawned: false,
        bossDead: false,
        cleared: false,
        income: journey.progress[index]?.income ?? 0,
        rewarded: journey.progress[index]?.rewarded ?? false,
      };
      const old = journey.quests[index];
      journey.quests[index] = newQuests(index).map(
        (q) => old?.find((v) => v.id === q.id && v.complete) ?? q,
      );
      for (const e of worldState.enemies.filter((e) => e.region === index)) {
        this.context.tweens.killTweensOf(e.sprite);
        e.sprite.destroy();
        e.shadow.destroy();
      }
      worldState.enemies = worldState.enemies.filter((e) => e.region !== index);
      for (const c of worldState.coins.filter((c) => c.region === index)) {
        c.sprite.destroy();
      }
      worldState.coins = worldState.coins.filter((c) => c.region !== index);
      for (const group of REGIONS[index].roster) {
        for (let n = 0; n < group.count; n++) {
          this.context.enemies.spawnEnemy(group.kind, index, n);
        }
      }
      for (let n = 0; n < 7; n++) {
        this.context.economy.spawnCoin(index, n === 0);
      }
    }
    journey.quests[index][0].discovered = true;
    this.context.projectiles.reset();
    this.context.hazards.reset();
    visuals.effects = [];
    hero.guardLeft = 0;
    hero.counterLeft = 0;
    hero.counterTarget = -1;
    hero.counterStrike = false;
    hero.activeSkill = null;
    hero.shieldLeft = 0;
    hero.combo = 0;
    hero.lastAttack = journey.elapsed - 10;
    hero.healWait = 0;
    hero.regenDelay = 0;
    this.context.weather.resetWeather();
    this.context.controls.resetInput(!respawn && this.context.flow.playing);
    ui.mouse = null;
    hero.attackTime = -1;
    hero.ultimateLeft = 0;
    hero.ultimate = 0;
    hero.dodgeLeft = 0;
    hero.dodgeWait = 0;
    hero.hurtLeft = GAME_CONFIG.initialProtection;
    hero.hurtFlash = 0;
    hero.face = 0;
    hero.movement = { x: 1, y: 0 };
    hero.armed = preserve && journey.progress[index].coins >= REGIONS[index].awaken;
    journey.profile.blade = hero.armed;
    visuals.player
      .setTexture(journey.profile.skin)
      .setAlpha(1)
      .clearTint()
      .setAngle(0)
      .setScale(72 / 128)
      .setFlipX(false);
    if (respawn) {
      visuals.player.setPosition(regionStart(index) + 100, GAME_CONFIG.firstRegionY);
    }
    const at = clampPoint(visuals.player, this.playerBounds());
    visuals.player.setPosition(at.x, at.y);
    this.context.cameras.main.centerOn(at.x, at.y);
    this.context.flow.transitionTo('playing');
    this.context.audio.setRegion(index);
    this.context.actors.drawGates();
    this.context.actors.drawActors();
    this.context.hud.updateHUD();
    if (!respawn && !preserve) {
      this.context.story.beginIntro(true);
    }
  }
  reachCheckpoint(name: string): void {
    const { ui } = this.context;
    this.context.element('checkpoint-name').textContent = name;
    this.context.element('checkpoint-banner').hidden = false;
    ui.checkpointBannerLeft = GAME_CONFIG.checkpointDuration;
    this.context.audio.play('checkpoint');
  }
  respawn(): void {
    const { hero, worldState, journey, visuals } = this.context;
    const index = worldState.regionIndex;
    const done = { ...journey.progress[index] };
    const tutorial = worldState.area === 'tutorial';
    if (tutorial) {
      hero.hp = stats(journey.profile).maxHP;
      visuals.player.setPosition(210, 550);
      this.context.flow.transitionTo('playing');
      visuals.player.setAlpha(1).setAngle(0);
      hero.hurtLeft = GAME_CONFIG.initialProtection;
      this.context.menu.toast('Учебный костёр вернул тебя. Продолжай текущий урок.');
      return;
    }
    if (!done.cleared) {
      this.context.loot.resetAttemptRewards(index);
      this.startRegion(index, true);
    } else {
      journey.progress[index] = done;
    }
    this.startVillage(worldState.lastVillage, true);
    this.context.achievements.syncAchievements();
    this.context.saves.checkpoint();
    this.context.menu.toast(
      done.cleared
        ? 'Ты вернулся к костру. Очищенные земли доступны для исследования.'
        : 'Ты у последнего костра. Сила биома сброшена. Вещи и кошелёк сохранены. Иди на восток, чтобы попробовать снова.',
    );
  }
  checkProgress(): void {
    const { worldState, journey, visuals } = this.context;
    if (worldState.area === 'tutorial' || worldState.area === 'interior') {
      return;
    }
    if (worldState.area === 'village') {
      if (
        worldState.villageIndex >= 0 &&
        journey.progress[worldState.villageIndex].cleared &&
        visuals.player.x < regionEnd(worldState.villageIndex) - 45
      ) {
        this.startRegion(worldState.villageIndex, false, true);
        return;
      }
      const next = worldState.villageIndex + 1;
      if (next < REGIONS.length && visuals.player.x >= regionStart(next) + 45) {
        const p = journey.progress[next];
        // Время учитывает все попытки. После смерти для новой попытки важна сила, а не время.
        this.startRegion(next, false, p.coins > 0 || p.spawned || p.bossDead);
      }
      return;
    }
    const p = journey.progress[worldState.regionIndex];
    if (!p.cleared && p.coins >= REGIONS[worldState.regionIndex].coins && p.bossDead) {
      p.cleared = true;
      this.context.achievements.cleared(worldState.regionIndex);
      expireBlessing(this.context, worldState.regionIndex);
      this.context.saves.checkpoint();
      this.context.hud.announceClear(worldState.regionIndex);
      this.context.telemetry.record('biome_cleared', {});
      this.context.scenery.ensureVillageArt(worldState.regionIndex);
      this.context.weather.resetWeather();
      this.context.actors.drawGates();
      this.context.actors.drawActors();
      if (worldState.regionIndex === REGIONS.length - 1) {
        this.context.telemetry.finishJourney('victory');
        this.context.story.beginStory(true);
        return;
      }
    }
    if (
      p.cleared &&
      worldState.regionIndex < REGIONS.length - 1 &&
      visuals.player.x >= regionEnd(worldState.regionIndex) + 70
    ) {
      this.startVillage(worldState.regionIndex);
      return;
    }
    if (p.bossDead && visuals.player.x < regionStart(worldState.regionIndex) - 55) {
      this.startVillage(worldState.regionIndex - 1);
    }
  }
  startVillage(index: number, revive = false, announceRevival = true): void {
    const { hero, worldState, journey, visuals } = this.context;
    // Урок заканчивается в этой же деревне. Лис уже у ворот, камера уже следует за ним.
    const finishingTutorial = !revive && worldState.area === 'tutorial';
    this.context.village.clearInterior();
    this.context.scenery.ensureVillageArt(index);
    if (index + 1 < REGIONS.length) this.context.scenery.ensureRegionArt(index + 1);
    this.context.bosses.resetBossCountdown();
    worldState.area = 'village';
    worldState.villageIndex = index;
    worldState.lastVillage = index;
    worldState.regionIndex = Math.min(REGIONS.length - 1, index + 1);
    this.context.flow.transitionTo('playing');
    hero.armed = true;
    journey.profile.blade = true;
    this.context.projectiles.reset();
    this.context.hazards.reset();
    hero.attackTime = -1;
    hero.ultimateLeft = 0;
    hero.guardLeft = 0;
    hero.counterLeft = 0;
    hero.counterTarget = -1;
    hero.counterStrike = false;
    hero.activeSkill = null;
    hero.shieldLeft = 0;
    this.context.weather.resetWeather();
    if (!finishingTutorial) this.context.controls.resetInput(!revive && this.context.flow.playing);
    visuals.sword.setVisible(true);
    this.context.element('training-panel').hidden = true;
    const center = villagePosition(index);
    journey.checkpoint = { x: center.x + 15, y: center.y + 95 };
    if (revive) {
      visuals.player
        .setPosition(journey.checkpoint.x, journey.checkpoint.y)
        .setAlpha(1)
        .setAngle(0)
        .clearTint();
    }
    const firstVisit = !journey.campVisits.has(index);
    if (firstVisit || revive || finishingTutorial) {
      const { maxHP, maxStamina, flasks } = stats(journey.profile);
      hero.hp = maxHP;
      hero.stamina = maxStamina;
      hero.flasks = flasks;
    }
    if (revive || finishingTutorial) hero.hurtLeft = GAME_CONFIG.initialProtection;
    if (firstVisit) {
      journey.campVisits.add(index);
      this.reachCheckpoint(VILLAGE_NAMES[index + 1]);
    } else if (revive && announceRevival) {
      this.reachCheckpoint(`Возрождение · ${VILLAGE_NAMES[index + 1]}`);
    }
    this.context.audio.setRegion(worldState.regionIndex);
    if (!finishingTutorial) {
      this.configureCamera();
      this.context.cameras.main.centerOn(visuals.player.x, visuals.player.y);
    }
    this.context.menu.syncGuide();
    this.context.actors.drawGates();
    this.context.actors.drawActors();
    this.context.hud.updateHUD();
    if (!revive) this.context.saves.checkpoint();
  }
  freeNear(at: Point): Point {
    const { worldState } = this.context;
    const terrain = worldState.terrainByRegion[worldState.regionIndex];
    const bounds = this.regionBounds(worldState.regionIndex);
    if (freePoint(at, 25, terrain, bounds)) {
      return at;
    }
    const grid = this.navigationGrid(worldState.regionIndex);
    let result = at;
    let distance = Infinity;
    grid.free.forEach((free, i) => {
      if (!free) {
        return;
      }
      const p = {
        x: grid.originX + ((i % grid.cols) + 0.5) * grid.cell,
        y: (Math.floor(i / grid.cols) + 0.5) * grid.cell,
      };
      const d = Phaser.Math.Distance.Between(at.x, at.y, p.x, p.y);
      if (d < distance) {
        distance = d;
        result = p;
      }
    });
    return result;
  }
}
