import {
  BRIEFING_CARDS,
  LESSON_CUES,
  LESSONS,
  TUTORIAL_CONFIG,
  TUTORIAL_KEY_NAMES,
  ULTIMATE_MAX,
} from '../Constants';
import { stats } from '../combat/CombatRules';
import { type GameScene } from '../GameScene';
import { type Point } from '../world/Navigation';
import { trainingCoinPoints, trainingEnemyParameters } from './TrainingEnemyRules';
import { lessonPoint } from './TutorialLayout';

/** Вводные карточки, практические уроки и подсказки обучения. */
export class TutorialSystem {
  practiceElapsed = 0;
  get practicing(): boolean {
    return this.trainingArea() && LESSONS[this.context.journey.lessonIndex]?.event === 'beacon';
  }
  private cueIndex = -2;
  private exitCue = false;
  private counterCue = false;
  private highlighted: Element[] = [];
  private lessonKeys: NodeListOf<HTMLElement> | null = null;

  constructor(private readonly context: GameScene) {}
  trainingArea(): boolean {
    const { worldState } = this.context;
    return (
      worldState.area === 'tutorial' ||
      (worldState.area === 'interior' && worldState.interiorReturn === 'tutorial')
    );
  }
  renderBriefing(): void {
    const { ui } = this.context;
    const card = BRIEFING_CARDS[ui.briefingPage];
    this.context.element('briefing-icon').textContent = card.icon;
    this.context.element('briefing-title').textContent = card.title;
    this.context.element('briefing-text').textContent = card.text;
    this.context.element('briefing-page').textContent =
      `${ui.briefingPage + 1} / ${BRIEFING_CARDS.length}`;
    this.context.element('briefing-next').textContent =
      ui.briefingPage === BRIEFING_CARDS.length - 1 ? 'Начать практику' : 'Следующая карточка';
  }
  startLessons(): void {
    this.context.element('briefing-overlay').hidden = true;
    this.context.flow.transitionTo('playing');
    this.context.element('training-panel').hidden = false;
    this.prepareLesson();
    this.renderLesson();
    this.context.menu.syncGuide();
    this.context.hud.updateHUD();
  }
  private get shouldLeaveRoom(): boolean {
    const { worldState, journey } = this.context;
    return (
      worldState.area === 'interior' &&
      (worldState.interiorRole !== 'smith' || LESSONS[journey.lessonIndex]?.event !== 'smith_shop')
    );
  }
  teachingPoint(): Point | null {
    const { worldState, journey, visuals } = this.context;
    if (this.shouldLeaveRoom) {
      const room = worldState.houses.find(
        (h) => h.village === worldState.villageIndex && h.role === worldState.interiorRole,
      );
      return room ? { x: room.x, y: room.y + 120 } : null;
    }
    if (this.practicing && worldState.area === 'tutorial') return TUTORIAL_CONFIG.practiceGoal;
    if (journey.lessonIndex === 8)
      return worldState.chests.find((c) => c.quest === 'training' && !c.opened) ?? null;
    const h = worldState.houses.find((h) => h.village === -1 && h.role === 'smith')!;
    const npc = worldState.villagers.find((n) => n.village === -1 && n.role === 'smith')!.sprite;
    return lessonPoint(
      journey.lessonIndex,
      visuals.player,
      worldState.coins.map((c) => c.sprite),
      worldState.enemies.filter((e) => e.training && !e.dead).map((e) => e.sprite),
      h.door,
      npc,
      worldState.area === 'interior',
    );
  }
  drawTeachingCue(): void {
    const training =
      this.trainingArea() && !this.context.journey.tutorialFinished && this.context.flow.playing;
    this.context.routeGuide.draw(training ? this.teachingPoint() : null);
  }
  updateTeachingUI(): void {
    const { journey, ui } = this.context;
    const training = this.trainingArea() && !journey.tutorialFinished;
    const cueIndex = training ? Math.min(journey.lessonIndex, LESSON_CUES.length - 1) : -1;
    const exitCue = training && this.shouldLeaveRoom;
    const counterCue =
      cueIndex === TUTORIAL_CONFIG.parryLesson && this.context.hero.counterLeft > 0;
    if (this.cueIndex !== cueIndex || this.exitCue !== exitCue || this.counterCue !== counterCue) {
      for (const element of this.highlighted) {
        element.classList.remove('teaching-highlight');
      }
      const selector = exitCue
        ? '#interact-button'
        : counterCue
          ? '#touch-attack'
          : LESSON_CUES[cueIndex]?.selector;
      this.highlighted = selector ? Array.from(document.querySelectorAll(selector)) : [];
      for (const element of this.highlighted) {
        element.classList.add('teaching-highlight');
      }
      this.cueIndex = cueIndex;
      this.exitCue = exitCue;
      this.counterCue = counterCue;
    }
    const panel = this.context.element('training-panel');
    if (panel.hidden === training) {
      panel.hidden = !training;
    }
    if (training && this.lessonKeys) {
      panel.classList.toggle('training-in-menu', !this.context.flow.playing);
      const mapped: Record<string, string> = TUTORIAL_KEY_NAMES;
      for (const key of this.lessonKeys) {
        const name = key.dataset.key!;
        key.classList.toggle(
          'pressed',
          ui.keys?.[mapped[name] ?? name]?.isDown === true || (name === 'ЛКМ' && ui.mouseHeld),
        );
      }
    }
  }
  /** Кнопка E общая у двери, сундука и прилавка. Подсвечиваем только действие текущего урока. */
  highlightInteraction(button: HTMLElement, leaving: boolean): void {
    if (!this.highlighted.includes(button)) return;
    const { worldState, ui, journey } = this.context;
    const needed =
      worldState.area === 'interior'
        ? this.shouldLeaveRoom === leaving
        : LESSONS[journey.lessonIndex]?.event === 'smith_shop'
          ? worldState.houses[ui.nearestHouse]?.role === 'smith'
          : ui.nearestChest >= 0;
    button.classList.toggle('teaching-highlight', needed);
  }
  beginTutorial(): void {
    const { hero, worldState, journey, ui, visuals } = this.context;
    worldState.area = 'tutorial';
    worldState.villageIndex = -1;
    visuals.player.setPosition(200, 550);
    hero.armed = false;
    journey.profile.blade = false;
    journey.progress[0].coins = 0;
    this.context.flow.transitionTo('playing');
    ui.briefingPage = 0;
    this.practiceElapsed = 0;
    journey.lessonIndex = 0;
    journey.lessonProgress = 0;
    this.context.element('training-panel').hidden = true;
    worldState.interiorReturn = 'tutorial';
    ui.checkpointBannerLeft = 0;
    this.context.element('checkpoint-banner').hidden = true;
    this.context.world.configureCamera();
    this.context.cameras.main.centerOn(visuals.player.x, visuals.player.y);
    this.context.element('briefing-overlay').hidden = true;
    this.startLessons();
    this.context.hud.updateHUD();
  }
  lessonEvent(event: string): void {
    const { journey } = this.context;
    if (
      !this.trainingArea() ||
      journey.tutorialFinished ||
      LESSONS[journey.lessonIndex]?.event !== event
    ) {
      return;
    }
    journey.lessonProgress++;
    if (journey.lessonProgress >= LESSONS[journey.lessonIndex].target) {
      journey.lessonIndex++;
      journey.lessonProgress = 0;
      if (journey.lessonIndex >= LESSONS.length) {
        journey.tutorialFinished = true;
        return;
      }
      this.prepareLesson();
    }
    this.renderLesson();
  }
  prepareLesson(): void {
    const { hero, worldState, journey } = this.context;
    if (this.practicing) this.practiceElapsed = 0;
    if (journey.lessonIndex === TUTORIAL_CONFIG.coinLesson) {
      for (const point of trainingCoinPoints()) {
        this.context.economy.spawnCoin(0, false, point);
      }
    }
    this.ensureTrainingTarget();
    this.ensureTrainingChest();
    if (journey.lessonIndex === TUTORIAL_CONFIG.healLesson) {
      for (const e of worldState.enemies.filter((e) => e.training)) {
        this.context.tweens.killTweensOf(e.sprite);
        e.sprite.destroy();
        e.shadow.destroy();
      }
      worldState.enemies = worldState.enemies.filter((e) => !e.training);
      hero.hp = Math.max(1, hero.hp - TUTORIAL_CONFIG.trainingWound);
      this.context.menu.toast('Учебная рана. Выпей флягу.');
    }
    if (journey.lessonIndex === TUTORIAL_CONFIG.ultimateLesson) {
      hero.ultimate = ULTIMATE_MAX;
    }
    if (journey.lessonIndex === TUTORIAL_CONFIG.finalLesson) {
      for (const e of worldState.enemies) {
        this.context.tweens.killTweensOf(e.sprite);
        e.sprite.destroy();
        e.shadow.destroy();
      }
      worldState.enemies = [];
      hero.hp = stats(journey.profile).maxHP;
      hero.stamina = stats(journey.profile).maxStamina;
      for (const point of [
        { x: 650, y: 760 },
        { x: 720, y: 530 },
      ]) {
        const e = this.context.enemies.spawnEnemy('skeleton', 0, 0, point);
        e.training = true;
        Object.assign(e, trainingEnemyParameters(journey.lessonIndex));
        e.hp = e.maxHP;
      }
    }
  }
  ensureTrainingTarget(): void {
    const { journey, worldState } = this.context;
    if (
      !this.trainingArea() ||
      journey.lessonIndex < TUTORIAL_CONFIG.attackLesson ||
      journey.lessonIndex > TUTORIAL_CONFIG.dodgeLesson
    )
      return;
    let enemy = worldState.enemies.find((e) => e.training && !e.dead);
    if (!enemy) {
      enemy = this.context.enemies.spawnEnemy('skeleton', 0, 0, { x: 640, y: 550 });
      enemy.training = true;
    }
    Object.assign(enemy, trainingEnemyParameters(journey.lessonIndex));
    enemy.hp = enemy.maxHP;
    enemy.mode = 'chase';
  }
  ensureTrainingChest(): void {
    if (!this.trainingArea() || this.context.journey.lessonIndex !== 8) return;
    this.context.loot.spawnChest({ region: 0, quest: 'training', x: 580, y: 550, opened: false });
  }
  renderLesson(): void {
    const { worldState, journey } = this.context;
    const lesson = LESSONS[Math.min(journey.lessonIndex, LESSONS.length - 1)];
    const mobileHints = [
      'Передвинь джойстик вправо до светящегося круга.',
      'Собери три осколка, чтобы вернуть клинок. В каждом биоме его нужно восстанавливать.',
      'Подойди к скелету. Удерживай «Атака» для трёх ударов. Прицел автоматический.',
      'Перед ударом скелета нажми «Парир.». Когда появится «Контрудар», нажми «Атака».',
      'Выбери направление и нажми «Уклонение». Перекат тратит силы и защищает от удара.',
      'Нажми «Фляга», чтобы восстановить здоровье.',
      'Нажми «Ульта». В бою заряд дают попадания и осколки.',
      'Открой ☰ → Вещи. Здесь меняют броню и оружие. Ручная запись в меню не заменяет автосохранение.',
      'Подойди к сундуку, нажми «Открыть сундук» и дождись случайной награды.',
      'Войди в кузницу и открой «Оружие».',
      'Победи двух скелетов. Следи за подсветкой на земле. В биоме собери нужное число осколков, чтобы вызвать босса.',
    ];
    const inside = worldState.area === 'interior';
    const exit = this.shouldLeaveRoom;
    this.context
      .element('training-panel')
      .classList.toggle('shop-lesson', lesson.event === 'smith_shop' || inside);
    const hint = exit
      ? 'Выйди через дверь внизу. Иди по стрелкам.'
      : inside
        ? this.context.touch.enabled
          ? 'Нажми «Оружие» у кузнеца. Покупка не нужна.'
          : 'Подойди к кузнецу и нажми E. Покупка не нужна.'
        : this.context.touch.enabled
          ? (mobileHints[journey.lessonIndex] ?? lesson.hint)
          : lesson.hint;
    this.context.element('lesson-title').textContent =
      `${journey.lessonIndex + 1}/${LESSONS.length} · ${lesson.title}`;
    this.context.element('lesson-hint').textContent =
      `${hint} ${!exit && lesson.target > 1 ? `(${journey.lessonProgress}/${lesson.target})` : ''}`;
    const cue = LESSON_CUES[Math.min(journey.lessonIndex, LESSON_CUES.length - 1)];
    const keys = this.context.element('lesson-keys');
    keys.innerHTML = (exit ? ['E'] : cue.keys)
      .map((key) => `<kbd data-key="${key}">${key}</kbd>`)
      .join('');
    this.lessonKeys = keys.querySelectorAll<HTMLElement>('[data-key]');
    this.context.element('lesson-target').textContent =
      inside || journey.lessonIndex === 0 ? '' : cue.label;
    this.updateTeachingUI();
  }
  private finishTutorial(): void {
    const { worldState, journey } = this.context;
    if (!this.trainingArea() || journey.lessonIndex < LESSONS.length) return;
    this.context.telemetry.record('tutorial_finished', { skipped: false });
    journey.tutorialCompleted = true;
    journey.tutorialFinished = true;
    journey.lessonIndex = LESSONS.length;
    this.context.achievements.syncAchievements();
    this.context.village.clearInterior();
    this.context.element('training-panel').hidden = true;
    for (const e of worldState.enemies.filter((e) => e.training)) {
      this.context.tweens.killTweensOf(e.sprite);
      e.sprite.destroy();
      e.shadow.destroy();
    }
    worldState.enemies = worldState.enemies.filter((e) => !e.training);
    for (const c of worldState.coins) {
      c.sprite.destroy();
    }
    worldState.coins = [];
    for (const c of worldState.chests.filter((c) => c.quest === 'training')) c.sprite.destroy();
    worldState.chests = worldState.chests.filter((c) => c.quest !== 'training');
    journey.profile.coins = Math.max(0, journey.profile.coins - journey.progress[0].coins);
    journey.progress[0].coins = 0;
    this.context.world.startVillage(-1, true, false);
    worldState.interiorReturn = 'village';
    this.context.saves.checkpoint();
    this.updateTeachingUI();
    this.context.menu.toast(
      'Обучение завершено. Иди на восток, верни клинок осколками и победи босса.',
    );
  }
  updateProgress(): boolean {
    const { worldState, journey, visuals } = this.context;
    if (worldState.area !== 'tutorial') {
      return false;
    }
    if (journey.lessonIndex === 0 && visuals.player.x > TUTORIAL_CONFIG.movementGoalX) {
      this.lessonEvent('move');
    }
    if (this.practicing && this.practiceElapsed < TUTORIAL_CONFIG.practiceTime) {
      const goal = TUTORIAL_CONFIG.practiceGoal;
      if (Math.hypot(visuals.player.x - goal.x, visuals.player.y - goal.y) < 48)
        this.lessonEvent('beacon');
    }
    if (!journey.tutorialFinished) {
      return false;
    }
    this.finishTutorial();
    return true;
  }
}
