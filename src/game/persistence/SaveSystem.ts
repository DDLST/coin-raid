import { GAME_CONFIG, LESSONS, REGIONS, TUTORIAL_CONFIG } from '../Constants';
import { stats } from '../combat/CombatRules';
import { type GameScene } from '../GameScene';
import { INTERIOR_ATLAS_KEY, loadInteriorArtwork } from '../rendering/ArtworkAssets';
import { trainingEnemyParameters } from '../story/TrainingEnemyRules';
import { preferredAudio } from '../ui/UserSettings';
import { clampPoint } from '../world/Navigation';
import { villagePosition } from '../world/WorldLayout';
import { saves, type Slot } from './SaveSlots';
import { type Snapshot } from './SaveSchema';

/** Меню, ручная запись и отдельные контрольные точки. */
export class SaveSystem {
  private interiorLoadRevision: number | null = null;

  constructor(private readonly context: GameScene) {}
  get canPersist() {
    return saves.canPersist;
  }
  get notice() {
    return saves.notice;
  }
  initialize(): void {
    this.context.journey.saved = saves.read();
    saves.inJourney = () => this.context.flow.state !== 'ready';
    saves.changed = () => this.refreshSaveUI();
  }
  remove(slot: Slot): void {
    if (!saves.read(slot)) return;
    saves.save(slot, null);
    this.context.journey.saved = saves.read();
    this.refreshSaveUI();
    this.context.menu.toast('Запись удалена из игры. ' + saves.notice);
  }
  refreshSaveUI(): void {
    const { journey, flow } = this.context;
    if (flow.state === 'ready') {
      journey.saved = saves.read();
      saves.reviewAtTitle();
    }
    const loading = this.interiorLoadRevision === flow.revision;
    const canPersist = this.canPersist;
    this.context.element('save-button').hidden = !canPersist;
    const load = this.context.element<HTMLButtonElement>('load-button');
    load.disabled = loading || !journey.saved;
    load.hidden = !canPersist && !journey.saved;
    this.context.element('save-slots').hidden = !canPersist;
    const startButton = this.context.element<HTMLButtonElement>('load-start');
    startButton.hidden = flow.state !== 'ready' || !journey.saved;
    startButton.disabled = loading || !journey.saved;
    for (const slot of ['manual', 'auto'] as const) {
      const date = saves.date(slot);
      const restore = this.context.element<HTMLButtonElement>('restore-' + slot);
      restore.textContent = (slot === 'manual' ? 'Ручное' : 'Авто') + ' · ' + date;
      restore.hidden = !date;
      restore.disabled = loading;
      this.context.element('delete-' + slot).hidden = !date;
    }
    if (flow.state === 'ready' && !loading)
      this.context.element('title-status').textContent = saves.notice;
    this.context.element('save-status').textContent = loading
      ? 'Подготовка интерьера…'
      : !canPersist
        ? saves.notice
        : (journey.saved
            ? (saves.latest === 'auto' ? 'Авто' : 'Ручное') +
              ' · ' +
              saves.date(saves.latest) +
              '. '
            : 'Автозапись после босса и в деревне. ') + saves.notice;
  }
  snapshot(): Snapshot {
    const { hero, worldState, journey, visuals } = this.context;
    return {
      version: 7,
      manual: true,
      savedAt: new Date().toISOString(),
      profile: journey.profile,
      region: worldState.regionIndex,
      progress: journey.progress,
      player: {
        x: visuals.player.x,
        y: visuals.player.y,
      },
      checkpoint: journey.checkpoint,
      hp: hero.hp,
      stamina: hero.stamina,
      flasks: hero.flasks,
      armed: hero.armed,
      ultimate: hero.ultimate,
      elapsed: journey.elapsed,
      score: journey.score,
      kills: journey.kills,
      deaths: journey.deaths,
      enemies: worldState.enemies
        .filter((e) => !e.dead)
        .map((e) => ({
          kind: e.kind,
          region: e.region,
          x: e.sprite.x,
          y: e.sprite.y,
          hp: e.hp,
          hitByPlayer: e.hitByPlayer,
          phase2: e.phase2,
          openingUsed: e.openingUsed,
          legendUsed: e.legendUsed,
          legend: e.legend ? { ...e.legend, casts: e.legend.casts.slice() } : undefined,
          variant: e.variant,
          training: e.training,
        })),
      coins: worldState.coins.map((c) => ({
        x: c.sprite.x,
        y: c.sprite.y,
        region: c.region,
      })),
      quests: journey.quests,
      chests: worldState.chests.map((c) => ({
        x: c.x,
        y: c.y,
        region: c.region,
        quest: c.quest,
        opened: c.opened,
      })),
      audio: { ...this.context.audio.settings },
      area: worldState.area,
      villageIndex: worldState.villageIndex,
      lastVillage: worldState.lastVillage,
      lesson: journey.lessonIndex,
      practiceElapsed: this.context.tutorial.practicing ? this.context.tutorial.practiceElapsed : 0,
      lessonProgress: journey.lessonProgress,
      tutorialCompleted: journey.tutorialCompleted,
      villages: [...journey.campVisits],
      interiorRole: worldState.interiorRole,
      interiorReturn: worldState.interiorReturn,
      migrated: false,
    };
  }
  saveProgress(): boolean {
    const { journey } = this.context;
    if (
      this.context.flow.state !== 'menu' &&
      this.context.flow.state !== 'paused' &&
      this.context.flow.state !== 'won' &&
      this.context.flow.state !== 'confirm'
    ) {
      return false;
    }
    if (!this.canPersist) {
      this.refreshSaveUI();
      return false;
    }
    const attempted = this.write('manual');
    journey.dirty = !journey.storageAvailable;
    return attempted;
  }
  async finishSave() {
    if (!this.saveProgress()) return false;
    // When localStorage is blocked, a queued write alone cannot confirm a save.
    return this.context.journey.storageAvailable || saves.confirmed();
  }
  checkpoint(): void {
    const { hero, worldState } = this.context;
    const inShop = worldState.area === 'interior' && worldState.interiorReturn === 'village';
    if (hero.hp <= 0 || (!inShop && worldState.area !== 'village' && worldState.area !== 'biome'))
      return;
    this.write('auto');
  }
  private write(slot: Slot) {
    const { journey } = this.context;
    try {
      journey.storageAvailable = saves.save(slot, this.snapshot());
      journey.saved = saves.read();
      this.refreshSaveUI();
      if (slot === 'manual' && this.context.flow.state !== 'confirm')
        this.context.menu.toast(
          journey.storageAvailable ? 'Сохранено на устройстве. ' + saves.notice : saves.notice,
        );
      return true;
    } catch {
      journey.storageAvailable = false;
      saves.notice = 'Запись не удалась. Попробуй сохранить ещё раз.';
      if (this.context.flow.state !== 'confirm') this.context.menu.toast(saves.notice);
      return false;
    }
  }
  loadProgress(slot?: Slot): void {
    const { journey, flow, textures } = this.context;
    if (this.interiorLoadRevision === flow.revision) return;
    const saved = saves.read(slot);
    if (!saved) {
      journey.saved = saves.read();
      this.refreshSaveUI();
      const message = 'Нет доступного сохранения.';
      if (this.context.flow.state === 'ready') {
        this.context.element('title-status').textContent = message;
      } else {
        this.context.menu.toast(message);
      }
      return;
    }
    this.context.audio.unlock();
    if (saved.area === 'interior' && saved.interiorRole && !textures.exists(INTERIOR_ATLAS_KEY)) {
      this.loadSavedInterior(saved);
      return;
    }
    this.applyProgress(saved);
  }

  private loadSavedInterior(saved: Snapshot): void {
    const { flow, journey } = this.context;
    const revision = flow.revision;
    const previousSave = journey.saved;
    this.interiorLoadRevision = revision;
    this.refreshSaveUI();
    if (flow.state === 'ready') {
      this.context.element('title-status').textContent = 'Подготовка интерьера…';
    }
    const finish = () => {
      if (this.interiorLoadRevision !== revision) {
        return false;
      }
      this.interiorLoadRevision = null;
      if (flow.revision !== revision) {
        return false;
      }
      this.refreshSaveUI();
      return journey.saved === previousSave;
    };
    void loadInteriorArtwork(this.context).then(
      () => {
        if (finish()) {
          this.applyProgress(saved);
        }
      },
      () => {
        if (finish()) {
          this.context.element(
            flow.state === 'ready' ? 'title-status' : 'save-status',
          ).textContent = 'Интерьер не загрузился. Повтори загрузку сохранения.';
        }
      },
    );
  }

  private applyProgress(saved: Snapshot): void {
    const { hero, worldState, journey, visuals } = this.context;
    this.context.telemetry.finishJourney('loaded_save');
    this.context.session.reset();
    journey.saved = saved;
    journey.profile = saved.profile;
    journey.progress = saved.progress;
    journey.quests = saved.quests;
    worldState.regionIndex = saved.region;
    worldState.area = saved.area;
    worldState.villageIndex = saved.villageIndex;
    worldState.lastVillage = saved.lastVillage;
    journey.lessonIndex = saved.lesson;
    journey.lessonProgress = saved.lessonProgress;
    journey.tutorialCompleted = saved.tutorialCompleted;
    journey.tutorialFinished = journey.lessonIndex >= LESSONS.length;
    worldState.interiorReturn = saved.interiorReturn;
    journey.dirty = false;
    hero.hp = Math.max(1, Math.min(stats(journey.profile).maxHP, saved.hp));
    hero.stamina = Math.min(stats(journey.profile).maxStamina, saved.stamina);
    hero.flasks = Math.min(stats(journey.profile).flasks, saved.flasks);
    hero.armed =
      saved.armed &&
      (worldState.area === 'village' ||
        (worldState.area === 'interior' && !this.context.tutorial.trainingArea()) ||
        journey.progress[saved.region].coins >=
          (this.context.tutorial.trainingArea()
            ? TUTORIAL_CONFIG.weaponCoins
            : REGIONS[saved.region].awaken));
    journey.profile.blade = hero.armed;
    hero.ultimate = saved.ultimate;
    journey.elapsed = saved.elapsed;
    journey.score = saved.score;
    journey.kills = saved.kills;
    journey.deaths = saved.deaths;
    journey.campVisits = new Set(saved.villages);
    this.context.tutorial.practiceElapsed = saved.practiceElapsed;
    this.context.scenery.ensureVillageArt(worldState.villageIndex);
    if (worldState.area === 'biome') {
      this.context.scenery.ensureVillageArt(worldState.regionIndex - 1);
      this.context.scenery.ensureVillageArt(worldState.regionIndex);
      this.context.scenery.ensureRegionArt(worldState.regionIndex);
    } else {
      if (worldState.villageIndex >= 0)
        this.context.scenery.ensureRegionArt(worldState.villageIndex);
      if (worldState.villageIndex + 1 < REGIONS.length)
        this.context.scenery.ensureRegionArt(worldState.villageIndex + 1);
    }
    if (worldState.area === 'interior') {
      const h = worldState.houses.find(
        (h) => h.village === worldState.villageIndex && h.role === saved.interiorRole,
      );
      if (h) {
        this.context.village.enterHouse(h, true);
        worldState.interiorReturn = saved.interiorReturn;
      } else {
        worldState.area = 'village';
      }
    }
    const bounds = this.context.world.playerBounds();
    const at = clampPoint(saved.player, bounds);
    journey.checkpoint = {
      x: villagePosition(worldState.lastVillage).x + 15,
      y: 645,
    };
    visuals.player
      .setPosition(at.x, at.y)
      .setTexture(journey.profile.skin)
      .setAlpha(1)
      .clearTint()
      .setAngle(0);
    this.context.cameras.main.centerOn(at.x, at.y);
    for (const e of saved.enemies) {
      const enemy = this.context.enemies.spawnEnemy(e.kind, e.region, e.variant, {
        x: e.x,
        y: e.y,
      });
      enemy.phase2 = e.phase2;
      enemy.hitByPlayer = e.hitByPlayer;
      enemy.openingUsed = e.openingUsed;
      enemy.legendUsed = e.legendUsed;
      enemy.training = e.training;
      if (e.training) {
        Object.assign(enemy, trainingEnemyParameters(journey.lessonIndex, true));
      }
      enemy.hp = Math.min(enemy.maxHP, e.hp);
      if (e.legend) this.context.legends.restore(enemy, e.legend);
    }
    // The save may list the escort before its boss.
    for (const e of worldState.enemies) {
      if (e.kind === 'boss') this.context.legends.resume(e);
    }
    for (const c of saved.coins) {
      this.context.economy.spawnCoin(c.region, false, c);
    }
    for (const c of saved.chests) {
      this.context.loot.spawnChest(c);
    }
    const p = journey.progress[worldState.regionIndex];
    if (
      p.spawned &&
      !p.bossDead &&
      !worldState.enemies.some((e) => e.region === worldState.regionIndex && e.kind === 'boss')
    ) {
      p.spawned = false;
    }
    if (worldState.area === 'biome' && p.spawned && !p.bossDead) {
      this.context.enemySpawner.reset(worldState.regionIndex);
    }
    hero.hurtLeft = GAME_CONFIG.loadProtection;
    this.context.audio.setSettings(preferredAudio(saved.audio));
    this.context.audio.setRegion(worldState.regionIndex);
    this.context.flow.transitionTo('playing');
    this.context.world.configureCamera();
    this.context.element('training-panel').hidden = !this.context.tutorial.trainingArea();
    if (this.context.tutorial.trainingArea()) {
      this.context.tutorial.ensureTrainingTarget();
      this.context.tutorial.ensureTrainingChest();
      this.context.tutorial.renderLesson();
    }
    this.context.quests.restoreLegacyWeapons();
    this.context.menu.syncGuide();
    journey.dirty = false;
    this.context.actors.drawGates();
    this.context.actors.drawActors();
    this.context.hud.updateHUD();
    this.refreshSaveUI();
    if (journey.progress.every((v) => v.cleared)) {
      this.context.flow.transitionTo('won');
      this.context.menu.showModal(
        'СЕМЬЯ СПАСЕНА',
        'Дом снова ждёт тебя.',
        'Печати разорваны. Очищенные земли и деревни доступны для исследования.',
        'Исследовать очищенный мир',
        false,
      );
      this.context.menu.showStats();
      this.context.element('modal-save').hidden = !this.canPersist;
    }
    journey.tutorialFinished = journey.lessonIndex >= LESSONS.length;
    this.context.telemetry.startJourney('continue', this.context.tutorial.trainingArea());
    this.context.tutorial.updateTeachingUI();
    this.context.achievements.syncAchievements(false);
    this.context.menu.toast(
      saved.migrated
        ? 'Сохранение v6 перенесено в расширенный мир. Для записи обновления нажми «Сохранить прогресс».'
        : 'Прогресс восстановлен.',
    );
  }
}
