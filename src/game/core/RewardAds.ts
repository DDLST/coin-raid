import { closeDialog, isDialogOpen, openDialog } from '../ui/Dialog';
import type { GameScene } from '../GameScene';
import bridge from '@vkontakte/vk-bridge';
import { blockGame, isVK } from './Platform';

// VK owns the video cache. Only remember the result of a recent check.
const READY_MS = 35000;
const RETRY_MS = 20000;
const CHECK_MS = 6000;
const SHOW_MS = 120000;

async function request(
  method: 'VKWebAppCheckNativeAds' | 'VKWebAppShowNativeAds',
  timeout: number,
  waterfall: boolean,
) {
  let timer: number | undefined;
  try {
    const reply = await Promise.race([
      bridge.send(
        method,
        waterfall ? { ad_format: 'reward', use_waterfall: true } : { ad_format: 'reward' },
      ),
      new Promise<null>((resolve) => {
        timer = window.setTimeout(() => resolve(null), timeout);
      }),
    ]);
    return reply?.result === true;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export class RewardAds {
  private pending?: Promise<boolean>;
  private readyUntil = 0;
  private readyWithWaterfall = false;
  private retryAt = 0;
  private showing = false;

  get ready() {
    return !this.showing && performance.now() < this.readyUntil;
  }

  // Called only in active play. No interval in the background, shop or pause screen.
  warm() {
    if (
      isVK &&
      !document.hidden &&
      performance.now() >= this.retryAt &&
      !this.pending &&
      !this.showing
    )
      void this.check();
  }

  check(priority = false, waterfall = false): Promise<boolean> {
    if (!isVK || this.showing || document.hidden) return Promise.resolve(false);
    if (this.ready) return Promise.resolve(true);
    if (this.pending) return this.pending;
    if (!priority && performance.now() < this.retryAt) return Promise.resolve(false);
    this.pending = request('VKWebAppCheckNativeAds', CHECK_MS, waterfall).then((ok) => {
      this.pending = undefined;
      this.readyWithWaterfall = ok && waterfall;
      this.readyUntil = ok ? performance.now() + READY_MS : 0;
      this.retryAt = ok ? this.readyUntil : performance.now() + RETRY_MS;
      return ok;
    });
    return this.pending;
  }

  // Cancelling releases gameplay immediately. VK may still resolve the original
  // request later, so keep the single-show lock until it settles or times out.
  async show(signal?: AbortSignal): Promise<boolean> {
    if (!isVK || this.showing || document.hidden || !this.readyUntil || signal?.aborted)
      return false;
    const fresh = this.ready;
    this.showing = true;
    this.readyUntil = 0;
    blockGame('advert', true);
    const pending = this.play(fresh, this.readyWithWaterfall, signal).finally(() => {
      this.showing = false;
      this.retryAt = performance.now() + 2500;
    });
    let cancel: () => void;
    const skipped = new Promise<boolean>((resolve) => {
      cancel = () => resolve(false);
      if (signal?.aborted) cancel();
      else signal?.addEventListener('abort', cancel, { once: true });
    });
    try {
      const ok = await Promise.race([pending, skipped]);
      return ok && !signal?.aborted;
    } finally {
      signal?.removeEventListener('abort', cancel!);
      blockGame('advert', false);
    }
  }
  private async play(fresh: boolean, waterfall: boolean, signal?: AbortSignal) {
    if (!fresh && !(await request('VKWebAppCheckNativeAds', CHECK_MS, waterfall))) return false;
    if (document.hidden || signal?.aborted) return false;
    return request('VKWebAppShowNativeAds', SHOW_MS, waterfall);
  }
}

// The dialog lives outside the inert game. Only VK can close its native player.
export async function waitForReward(game: GameScene, source: 'camp' | 'bonus') {
  const panel = game.element<HTMLDialogElement>('ad-wait');
  if (isDialogOpen(panel)) return 'unconfirmed';
  const skip = game.element<HTMLButtonElement>('ad-skip');
  const controller = new AbortController();
  const cancel = (event?: Event) => {
    event?.preventDefault();
    controller.abort();
  };
  const shutdown = () => controller.abort();
  skip.textContent = source === 'camp' ? 'К костру без воскрешения' : 'Продолжить без бонуса';
  skip.addEventListener('click', cancel);
  panel.addEventListener('cancel', cancel);
  game.events.once('shutdown', shutdown);
  try {
    openDialog(panel);
    const ok = await game.rewardAds.show(controller.signal);
    if (controller.signal.aborted) return 'skipped';
    return ok ? 'granted' : 'unconfirmed';
  } catch {
    return 'unconfirmed';
  } finally {
    game.events.off('shutdown', shutdown);
    skip.removeEventListener('click', cancel);
    panel.removeEventListener('cancel', cancel);
    closeDialog(panel);
  }
}
