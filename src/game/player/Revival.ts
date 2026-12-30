import { stats } from '../combat/CombatRules';
import { isVK } from '../core/Platform';
import { waitForReward } from '../core/RewardAds';
import type { GameScene } from '../GameScene';

type Outcome = 'revived' | 'camp' | 'unavailable';

// Delay after each negative response, not a deadline for the player's choice.
const RETRY_DELAYS = [2000, 4000, 8000];

function choose(game: GameScene, check: Promise<boolean>, valid: () => boolean): Promise<Outcome> {
  const panel = game.element<HTMLDialogElement>('revival');
  const watch = game.element<HTMLButtonElement>('revive-watch');
  const wait = game.element('revive-wait');
  const retry = game.element<HTMLButtonElement>('revive-retry');
  const camp = game.element<HTMLButtonElement>('revive-camp');
  const info = game.element('revive-info');
  const app = game.element('app');
  const events = new AbortController();
  const options = { signal: events.signal };
  const description =
    'Вернись в бой с 50% здоровья и защитой на 3 секунды. Осколки и здоровье врагов сохранятся.';
  return new Promise<Outcome>((resolve) => {
    let timer: number | undefined;
    let showing = false;
    let ended = false;
    let deferred: number | undefined;
    const blocked = () => document.hidden || app.inert;
    const observer = new MutationObserver(resume);
    function finish(result: Outcome) {
      if (ended) return;
      ended = true;
      window.clearTimeout(timer);
      observer.disconnect();
      events.abort();
      game.events.off('shutdown', close);
      if (panel.open) panel.close();
      resolve(result);
    }
    function close() {
      finish('camp');
    }
    function status(mode: 'waiting' | 'watch' | 'retry', message = description) {
      info.textContent = message;
      wait.hidden = mode !== 'waiting';
      watch.hidden = mode !== 'watch';
      retry.hidden = mode !== 'retry';
      watch.disabled = camp.disabled = false;
    }
    function resume() {
      if (deferred === undefined || blocked() || ended) return;
      const attempt = deferred;
      deferred = undefined;
      void checkAd(attempt);
    }
    async function checkAd(attempt: number, initial?: Promise<boolean>) {
      if (ended || !valid()) return close();
      if (blocked()) {
        deferred = attempt;
        return;
      }
      wait.textContent = 'Проверяем доступность ролика…';
      status('waiting');
      // Try VK's alternative inventory after a miss. A ready check and its
      // subsequent show always use the same parameters, on web and mobile.
      const ready = await (initial ?? game.rewardAds.check(true, attempt % 2 === 1));
      if (ended || !valid()) return close();
      if (ready) return status('watch');
      if (blocked()) {
        deferred = attempt;
        return;
      }
      if (attempt >= RETRY_DELAYS.length) {
        status(
          'retry',
          'ВКонтакте пока не предложил ролик. Повтори проверку или вернись к костру.',
        );
        return;
      }
      wait.textContent = 'Ждём ролик от VK…';
      timer = window.setTimeout(() => void checkAd(attempt + 1), RETRY_DELAYS[attempt]);
    }
    game.events.once('shutdown', close);
    document.addEventListener('visibilitychange', resume, options);
    observer.observe(app, { attributes: true, attributeFilter: ['inert'] });
    panel.addEventListener(
      'cancel',
      (e) => {
        e.preventDefault();
        if (!showing) close();
      },
      options,
    );
    camp.addEventListener('click', close, options);
    retry.addEventListener(
      'click',
      () => {
        if (!retry.hidden && !showing && !blocked()) void checkAd(0);
      },
      options,
    );
    watch.addEventListener(
      'click',
      async () => {
        if (watch.hidden || showing || ended || blocked()) return;
        if (!valid()) return close();
        showing = true;
        watch.disabled = camp.disabled = true;
        info.textContent = 'Ждём подтверждения просмотра от ВКонтакте…';
        const reward = await waitForReward(game, 'camp');
        if (ended || !valid()) return close();
        if (reward === 'granted') return finish('revived');
        if (reward === 'skipped') return close();
        showing = false;
        status(
          'retry',
          'VK не подтвердил просмотр. Можно запросить ролик ещё раз или вернуться к костру.',
        );
      },
      options,
    );
    status('waiting');
    try {
      panel.showModal();
      void checkAd(0, check);
    } catch {
      finish('unavailable');
    }
  });
}

export function prepareRevival(game: GameScene): Promise<boolean> | undefined {
  const { worldState, journey } = game;
  if (
    !isVK ||
    !game.rewards.revivalEnabled ||
    worldState.area !== 'biome' ||
    typeof HTMLDialogElement === 'undefined'
  )
    return;
  const area = journey.progress[worldState.regionIndex];
  if (!area || area.cleared || area.bossDead || area.revivalUsed) return;
  return game.rewardAds.check(true);
}

export async function resolveDeath(game: GameScene, check: Promise<boolean>) {
  const { flow, hero, visuals, journey, worldState } = game;
  const area = journey.progress[worldState.regionIndex];
  const revision = flow.revision;
  const current = () => game.sys.isActive() || game.sys.isPaused();
  const valid = () =>
    current() &&
    flow.state === 'dying' &&
    flow.revision === revision &&
    area === journey.progress[worldState.regionIndex];
  if (!valid()) return;
  const result = await choose(game, check, valid);
  if (!valid()) return;
  game.controls.resetInput();
  game.telemetry.record('revival', { result });
  if (result !== 'revived' || area.revivalUsed) {
    game.world.respawn();
    if (result === 'unavailable') game.menu.toast('Ролик недоступен. Ты у костра.');
    return;
  }
  area.revivalUsed = true;
  journey.dirty = true;
  hero.hp = Math.ceil(stats(journey.profile).maxHP / 2);
  hero.hurtLeft = 3;
  hero.hurtFlash = hero.deathLeft = hero.slowed = hero.guardLeft = 0;
  visuals.player.setAlpha(1).setAngle(0).clearTint();
  flow.transitionTo('playing');
  game.actors.drawActors();
  game.hud.updateHUD();
  game.effects.addEffect('ring', visuals.player, 0x70f2dc, 80);
  game.menu.toast('Душа восстановлена · 3 секунды защиты');
}
