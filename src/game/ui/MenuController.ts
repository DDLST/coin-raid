import {
  ARMORS,
  GAME_CONFIG,
  GAME_VERSION,
  MASTERY_SEALS,
  REGIONS,
  SESSION_OVERLAYS,
  SKILL_TREE,
  SKINS,
  ULTIMATE_MAX,
  WEAPONS,
} from '../Constants';
import { isVK } from '../core/Platform';
import { stats } from '../combat/CombatRules';
import { type GameScene } from '../GameScene';
import { armorFor, MASTERY_BRANCHES, weaponFor } from '../progression/PlayerProgression';
import { branchArt } from '../rendering/GroveArt';
import { pageCount } from './Pagination';

/** Меню, пауза, справка, начальный экран и подтверждение выхода. */
export class MenuController {
  constructor(private readonly context: GameScene) {}

  toast(text: string): void {
    const { ui } = this.context;
    const t = this.context.element('toast');
    t.textContent = text;
    t.classList.add('visible');
    window.clearTimeout(ui.toastTimeout);
    ui.toastTimeout = window.setTimeout(
      () => t.classList.remove('visible'),
      GAME_CONFIG.toastDurationMs,
    );
  }

  toggleMenu(): void {
    const { ui } = this.context;
    if (this.context.flow.state === 'menu') {
      if (ui.menuTab === 'quests') ui.menuTab = 'overview';
      this.context.flow.transitionTo(ui.menuReturn);
      this.context.element('menu-overlay').hidden = true;
      this.context.rewards.render();
      this.context.controls.resetInput();
      if (ui.menuReturn === 'paused') {
        this.showPauseModal();
      }
      this.syncGuide();
      return;
    }
    if (this.context.flow.state !== 'playing' && this.context.flow.state !== 'paused') {
      return;
    }
    ui.menuReturn = this.context.flow.state;
    const panel = this.context.element('menu-overlay').querySelector('.menu-modal');
    if (panel) panel.scrollTop = 0;
    this.context.element('menu-body').scrollTop = 0;
    this.context.flow.transitionTo('menu');
    this.context.controls.resetInput();
    this.hideModal();
    this.syncGuide();
    this.context.element('interaction').hidden = true;
    this.context.element('menu-overlay').hidden = false;
    this.context.element('menu-title').closest('.modal')?.scrollTo(0, 0);
    this.renderMenu();
  }

  renderMenu(): void {
    const { journey, ui } = this.context;
    this.context.hud.updateHUD();
    this.context.saves.refreshSaveUI();
    this.context.element('menu-title').textContent =
      ui.menuTab === 'skills'
        ? 'Дерево навыков'
        : ui.menuTab === 'quests'
          ? 'Журнал испытаний'
          : 'Путешествие';
    this.context.element('menu-wallet').textContent = `◈ ${journey.profile.coins}`;
    this.context.element('region-budget').textContent = this.context.economy.budgetText(true);
    for (const tab of [
      'overview',
      'equipment',
      'skills',
      'quests',
      'achievements',
      'settings',
    ] as const) {
      this.context.element(`menu-${tab}`).hidden = tab !== ui.menuTab;
    }
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-menu-tab]')) {
      b.classList.toggle('selected', b.dataset.menuTab === ui.menuTab);
    }
    this.context.rewards.render();
    this.context.element('menu-close').textContent =
      ui.menuReturn === 'paused' ? 'К паузе' : 'В игру';
    if (ui.menuTab === 'equipment') {
      this.renderEquipment();
    }
    if (ui.menuTab === 'skills') {
      this.renderSkills();
    }
    if (ui.menuTab === 'quests') {
      this.context.quests.renderQuests();
    }
    if (ui.menuTab === 'achievements') {
      this.context.achievements.renderAchievements();
    }
    if (ui.menuTab === 'settings') {
      this.renderAudio();
      this.renderTelemetry();
    }
  }

  renderTelemetry(): void {
    const { telemetry } = this.context;
    this.context.element<HTMLInputElement>('telemetry-enabled').checked = telemetry.enabled;
    this.context.element<HTMLButtonElement>('telemetry-export').disabled = telemetry.count === 0;
    this.context.element<HTMLButtonElement>('telemetry-clear').disabled = telemetry.count === 0;
    if (isVK) {
      const report = telemetry.summary();
      const cleared = report.regions.reduce((sum, r) => sum + r.clears, 0);
      const deaths = report.regions.reduce((sum, r) => sum + r.deaths, 0);
      const survived = report.regions.reduce((sum, r) => sum + r.survived, 0);
      const button = this.context.element('telemetry-export');
      const copy = this.context.element<HTMLTextAreaElement>('stats-copy');
      const inline =
        !('download' in document.createElement('a')) ||
        !/^(desktop_web|desktop_web_messenger)$/.test(
          document.documentElement.dataset.platform ?? '',
        );
      button.textContent = inline ? 'Показать сводку' : 'Скачать сводку';
      copy.hidden = true;
      copy.value = '';
      button.dataset.inline = String(inline);
      this.context.element('telemetry-status').textContent =
        `События в этой вкладке · ${report.events_count}/500. Зачистки · ${cleared}. Щиты пережиты · ${survived}. Смерти · ${deaths}. Игра никому не отправляет журнал. В сводке только статистика без идентификаторов.`;
      return;
    }
    this.context.element('telemetry-status').textContent =
      `Событий в этой вкладке: ${telemetry.count}. Журнал хранится в браузере.`;
  }

  renderSkills(): void {
    const { journey } = this.context;
    const style = weaponFor(journey.profile).style;
    const seals = this.context.seals();
    const { ui } = this.context;
    const tree = ui.skillView === 'tree';
    this.context.element('tree-panel').hidden = !tree;
    this.context.element('moves-panel').hidden = tree;
    this.context.element('tree-tab').setAttribute('aria-pressed', String(tree));
    this.context.element('moves-tab').setAttribute('aria-pressed', String(!tree));
    this.context.element('skill-points').textContent = `Искры ✦ ${journey.profile.skillPoints}`;
    if (tree) {
      this.renderTree();
      return;
    }
    this.context.element<HTMLButtonElement>('skill-reset').disabled = !SKILL_TREE.some(
      (s) => s.style === style && journey.profile.skills.includes(s.id),
    );
    this.context.element('skill-weapon').textContent =
      `${weaponFor(journey.profile).name} · печати ${seals}/${REGIONS.length}`;
    this.context.element('skill-items').innerHTML = SKILL_TREE.filter((s) => s.style === style)
      .map((s) => {
        const known = journey.profile.skills.includes(s.id);
        const purchased = journey.profile.unlockedSkills.includes(s.id);
        const disabled = journey.profile.disabledSkills.includes(s.id);
        const previous = SKILL_TREE.find((p) => p.style === style && p.tier === s.tier - 1);
        const locked =
          seals < s.seals || (!!previous && !journey.profile.skills.includes(previous.id));
        const afford = journey.profile.skillPoints >= s.points;
        return `<article class="skill-card ${known ? 'complete' : ''}"><div><b>${s.key}</b><strong>${s.name}</strong></div><p>${s.description}</p><small>${known ? `Вложено ${s.points} ✦ · ${disabled ? 'снят с панели' : 'клавиша ' + s.key}` : `Печати ${Math.min(seals, s.seals)}/${s.seals} · ${s.points} ✦`}</small><button ${known ? 'data-skill-toggle' : 'data-skill'}="${s.id}" ${!known && (locked || !afford) ? 'disabled' : ''}>${known ? (disabled ? 'Вставить в панель' : 'Убрать из панели') : seals < s.seals ? 'Нужны печати' : locked ? 'Нужен прошлый приём' : !afford ? 'Нужны искры' : purchased ? 'Вложить искры' : 'Изучить'}</button></article>`;
      })
      .join('');
  }

  private renderTree(): void {
    const {
      journey: { profile },
      ui,
    } = this.context;
    const nodes = this.context.element('mastery-items');
    // При выборе обновляются только отметки и описание. Клавиатурный фокус остаётся на ветке.
    if (!nodes.childElementCount)
      nodes.innerHTML = MASTERY_BRANCHES.map(
        (b) =>
          `<button data-branch="${b.id}"><img src="${branchArt[b.id]}" alt=""><strong>${b.title}</strong>
       <span aria-hidden="true"><i></i><i></i><i></i></span></button>`,
      ).join('');
    for (const b of MASTERY_BRANCHES) {
      const node = nodes.querySelector<HTMLButtonElement>(`[data-branch="${b.id}"]`)!;
      const level = profile.mastery[b.id];
      node.setAttribute('aria-pressed', String(ui.branch === b.id));
      node.setAttribute('aria-label', `${b.title}, уровень ${level} из 3`);
      node
        .querySelectorAll('i')
        .forEach((dot, index) => dot.classList.toggle('lit', index < level));
    }
    const branch = MASTERY_BRANCHES.find((b) => b.id === ui.branch)!;
    const level = profile.mastery[branch.id];
    const cost = level + 1;
    const bonus = (n: number) => (n * branch.gain > 0 ? '+' : '') + n * branch.gain + '%';
    this.context.element('branch-name').textContent = `${branch.title} · ${level}/3`;
    this.context.element('branch-description').textContent =
      `${bonus(level)}${level < 3 ? ' → ' + bonus(level + 1) : ''} ${branch.effect}`;
    const action = this.context.element<HTMLButtonElement>('learn-mastery');
    const gate = MASTERY_SEALS[level];
    const locked = this.context.seals() < gate;
    action.disabled = level >= 3 || locked || cost > profile.skillPoints;
    action.dataset.mastery = branch.id;
    action.textContent =
      level >= 3
        ? 'Максимум'
        : locked
          ? `Печати ${this.context.seals()}/${gate} · ${cost} ✦`
          : `${action.disabled ? 'Нужно' : 'Улучшить'} · ${cost} ✦`;
  }

  renderEquipment(): void {
    const { hero, journey, ui } = this.context;
    const items =
      ui.equipmentTab === 'weapons' ? WEAPONS : ui.equipmentTab === 'armors' ? ARMORS : SKINS;
    const pages = pageCount(items.length);
    ui.equipmentPage = Math.max(0, Math.min(pages - 1, ui.equipmentPage));
    this.context.element('equipment-items').innerHTML = this.context.economy.itemCards(
      ui.equipmentTab,
      ui.equipmentPage,
      false,
    );
    this.context.element('equipment-page').parentElement!.hidden = pages === 1;
    this.context.element('equipment-page').textContent = `${ui.equipmentPage + 1} / ${pages}`;
    this.context.element<HTMLButtonElement>('equipment-prev').disabled = ui.equipmentPage === 0;
    this.context.element<HTMLButtonElement>('equipment-next').disabled =
      ui.equipmentPage === pages - 1;
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-equipment]')) {
      b.classList.toggle('selected', b.dataset.equipment === ui.equipmentTab);
    }
    const w = weaponFor(journey.profile);
    this.context.element('equipment-detail').textContent =
      `${journey.profile.relics.includes('emberseal') ? 'Пепельная печать: -18% магии. ' : ''}${w.name}: урон ${Math.round(stats(journey.profile).damage)}, дальность ${w.reach}, расход ${w.cost}. ${armorFor(journey.profile).name}. ПКМ: ${w.description.split('ПКМ: ')[1] ?? w.description}`;
    this.context.element('ultimate-info').textContent =
      `R · ${w.ultimate}: ${w.ultimateHint}. Заряд ${Math.floor(hero.ultimate)} / ${ULTIMATE_MAX}.`;
  }

  renderAudio(): void {
    for (const key of ['master', 'music', 'effects'] as const) {
      this.context.element<HTMLInputElement>(`volume-${key}`).value = String(
        Math.round(this.context.audio.settings[key] * 100),
      );
    }
    this.context.element<HTMLInputElement>('offer-revival').checked =
      this.context.rewards.revivalEnabled;
    this.context.element('audio-track').textContent = this.context.audio.trackTitle;
    this.context.element('mute-button').textContent = this.context.audio.settings.muted
      ? 'Включить звук'
      : 'Выключить звук';
  }

  syncGuide(): void {
    const { flow, ui } = this.context;
    const dock = this.context.element('guide-dock');
    const guide = this.context.element('guide');
    const toggle = this.context.element('guide-toggle');
    this.context.touch.sync();
    this.context.element('trial-button').hidden = !flow.playing;
    this.context.element('mastery-button').hidden = !flow.playing;
    this.context.quests.updateTracker();
    const expanded = flow.playing && ui.guideWanted && !this.context.touch.enabled;
    if (dock.hidden === flow.playing) {
      dock.hidden = !flow.playing;
    }
    if (guide.hidden === expanded) {
      guide.hidden = !expanded;
      toggle.setAttribute('aria-expanded', String(expanded));
      this.context.element('guide-toggle-label').textContent = expanded
        ? 'Скрыть управление'
        : 'Управление';
    }
    if (!flow.playing && flow.state !== 'won') {
      this.context.element('achievement-banner').hidden = true;
    }
  }

  toggleGuide(show?: boolean): void {
    const { ui } = this.context;
    ui.guideWanted = show ?? !ui.guideWanted;
    this.syncGuide();
  }

  togglePause(): void {
    if (this.context.flow.state === 'playing') {
      this.context.flow.transitionTo('paused');
      this.context.controls.resetInput();
      this.syncGuide();
      this.showPauseModal();
    } else if (this.context.flow.state === 'paused') {
      this.context.flow.transitionTo('playing');
      this.hideModal();
      this.context.controls.resetInput();
      this.syncGuide();
    }
  }

  showPauseModal(): void {
    this.showModal(
      'ПАУЗА',
      'Мир ждёт тебя.',
      'Время остановлено. Tab открывает меню. Дерево и часы вверху открывают навыки и испытания. ' +
        (this.context.saves.canPersist
          ? 'Автосохранение после босса и при входе в деревню.'
          : this.context.saves.notice),
      'Снять паузу',
      false,
    );
    this.context.element('restart-button').hidden = false;
    this.context.element('modal-save').hidden = !this.context.saves.canPersist;
  }

  primaryAction(): void {
    this.context.audio.unlock();
    if (this.context.flow.state === 'ready') {
      this.context.story.newJourney();
    } else if (this.context.flow.state === 'paused') {
      this.togglePause();
    } else if (this.context.flow.state === 'won') {
      this.hideModal();
      this.context.flow.transitionTo('playing');
      this.syncGuide();
      this.context.actors.drawActors();
      this.context.hud.updateHUD();
    }
  }

  showModal(tag: string, title: string, description: string, button: string, rules: boolean): void {
    this.context.element<HTMLButtonElement>('primary-button').disabled = false;
    this.context.element('modal-tag').textContent = tag;
    this.context.element('modal-title').textContent = title;
    this.context.element('modal-description').textContent = description;
    this.context.element('primary-button').textContent = button;
    this.context.element('start-rules').hidden = !rules;
    this.context.element('modal-stats').hidden = true;
    this.context.element('restart-button').hidden = this.context.flow.state === 'ready';
    this.context.element('modal-save').hidden = true;
    this.context.element('load-start').hidden = true;
    this.context.element('start-save-note').hidden = !rules;
    this.context.element('overlay').hidden = false;
    this.context.element('title-options').hidden = true;
    document.body.classList.remove('at-title');
  }

  hideModal(): void {
    this.context.element('overlay').hidden = true;
    document.body.classList.remove('at-title');
    this.context.scene.setVisible(true);
  }

  showStats(): void {
    const { journey } = this.context;
    const s = this.context.element('modal-stats');
    s.hidden = false;
    s.innerHTML = `<span><b>${journey.score}</b> очков</span><span><b>${journey.kills}</b> врагов</span><span><b>${journey.deaths}</b> смертей</span><span><b>${Math.floor(journey.elapsed)} с</b> в пути</span><span><b>${journey.profile.coins} ◈</b> осколков</span>`;
  }

  showTitle(): void {
    this.context.telemetry.finishJourney('exit_to_title');
    this.context.session.reset();
    this.showModal(
      import.meta.env.MODE === 'vk'
        ? 'Восемь печатей. Одна судьба.'
        : `ОСКОЛКИ ДУШИ · v${GAME_VERSION}`,
      import.meta.env.MODE === 'vk' ? 'Осколки души' : 'RAID COIN',
      'Собери осколки, верни оружие и спаси семью за восемью печатями.',
      'Новая игра',
      false,
    );

    document.body.classList.add('at-title');
    this.context.scene.setVisible(false);
    this.context.element('title-options').hidden = false;
    this.context.element('title-status').textContent = '';
    this.context.saves.refreshSaveUI();
    this.context.element('primary-button').focus({ preventScroll: true });
  }

  requestHome(): void {
    const { flow, journey } = this.context;
    // Пролог идёт до первого игрового шага. Не перезаписываем старое сохранение пустым миром.
    if (flow.state === 'story' && !journey.storyClosing) {
      this.showTitle();
      return;
    }
    if (
      flow.state === 'menu' ||
      flow.state === 'paused' ||
      flow.state === 'won' ||
      flow.state === 'story' ||
      flow.state === 'intro'
    )
      this.confirmExit('title');
  }

  requestNew(): void {
    const { journey } = this.context;
    if (journey.dirty) {
      this.confirmExit('new');
    } else {
      this.showTitle();
    }
  }

  confirmExit(target: 'title' | 'new'): void {
    const { ui } = this.context;
    ui.confirmReturn = this.context.flow.state;
    this.context.flow.transitionTo('confirm');
    this.context.controls.resetInput();
    this.context.element('confirm-overlay').hidden = false;
    this.context.element('confirm-title').textContent =
      target === 'new' ? 'Начать новое путешествие?' : 'Выйти в главное меню?';
    this.showExitOptions();
  }

  private showExitOptions(error = ''): void {
    const { saves } = this.context;
    const save = this.context.element<HTMLButtonElement>('confirm-save');
    save.hidden = !saves.canPersist;
    save.disabled = false;
    save.textContent = error ? 'Повторить сохранение' : 'Сохранить и выйти';
    this.context.element('confirm-discard').textContent = 'Выйти без сохранения';
    this.context.element('confirm-label').textContent = save.hidden
      ? 'БЕЗ СОХРАНЕНИЯ'
      : 'РУЧНОЕ СОХРАНЕНИЕ';
    this.context.element('confirm-message').textContent = save.hidden
      ? saves.notice + ' При выходе несохранённый прогресс будет потерян.'
      : error || 'Несохранённый путь будет потерян. Сохранить прогресс перед выходом?';
    (save.hidden ? this.context.element('confirm-cancel') : save).focus({ preventScroll: true });
  }

  async saveAndExit(): Promise<void> {
    const { flow, saves } = this.context;
    const save = this.context.element<HTMLButtonElement>('confirm-save');
    if (flow.state !== 'confirm' || save.hidden || save.disabled) return;
    const revision = flow.revision;
    save.disabled = true;
    save.textContent = 'Сохраняем…';
    this.context.element('confirm-message').textContent =
      'Ждём ответа VK. Если выйти сейчас, прогресс может не сохраниться.';
    this.context.element('confirm-discard').textContent = 'Выйти без ожидания';
    let error = '';
    try {
      if (!(await saves.finishSave()))
        error = saves.notice || 'Запись не подтверждена. Повтори сохранение.';
    } catch {
      error = 'Запись не подтверждена. Повтори сохранение.';
    }
    // A delayed VK response cannot dismiss another dialog or interrupt resumed play.
    if (flow.state !== 'confirm' || revision !== flow.revision) return;
    if (error) this.showExitOptions(error);
    else this.commitExit();
  }

  cancelExit(): void {
    const { ui } = this.context;
    this.context.element('confirm-overlay').hidden = true;
    this.context.flow.transitionTo(ui.confirmReturn);
    this.context.controls.resetInput();
  }

  commitExit(): void {
    this.showTitle();
  }

  resetSession(): void {
    window.clearTimeout(this.context.ui.toastTimeout);
    for (const id of SESSION_OVERLAYS) {
      this.context.element(id).hidden = true;
    }
    this.context.element('guide-dock').hidden = true;
    const toast = this.context.element('toast');
    toast.classList.remove('visible');
    toast.textContent = '';
    this.hideModal();
  }
  updateNotices(dt: number): void {
    const { ui } = this.context;
    const urgent = ui.bossDigitLeft > 0 || this.context.hero.counterLeft > 0;
    const checkpoint = this.context.flow.playing && ui.checkpointBannerLeft > 0 && !urgent;
    this.context.element('toast').hidden =
      urgent ||
      checkpoint ||
      (this.context.touch.enabled && !this.context.element('interaction').hidden);
    this.context.element('checkpoint-banner').hidden = !checkpoint;
    if (checkpoint) {
      ui.checkpointBannerLeft = Math.max(0, ui.checkpointBannerLeft - dt);
      if (ui.checkpointBannerLeft === 0) {
        this.context.element('checkpoint-banner').hidden = true;
      }
    }
    this.context.achievements.updateAchievementNotice(dt);
  }
}
