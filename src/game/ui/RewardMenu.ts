import { PLAYER_CONFIG } from '../Constants';
import { isVK, localKey } from '../core/Platform';
import { waitForReward } from '../core/RewardAds';
import type { GameScene } from '../GameScene';
import { grantBlessing } from '../player/Blessing';
import type { BlessingKind } from '../progression/PlayerProgression';

const preference = localKey('revival-off');
export class RewardMenu {
  revivalEnabled = true;
  private revision = 0;
  private busy = false;
  private retry?: number;
  constructor(private readonly game: GameScene) {}

  bind(signal: AbortSignal) {
    for (const value of document.querySelectorAll('[data-blessing-gain]'))
      value.textContent = '+' + PLAYER_CONFIG.blessingGain;
    const setting = this.game.element<HTMLInputElement>('offer-revival');
    try {
      this.revivalEnabled = localStorage.getItem(preference) !== '1';
    } catch {
      /* session only */
    }
    setting.checked = this.revivalEnabled;
    setting.addEventListener(
      'change',
      () => {
        this.revivalEnabled = setting.checked;
        try {
          localStorage.setItem(preference, setting.checked ? '0' : '1');
        } catch {
          /* session only */
        }
      },
      { signal },
    );
    for (const kind of ['health', 'stamina'] as const) {
      this.game
        .element('bless-' + kind)
        .addEventListener('click', () => void this.claim(kind), { signal });
    }
    signal.addEventListener(
      'abort',
      () => {
        this.revision++;
        window.clearTimeout(this.retry);
      },
      { once: true },
    );
  }

  private visible() {
    const { worldState, journey, ui, flow } = this.game;
    const area = journey.progress[worldState.regionIndex];
    return (
      isVK &&
      flow.state === 'menu' &&
      ui.menuTab === 'overview' &&
      (worldState.area === 'biome' || worldState.area === 'village') &&
      !!area &&
      !area.cleared &&
      (!area.bossDead || !!journey.profile.blessing)
    );
  }

  private status(message: string, actions = false, waiting = false) {
    this.game.element('blessing').classList.toggle('waiting', waiting);
    this.game.element('blessing-note').textContent = message;
    const buttons = this.game.element('blessing-actions');
    buttons.inert = !actions;
    buttons.hidden = !(actions || waiting);
  }

  render() {
    window.clearTimeout(this.retry);
    const card = this.game.element('blessing');
    const token = ++this.revision;
    card.hidden = !this.visible();
    if (card.hidden || this.busy) return;
    const active = this.game.journey.profile.blessing;
    card.classList.toggle('granted', !!active);
    if (active) {
      const label = active.kind === 'health' ? 'здоровья' : 'выносливости';
      this.status(
        `Активно: +${PLAYER_CONFIG.blessingGain} к запасу ${label} до очищения земли. Дар сохраняется после гибели.`,
      );
      return;
    }
    const show = (ok: boolean) => {
      if (token !== this.revision || !this.visible()) return;
      this.status(
        ok
          ? 'Выбери один бонус до очищения земли. Он сохранится после гибели.'
          : 'Сейчас нет доступного ролика.',
        ok,
      );
    };
    if (this.game.rewardAds.ready) show(true);
    else {
      this.status('Проверяем доступность ролика…', false, true);
      // A failed background check can itself start a download. Give it one more chance.
      const started = performance.now();
      void this.game.rewardAds.check().then((ok) => {
        if (token !== this.revision || !this.visible()) return;
        if (ok || performance.now() - started >= 4000) return show(ok);
        this.retry = window.setTimeout(() => {
          if (token === this.revision && this.visible() && !document.hidden)
            void this.game.rewardAds.check(true).then(show);
          else show(false);
        }, 2000);
      });
    }
  }

  private async claim(kind: BlessingKind) {
    const { journey, flow, worldState, telemetry } = this.game;
    if (
      this.busy ||
      !this.visible() ||
      journey.profile.blessing ||
      this.game.element('blessing-actions').inert ||
      document.hidden ||
      this.game.element('app').inert
    )
      return;
    const area = journey.progress[worldState.regionIndex];
    const revision = flow.revision;
    this.busy = true;
    this.status('Ждём подтверждения просмотра от ВКонтакте…');
    const result = await waitForReward(this.game, 'bonus');
    this.busy = false;
    if (
      !this.visible() ||
      flow.revision !== revision ||
      area !== journey.progress[worldState.regionIndex] ||
      (!this.game.sys.isActive() && !this.game.sys.isPaused())
    )
      return;
    telemetry.record('blessing', { kind, result });
    if (result === 'skipped') {
      this.game.menu.toggleMenu();
      return;
    }
    if (result !== 'granted') {
      this.status('Просмотр не подтверждён. Можно попробовать позже.');
      return;
    }
    grantBlessing(this.game, kind);
    this.game.hud.updateHUD();
    this.render();
  }
}
