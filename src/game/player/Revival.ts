import bridge from '@vkontakte/vk-bridge';
import { stats } from '../combat/CombatRules';
import { blockGame, isVK } from '../core/Platform';
import type { GameScene } from '../GameScene';

type Outcome = 'revived' | 'camp' | 'unavailable' | 'unconfirmed';

// The check overlaps the fall animation. A late SDK response must not award a second life.
async function rewardRequest(
  method: 'VKWebAppCheckNativeAds' | 'VKWebAppShowNativeAds',
  ms: number,
) {
  let timer: number | undefined;
  try {
    const result = await Promise.race([
      bridge.send(method, { ad_format: 'reward' }),
      new Promise<null>((resolve) => {
        timer = window.setTimeout(() => resolve(null), ms);
      }),
    ]);
    return result?.result === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function choose(game: GameScene): Promise<Outcome> {
  const panel = game.element<HTMLDialogElement>('revival');
  const watch = game.element<HTMLButtonElement>('revive-watch');
  const camp = game.element<HTMLButtonElement>('revive-camp');
  const info = game.element('revive-info');
  const events = new AbortController();
  const options = { signal: events.signal };
  return new Promise<Outcome>((resolve) => {
    let showing = false;
    let ended = false;
    function finish(result: Outcome) {
      if (ended) return;
      ended = true;
      events.abort();
      game.events.off('shutdown', close);
      if (panel.open) panel.close();
      if (showing) blockGame('advert', false);
      resolve(result);
    }
    function close() {
      finish('camp');
    }
    game.events.once('shutdown', close);
    watch.disabled = camp.disabled = false;
    info.textContent =
      'Вернись в бой с 50% здоровья и защитой на 3 секунды. Осколки и здоровье врагов сохранятся.';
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
        if (showing || ended || document.hidden || game.element('app').inert) return;
        showing = true;
        watch.disabled = camp.disabled = true;
        info.textContent = 'Ждём подтверждения просмотра от ВКонтакте…';
        blockGame('advert', true);
        const ok = await rewardRequest('VKWebAppShowNativeAds', 90000);
        finish(ok ? 'revived' : 'unconfirmed');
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
  if (!isVK || worldState.area !== 'biome' || typeof HTMLDialogElement === 'undefined') return;
  const area = journey.progress[worldState.regionIndex];
  if (!area || area.cleared || area.bossDead || area.revivalUsed) return;
  return rewardRequest('VKWebAppCheckNativeAds', 1600);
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
  const available = await check;
  if (!valid()) return;
  const result = available ? await choose(game) : 'unavailable';
  if (!valid()) return;
  game.controls.resetInput();
  game.telemetry.record('revival', { result });
  if (result !== 'revived' || area.revivalUsed) {
    game.world.respawn();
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
