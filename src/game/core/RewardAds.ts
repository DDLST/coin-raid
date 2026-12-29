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
) {
  let timer: number | undefined;
  try {
    const reply = await Promise.race([
      bridge.send(method, { ad_format: 'reward' }),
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

  check(priority = false): Promise<boolean> {
    if (!isVK || this.showing || document.hidden) return Promise.resolve(false);
    if (this.ready) return Promise.resolve(true);
    if (this.pending) return this.pending;
    if (!priority && performance.now() < this.retryAt) return Promise.resolve(false);
    this.pending = request('VKWebAppCheckNativeAds', CHECK_MS).then((ok) => {
      this.pending = undefined;
      this.readyUntil = ok ? performance.now() + READY_MS : 0;
      this.retryAt = ok ? this.readyUntil : performance.now() + RETRY_MS;
      return ok;
    });
    return this.pending;
  }

  // Show only in response to a click, with a single consumer of the confirmed result.
  async show(): Promise<boolean> {
    if (!isVK || this.showing || document.hidden || !this.readyUntil) return false;
    const fresh = this.ready;
    this.showing = true;
    this.readyUntil = 0;
    blockGame('advert', true);
    try {
      // The player may leave the menu open for a long time.
      if (!fresh && !(await request('VKWebAppCheckNativeAds', CHECK_MS))) return false;
      if (document.hidden) return false;
      return await request('VKWebAppShowNativeAds', SHOW_MS);
    } finally {
      this.showing = false;
      this.retryAt = performance.now() + 2500;
      blockGame('advert', false);
    }
  }
}
