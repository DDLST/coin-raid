import { stats } from '../combat/CombatRules';
import { isVK } from '../core/Platform';
import { waitForReward } from '../core/RewardAds';
import type { GameScene } from '../GameScene';

type Outcome = 'revived' | 'camp' | 'unavailable' | 'unconfirmed';

function choose(game: GameScene, check: Promise<boolean>, valid: () => boolean): Promise<Outcome> {
  const started = performance.now();
  const panel = game.element<HTMLDialogElement>('revival');
  const watch = game.element<HTMLButtonElement>('revive-watch');
  const wait = game.element('revive-wait');
  const camp = game.element<HTMLButtonElement>('revive-camp');
  const info = game.element('revive-info');
  const events = new AbortController();
  const options = { signal: events.signal };
  return new Promise<Outcome>((resolve) => {
    let retry: number | undefined;
    let showing = false;
    let ended = false;
    function finish(result: Outcome) {
      if (ended) return;
      ended = true;
      events.abort();
      game.events.off('shutdown', close);
      if (panel.open) panel.close();
      clearTimeout(retry);
      resolve(result);
    }
    function close() {
      finish('camp');
    }
    game.events.once('shutdown', close);
    wait.hidden = false;
    watch.hidden = true;
    watch.disabled = camp.disabled = false;
    info.textContent =
      'Вернись в бой с 50% здоровья и защитой на 3 секунды. Осколки и здоровье врагов сохранятся.';
    // Retry a fast no-fill once. A slow check already gave VK time to preload.
    const checked = (ready: boolean, last: boolean) => {
      if (ended) return;
      if (!valid()) return close();
      if (ready) {
        watch.hidden = false;
        wait.hidden = true;
      } else if (last) finish('unavailable');
      else
        retry = window.setTimeout(() => {
          if (ended || !valid()) return close();
          void game.rewardAds.check(true).then((ok) => checked(ok, true));
        }, 1100);
    };
    void check.then((ok) => checked(ok, performance.now() - started >= 4000));
    panel.addEventListener(
      'cancel',
      (e) => {
        e.preventDefault();
        if (!showing) close();
      },
      options,
    );
    camp.addEventListener('click', close, options);
    watch.addEventListener(
      'click',
      async () => {
        if (watch.hidden || showing || ended || document.hidden || game.element('app').inert)
          return;
        showing = true;
        watch.disabled = camp.disabled = true;
        info.textContent = 'Ждём подтверждения просмотра от ВКонтакте…';
        const reward = await waitForReward(game, 'camp');
        finish(reward === 'skipped' ? 'camp' : reward === 'granted' ? 'revived' : 'unconfirmed');
      },
      options,
    );
    try {
      panel.showModal();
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
    if (result === 'unconfirmed') game.menu.toast('Просмотр не подтверждён. Ты у костра.');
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
