import Phaser from 'phaser';
import { BRIEFING_CARDS, SKILL_KEYS } from '../Constants';
import { stats } from '../combat/CombatRules';
import { type GameScene } from '../GameScene';
import { MASTERY_BRANCHES, weaponFor } from '../progression/PlayerProgression';
import { learnMastery, learnSkill, refundBranch, toggleSkill } from '../progression/Skills';
import { type MenuTab } from './InterfaceState';
import { setPreferredAudio, toggleFullscreen } from './UserSettings';

/** Привязка DOM-кнопок, клавиатуры и мыши, сброс ввода и полноэкранный режим. */
export class InputController {
  private readonly disposers: (() => void)[] = [];
  constructor(private readonly context: GameScene) {}
  bindControls(): void {
    this.destroy();
    const { hero, journey, ui } = this.context;
    ui.listeners = new AbortController();
    const signal = ui.listeners.signal;
    this.context.touch.bind(signal);
    this.context.rewards.bind(signal);
    const click = (id: string, fn: () => void) =>
      this.context.element(id).addEventListener('click', fn, { signal });
    click('primary-button', () => this.context.menu.primaryAction());
    const home = () => this.context.menu.requestHome();
    click('restart-button', home);
    click('story-home', home);
    click('intro-home', home);
    click('quit-button', home);
    click('new-button', () => this.context.menu.requestNew());
    click('menu-button', () => this.context.menu.toggleMenu());
    const openTab = (tab: MenuTab) => {
      if (!this.context.flow.playing) return;
      ui.menuTab = tab;
      if (tab === 'skills') ui.skillView = 'tree';
      this.context.element('menu-' + tab).scrollTop = 0;
      this.context.tutorial.lessonEvent(tab === 'skills' ? 'mastery' : 'journal');
      this.context.menu.toggleMenu();
    };
    click('trial-button', () => openTab('quests'));
    click('mastery-button', () => openTab('skills'));
    click('trial-track', () => openTab('quests'));
    this.context.element('trial-track').addEventListener(
      'animationend',
      (event) => {
        if (event.animationName === 'fracture')
          this.context.element('trial-track').classList.remove('shatter');
      },
      { signal },
    );
    click('menu-close', () => this.context.menu.toggleMenu());
    click('pause-button', () => {
      if (this.context.flow.state === 'menu') {
        this.context.menu.toggleMenu();
      }
      this.context.menu.togglePause();
    });
    click('help-button', () => {
      if (this.context.flow.state === 'menu') {
        this.context.menu.toggleMenu();
      }
      this.context.menu.toggleGuide(true);
    });
    click('guide-toggle', () => this.context.menu.toggleGuide());
    click('fullscreen-button', () => this.fullscreen());
    const fullscreen = () => {
      if (this.context.flow.state !== 'ready') this.fullscreen();
    };
    ui.keys.F.on('down', fullscreen);
    this.disposers.push(() => ui.keys.F.off('down', fullscreen));
    const pause = (_key: Phaser.Input.Keyboard.Key, event: KeyboardEvent) => {
      if (!event.repeat) {
        this.context.menu.togglePause();
      }
    };
    ui.keys.P.on('down', pause);
    this.disposers.push(() => ui.keys.P.off('down', pause));
    // На главном экране фокус, Tab, Esc и Enter принадлежат HTML-элементам.
    for (const type of ['keydown', 'keyup']) {
      document.addEventListener(
        type,
        (event) => {
          const state = this.context.flow.state;
          if (state === 'ready') {
            event.stopPropagation();
            return;
          }
          // Нажатие и отпускание Esc могут попасть в один кадр Phaser.
          if (
            event.type !== 'keydown' ||
            !(event instanceof KeyboardEvent) ||
            event.key !== 'Escape' ||
            state === 'dying'
          )
            return;
          event.stopPropagation();
          event.preventDefault();
          if (event.repeat) return;
          switch (state) {
            case 'story':
            case 'intro':
            case 'won':
              this.context.menu.requestHome();
              break;
            case 'confirm':
              this.context.menu.cancelExit();
              break;
            case 'paused':
              this.context.menu.togglePause();
              break;
            case 'loot':
              this.context.element(ui.loot ? 'loot-skip' : 'loot-close').click();
              break;
            case 'shop':
              this.context.element('shop-close').click();
              break;
            default:
              this.context.menu.toggleMenu();
          }
        },
        { signal },
      );
    }
    window.addEventListener(
      'keydown',
      (event) => {
        if (
          this.context.flow.state === 'story' &&
          !journey.storyClosing &&
          (event.key === 'ArrowRight' || event.key === 'ArrowLeft') &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey
        ) {
          event.preventDefault();
          if (!event.repeat) this.context.story.advanceStory(event.key === 'ArrowRight' ? 1 : -1);
          return;
        }
        if (
          (event.code === 'KeyH' || event.code === 'KeyK' || event.code === 'KeyT') &&
          !event.repeat &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey
        ) {
          if (
            this.context.flow.state === 'menu' &&
            ((event.code === 'KeyK' && ui.menuTab === 'skills') ||
              (event.code === 'KeyT' && ui.menuTab === 'quests'))
          ) {
            event.preventDefault();
            this.context.menu.toggleMenu();
            return;
          }
          if (!this.context.flow.playing) return;
          event.preventDefault();
          if (event.code === 'KeyK') openTab('skills');
          else if (event.code === 'KeyT') openTab('quests');
          else this.context.menu.toggleGuide();
        }
      },
      { signal },
    );
    click('save-button', () => this.context.saves.saveProgress());
    click('modal-save', () => this.context.saves.saveProgress());
    click('load-button', () => this.context.saves.loadProgress());
    click('load-start', () => this.context.saves.loadProgress());
    const recording = this.context.element<HTMLInputElement>('telemetry-enabled');
    recording.addEventListener(
      'change',
      () => {
        this.context.telemetry.setEnabled(recording.checked);
        if (recording.checked) {
          this.context.telemetry.startJourney(
            'recording_enabled',
            this.context.tutorial.trainingArea(),
          );
        }
        this.context.menu.renderTelemetry();
      },
      { signal },
    );
    click('telemetry-export', () => this.context.telemetry.download());
    click('telemetry-clear', () => {
      this.context.telemetry.clear();
      this.context.menu.renderTelemetry();
    });
    for (const slot of ['manual', 'auto'] as const) {
      click('restore-' + slot, () => this.context.saves.loadProgress(slot));
      const button = this.context.element('delete-' + slot);
      const initial = button.textContent;
      let timeout: number | undefined;
      const reset = () => {
        window.clearTimeout(timeout);
        timeout = undefined;
        button.textContent = initial;
      };
      click('delete-' + slot, () => {
        if (timeout !== undefined) {
          reset();
          this.context.saves.remove(slot);
          return;
        }
        button.textContent = 'Точно удалить?';
        timeout = window.setTimeout(reset, 3000);
      });
      button.addEventListener('blur', reset, { signal });
    }
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-menu-tab]')) {
      b.addEventListener(
        'click',
        () => {
          this.context.element('menu-body').scrollTop = 0;
          ui.menuTab = b.dataset.menuTab as MenuTab;
          this.context.element('menu-' + ui.menuTab).scrollTop = 0;
          this.context.menu.renderMenu();
          if (ui.menuTab === 'skills') this.context.tutorial.lessonEvent('mastery');
          if (ui.menuTab === 'equipment') {
            this.context.tutorial.lessonEvent('inventory');
          }
        },
        { signal },
      );
    }
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-equipment]')) {
      b.addEventListener(
        'click',
        () => {
          ui.equipmentTab = b.dataset.equipment as typeof ui.equipmentTab;
          ui.equipmentPage = 0;
          this.context.menu.renderEquipment();
        },
        { signal },
      );
    }
    click('equipment-prev', () => {
      ui.equipmentPage = Math.max(0, ui.equipmentPage - 1);
      this.context.menu.renderEquipment();
    });
    click('equipment-next', () => {
      ui.equipmentPage++;
      this.context.menu.renderEquipment();
    });
    this.context.element('equipment-items').addEventListener(
      'click',
      (e) => {
        const b =
          e.target instanceof Element ? e.target.closest<HTMLButtonElement>('[data-equip]') : null;
        if (b?.dataset.equip) {
          this.context.economy.equip(b.dataset.equip);
        }
      },
      { signal },
    );
    click('quest-retry', () => {
      if (this.context.quests.retry()) this.context.menu.toggleMenu();
    });
    for (const key of ['master', 'music', 'effects'] as const) {
      this.context.element<HTMLInputElement>(`volume-${key}`).addEventListener(
        'input',
        (e) => {
          this.context.audio.unlock();
          this.context.audio.setSettings({
            [key]: Number((e.target as HTMLInputElement).value) / 100,
          });
          setPreferredAudio(this.context.audio.settings);
          journey.dirty = true;
        },
        { signal },
      );
    }
    click('mute-button', () => {
      this.context.audio.unlock();
      this.context.audio.setSettings({
        muted: !this.context.audio.settings.muted,
      });
      setPreferredAudio(this.context.audio.settings);
      journey.dirty = true;
      this.context.menu.renderAudio();
    });
    click('interact-button', () => this.context.village.interact());
    click('intro-skip', () => this.context.story.finishIntro());
    click('loot-skip', () => {
      if (this.context.flow.state === 'loot') this.context.loot.applyLoot(true);
    });
    click('loot-close', () => {
      if (this.context.flow.state !== 'loot' || ui.loot || ui.lootLeft > 0) {
        return;
      }
      this.context.element('loot-overlay').hidden = true;
      this.context.flow.transitionTo('playing');
      this.context.tutorial.lessonEvent('chest');
      this.resetInput();
    });
    this.bindPointer('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch || this.context.flow.state !== 'playing') {
        return;
      }
      ui.mouse = { x: p.x, y: p.y };
    });
    this.bindPointer('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.context.flow.state !== 'playing' || p.wasTouch) {
        return;
      }
      this.context.audio.unlock();
      ui.mouse = { x: p.x, y: p.y };
      this.context.player.updateAim();
      if (p.button === 2) {
        this.context.combat.secondaryAttack();
        return;
      }
      if (p.button === 0) {
        ui.mouseHeld = true;
        this.context.combat.attack();
      }
    });
    this.context.input.mouse?.disableContextMenu();
    this.bindPointer('pointerup', () => {
      ui.mouseHeld = false;
    });
    window.addEventListener(
      'pointerup',
      () => {
        ui.mouseHeld = false;
      },
      { signal },
    );
    if (import.meta.env.MODE !== 'vk') {
      window.addEventListener(
        'blur',
        () => {
          this.resetInput();
          if (this.context.flow.state === 'playing') {
            this.context.menu.togglePause();
          }
        },
        { signal },
      );
      document.addEventListener(
        'visibilitychange',
        () => {
          if (document.hidden) {
            this.resetInput();
            if (this.context.flow.state === 'playing') {
              this.context.menu.togglePause();
            }
          }
        },
        { signal },
      );
    } else {
      window.addEventListener('blur', () => this.resetInput(), { signal });
    }
    for (const view of ['tree', 'moves'] as const) {
      click(view + '-tab', () => {
        ui.skillView = view;
        this.context.menu.renderSkills();
      });
    }
    this.context.element('mastery-items').addEventListener(
      'click',
      (event) => {
        const key =
          event.target instanceof Element
            ? event.target.closest<HTMLButtonElement>('[data-branch]')?.dataset.branch
            : null;
        const branch = MASTERY_BRANCHES.find((b) => b.id === key);
        if (!branch) return;
        ui.branch = branch.id;
        this.context.menu.renderSkills();
      },
      { signal },
    );
    click('learn-mastery', () => {
      const branch = MASTERY_BRANCHES.find((b) => b.id === ui.branch)!;
      if (this.context.flow.state !== 'menu' || ui.menuTab !== 'skills' || ui.skillView !== 'tree')
        return;
      const profile = journey.profile;
      const before = stats(profile);
      if (!learnMastery(profile, branch.id, this.context.seals())) return;
      this.context.economy.applyEquipment(before);
      this.context.telemetry.record('upgrade_selected', {
        item_id: 'mastery_' + branch.id,
        source: 'skill_tree',
      });
      journey.dirty = true;
      this.context.menu.renderSkills();
      this.context.hud.updateHUD();
    });
    this.context.element('skill-items').addEventListener(
      'click',
      (e) => {
        const b =
          e.target instanceof Element
            ? e.target.closest<HTMLButtonElement>('[data-skill], [data-skill-toggle]')
            : null;
        if (!b || b.disabled) {
          return;
        }
        if (b.dataset.skill) {
          const sparks = journey.profile.skillPoints;
          this.context.element('skill-message').textContent = learnSkill(
            journey.profile,
            b.dataset.skill,
            this.context.seals(),
          );
          if (journey.profile.skillPoints < sparks) {
            this.context.telemetry.record('upgrade_selected', {
              item_id: b.dataset.skill,
              source: 'skill_tree',
            });
          }
          this.context.achievements.syncAchievements();
        } else if (b.dataset.skillToggle) {
          toggleSkill(journey.profile, b.dataset.skillToggle);
          this.context.element('skill-message').textContent =
            'Панель изменена. Перезарядка приёма сохраняется.';
        }
        journey.dirty = true;
        this.context.menu.renderSkills();
        this.context.hud.updateHUD();
      },
      { signal },
    );
    click('skill-reset', () => {
      const points = refundBranch(journey.profile, weaponFor(journey.profile).style);
      if (!points) {
        return;
      }
      hero.activeSkill = null;
      hero.attackTime = -1;
      this.context.element('skill-message').textContent =
        `Возвращено ${points} искр. Вложи их снова, чтобы активировать приёмы.`;
      journey.dirty = true;
      this.context.menu.renderSkills();
      this.context.hud.updateHUD();
    });
    click('achievement-prev', () => {
      ui.achievementPage = Math.max(0, ui.achievementPage - 1);
      this.context.achievements.renderAchievements();
    });
    click('achievement-next', () => {
      ui.achievementPage++;
      this.context.achievements.renderAchievements();
    });
    click('shop-close', () => {
      if (this.context.flow.state !== 'shop') return;
      this.context.element('shop-overlay').hidden = true;
      this.context.flow.transitionTo('playing');
      this.context.controls.resetInput();
      this.context.menu.syncGuide();
      this.context.village.updateCamp();
      if (!this.context.tutorial.trainingArea()) this.context.saves.checkpoint();
    });
    for (const tab of ['weapons', 'armors', 'upgrades', 'skins', 'supplies', 'growth'] as const) {
      click(`tab-${tab}`, () => {
        ui.shopTab = tab;
        ui.shopPage = 0;
        this.context.economy.renderShop();
      });
    }
    click('shop-prev', () => {
      ui.shopPage = Math.max(0, ui.shopPage - 1);
      this.context.economy.renderShop();
    });
    click('shop-next', () => {
      ui.shopPage++;
      this.context.economy.renderShop();
    });
    click('briefing-next', () => {
      if (ui.briefingPage < BRIEFING_CARDS.length - 1) {
        ui.briefingPage++;
        this.context.tutorial.renderBriefing();
      } else {
        this.context.tutorial.startLessons();
      }
    });
    click('briefing-start', () => this.context.tutorial.startLessons());
    click('story-back', () => this.context.story.advanceStory(-1));
    click('story-next', () => this.context.story.advanceStory());
    click('story-skip', () => this.context.story.finishStory());
    click('confirm-cancel', () => this.context.menu.cancelExit());
    click('confirm-save', () => void this.context.menu.saveAndExit());
    click('confirm-discard', () => this.context.menu.commitExit());
    window.addEventListener(
      'beforeunload',
      (e) => {
        if (journey.dirty) {
          e.preventDefault();
          e.returnValue = '';
        }
      },
      { signal },
    );
    this.context.element('shop-items').addEventListener(
      'click',
      (e) => {
        const b =
          e.target instanceof Element ? e.target.closest<HTMLButtonElement>('[data-item]') : null;
        if (!b?.dataset.item || b.disabled) {
          return;
        }
        const before = stats(journey.profile);
        journey.dirty = true;
        this.context.element('shop-message').textContent = this.context.economy.buyItem(
          b.dataset.item,
        );
        this.context.economy.applyEquipment(before);
        this.context.economy.renderShop();
        this.context.hud.updateHUD();
      },
      { signal },
    );
  }
  fullscreen(): void {
    void toggleFullscreen((message) => this.context.menu.toast(message));
  }
  resetInput(preserveMovement = false): void {
    const { hero, ui } = this.context;
    hero.velocity = { x: 0, y: 0 };
    ui.mouseHeld = false;
    this.context.touch.reset(preserveMovement);
    if (!preserveMovement) this.context.input.keyboard?.resetKeys();
    else {
      for (const [name, key] of Object.entries(ui.keys ?? {})) {
        if (!['W', 'A', 'S', 'D', 'UP', 'DOWN', 'LEFT', 'RIGHT'].includes(name)) key.reset();
      }
    }
  }

  updateGlobal(): boolean {
    if (this.context.flow.state === 'dying') return false;
    const { flow, ui } = this.context;
    const pressed = (name: string) => Phaser.Input.Keyboard.JustDown(ui.keys[name]);
    if (pressed('TAB')) {
      this.context.menu.toggleMenu();
      return true;
    }
    if (pressed('ENTER') && (flow.state === 'paused' || flow.state === 'won')) {
      this.context.menu.primaryAction();
    }
    return false;
  }

  updatePlaying(): void {
    const { ui } = this.context;
    const pressed = (name: string) => Phaser.Input.Keyboard.JustDown(ui.keys[name]);
    if (ui.keys.J.isDown || ui.mouseHeld || this.context.touch.attacking) {
      this.context.combat.attack();
    }
    if (pressed('SPACE') || pressed('SHIFT')) {
      this.context.player.dodge();
    }
    if (pressed('C')) {
      this.context.combat.parry();
    }
    for (const [index, key] of SKILL_KEYS.entries()) {
      if (pressed(key)) {
        this.context.combat.useSkill(index + 1);
      }
    }
    if (pressed('Q')) {
      this.context.player.heal();
    }
    if (pressed('V')) {
      this.context.player.heal(true);
    }
    if (pressed('R')) {
      this.context.ultimate.useUltimate();
    }
    if (pressed('E')) {
      this.context.village.interact();
    }
  }

  private bindPointer(event: string, handler: (pointer: Phaser.Input.Pointer) => void): void {
    const input = this.context.input;
    input.on(event, handler);
    this.disposers.push(() => input.off(event, handler));
  }

  destroy(): void {
    this.context.ui.listeners?.abort();
    for (const dispose of this.disposers) {
      dispose();
    }
    this.disposers.length = 0;
  }
}
