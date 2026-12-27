import {
  GAME_CONFIG,
  LEGACY_KEYS,
  LESSONS,
  PROFILE_KEY,
  REGIONS,
  TUTORIAL_CONFIG,
} from '../Constants';
import { stats } from '../combat/CombatRules';
import { type GameScene } from '../GameScene';
import { INTERIOR_ATLAS_KEY, loadInteriorArtwork } from '../rendering/ArtworkAssets';
import { trainingEnemyParameters } from '../story/TrainingEnemyRules';
import { clampPoint } from '../world/Navigation';
import { villagePosition } from '../world/WorldLayout';
import { readManualSave } from './ManualSave';
import { parseSave, type Snapshot } from './SaveSchema';

/** Ручная запись, загрузка и отображение состояния сохранения. */
export class SaveSystem {
  private interiorLoadRevision: number | null = null;

  constructor(private readonly context: GameScene) {}
  initialize(): void {
    const { journey } = this.context;
    try {
      for (const key of import.meta.env.MODE === 'vk' ? [] : LEGACY_KEYS) {
        localStorage.removeItem(key);
      }
      journey.saved = readManualSave();
    } catch {
      journey.storageAvailable = false;
    }
  }
  refreshSaveUI(): void {
    const { journey, flow } = this.context;
    const loading = this.interiorLoadRevision === flow.revision;
    this.context.element<HTMLButtonElement>('load-button').disabled = loading || !journey.saved;
    const startButton = this.context.element<HTMLButtonElement>('load-start');
    startButton.hidden = flow.state !== 'ready' || !journey.saved;
    startButton.disabled = loading || !journey.saved;
    this.context.element('save-status').textContent = loading
      ? 'Подготовка интерьера…'
      : !journey.storageAvailable
        ? 'Браузер запретил сохранение.'
        : journey.saved
          ? `Ручное сохранение: ${new Date(journey.saved.savedAt).toLocaleString('ru-RU')}. Автосохранения нет.`
          : 'Автосохранения нет. Нажми «Сохранить прогресс», чтобы вернуться к этой попытке.';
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
          phase2: e.phase2,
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
  saveProgress(): void {
    const { journey } = this.context;
    if (
      this.context.flow.state !== 'menu' &&
      this.context.flow.state !== 'paused' &&
      this.context.flow.state !== 'won' &&
      this.context.flow.state !== 'confirm'
    ) {
      return;
    }
    try {
      const raw = JSON.stringify(this.snapshot());
      localStorage.setItem(PROFILE_KEY, raw);
      journey.saved = parseSave(raw);
      journey.storageAvailable = true;
      journey.dirty = false;
      this.refreshSaveUI();
      this.context.menu.toast(
        'Прогресс сохранён вручную: биом, позиция, вещи, испытания и сундуки.',
      );
    } catch {
      journey.storageAvailable = false;
      this.refreshSaveUI();
      this.context.menu.toast('Сохранить не удалось: браузер запретил запись.');
    }
  }
  loadProgress(): void {
    const { journey, flow, textures } = this.context;
    if (this.interiorLoadRevision === flow.revision) {
      return;
    }
    let saved: Snapshot | null = null;
    try {
      saved = readManualSave();
      journey.storageAvailable = true;
    } catch {
      journey.storageAvailable = false;
    }
    if (!saved) {
      journey.saved = null;
      this.refreshSaveUI();
      const message = journey.storageAvailable
        ? 'Ручного сохранения нет или оно повреждено.'
        : 'Браузер не разрешает прочитать сохранение.';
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
      enemy.training = e.training;
      if (e.training) {
        Object.assign(enemy, trainingEnemyParameters(journey.lessonIndex, true));
      }
      enemy.hp = Math.min(enemy.maxHP, e.hp);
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
    this.context.audio.setSettings(saved.audio);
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
      this.context.element('modal-save').hidden = false;
    }
    journey.tutorialFinished = journey.lessonIndex >= LESSONS.length;
    this.context.telemetry.startJourney('continue', this.context.tutorial.trainingArea());
    this.context.tutorial.updateTeachingUI();
    this.context.achievements.syncAchievements(false);
    this.context.menu.toast(
      saved.migrated
        ? 'Сохранение v6 перенесено в расширенный мир. Для записи обновления нажми «Сохранить прогресс».'
        : 'Загружено ручное сохранение.',
    );
  }
}
