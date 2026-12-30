import assert from 'node:assert/strict';
import { createServer } from 'vite';

// Exercise the actual VK-mode service without contacting VK or displaying real ads.
const vite = await createServer({
  configFile: false,
  mode: 'vk',
  ssr: { noExternal: ['@vkontakte/vk-bridge'] },
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  plugins: [
    {
      name: 'test-vk-reward',
      enforce: 'pre',
      resolveId(id) {
        if (id === '@vkontakte/vk-bridge') return '\0test-bridge';
      },
      load(id) {
        if (id === '\0test-bridge')
          return 'export default { send: (...args) => window.testSend(...args) }';
      },
    },
  ],
});

const app = { inert: false };
const calls = [];
const check = 'VKWebAppCheckNativeAds';
const show = 'VKWebAppShowNativeAds';
const replies = [];
globalThis.window = {
  setTimeout,
  clearTimeout,
  testSend(method, args) {
    calls.push([method, args]);
    return replies.shift();
  },
};
globalThis.document = { hidden: false, getElementById: () => app };
try {
  const { RewardAds } = await vite.ssrLoadModule('/src/game/core/RewardAds.ts');
  const ads = new RewardAds();
  assert.equal(await ads.show(), false);
  document.hidden = true;
  ads.warm();
  assert.equal(await ads.check(true), false);
  assert.equal(calls.length, 0);
  document.hidden = false;
  replies.push({ result: false });
  ads.warm();
  ads.warm();
  assert.equal(await ads.check(true), false);
  assert.equal(await ads.check(), false);
  assert.equal(await ads.show(), false);
  assert.equal(calls.length, 1);
  replies.push({ result: true });
  assert.equal(await ads.check(true), true);
  assert.equal(await ads.check(), true);
  assert.equal(calls.length, 2);
  let finish;
  replies.push(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const watch = ads.show();
  assert.equal(app.inert, true);
  assert.equal(await ads.show(), false);
  assert.equal(await ads.check(true), false);
  finish({ result: true });
  assert.equal(await watch, true);
  assert.equal(app.inert, false);
  assert.equal(await ads.show(), false);
  assert.deepEqual(
    calls.map(([method]) => method),
    [check, check, show],
  );
  for (const reply of [{ result: false }, { result: 'true' }, null, new Error('cancelled')]) {
    replies.push({ result: true });
    assert.equal(await ads.check(true), true);
    replies.push(reply instanceof Error ? Promise.reject(reply) : reply);
    assert.equal(await ads.show(), false);
    assert.equal(app.inert, false);
    assert.equal(ads.ready, false);
  }
  // A stalled native request must not hold the scene hostage after cancellation.
  replies.push({ result: true });
  assert.equal(await ads.check(true), true);
  let delayed;
  replies.push(
    new Promise((resolve) => {
      delayed = resolve;
    }),
  );
  const controller = new AbortController();
  const pending = ads.show(controller.signal);
  assert.equal(app.inert, true);
  controller.abort();
  assert.equal(await pending, false);
  assert.equal(app.inert, false);
  assert.equal(await ads.check(true), false);
  delayed({ result: true });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.inert, false);
  assert.equal(ads.ready, false);
  replies.push({ result: true });
  assert.equal(await ads.check(true), true);
  const before = calls.length;
  assert.equal(await ads.show(controller.signal), false);
  assert.equal(calls.length, before);
  // Cancelling during a stale readiness recheck must never launch a video.
  ads.readyUntil = performance.now() - 1;
  const stale = new AbortController();
  replies.push(
    new Promise((resolve) => {
      delayed = resolve;
    }),
  );
  const retry = ads.show(stale.signal);
  stale.abort();
  assert.equal(await retry, false);
  delayed({ result: true });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.length, before + 1);
  assert.equal(calls.at(-1)[0], check);
  assert.equal(app.inert, false);
  replies.push({ result: true }, { result: true });
  assert.equal(await ads.check(true), true);
  assert.equal(await ads.show(), true);
  // Advance the fallback clock without waiting for a real video.
  replies.push({ result: true }, new Promise(() => {}));
  assert.equal(await ads.check(true), true);
  let expire;
  window.setTimeout = (callback, ms) => {
    assert.equal(ms, 120000);
    expire = callback;
  };
  const timeout = ads.show();
  assert.equal(app.inert, true);
  expire();
  assert.equal(await timeout, false);
  assert.equal(app.inert, false);
  window.setTimeout = setTimeout;
  for (const [, args] of calls) assert.deepEqual(args, { ad_format: 'reward' });
  // Run the complete death dialog on a virtual clock. Unavailable ads must
  // leave a choice instead of resetting the fight.
  const { prepareRevival, resolveDeath } = await vite.ssrLoadModule('/src/game/player/Revival.ts');
  const { newProfile } = await vite.ssrLoadModule('/src/game/progression/PlayerProgression.ts');
  const { EventEmitter } = await import('node:events');
  globalThis.HTMLDialogElement = class extends EventTarget {
    open = false;
    showModal() {
      this.open = true;
    }
    close() {
      this.open = false;
    }
    click() {
      this.dispatchEvent(new Event('click'));
    }
  };
  globalThis.MutationObserver = class {
    observe() {}
    disconnect() {}
  };
  globalThis.document = Object.assign(new EventTarget(), {
    hidden: false,
    getElementById: () => app,
  });
  const nodes = new Map([['app', app]]);
  const element = (id) => {
    if (!nodes.has(id)) nodes.set(id, new HTMLDialogElement());
    return nodes.get(id);
  };
  const tasks = new Map();
  let serial = 0;
  window.setTimeout = (run, delay) => {
    tasks.set(++serial, { run, delay });
    return serial;
  };
  window.clearTimeout = (id) => tasks.delete(id);
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  async function advance(ms) {
    assert.equal(tasks.size, 1);
    const [id, task] = tasks.entries().next().value;
    assert.equal(task.delay, ms);
    tasks.delete(id);
    task.run();
    await settle();
  }
  let camps = 0;
  const area = { coins: 24 };
  const game = {
    element,
    events: new EventEmitter(),
    rewardAds: ads,
    rewards: { revivalEnabled: true },
    journey: { progress: [area], profile: newProfile() },
    worldState: { regionIndex: 0, area: 'biome' },
    hero: { hp: 0 },
    flow: {
      revision: 1,
      state: 'dying',
      transitionTo(next) {
        this.state = next;
      },
    },
    sys: { isActive: () => true },
    controls: { resetInput() {} },
    world: { respawn: () => camps++ },
    telemetry: { record() {} },
    visuals: {
      player: {
        setAlpha() {
          return this;
        },
        setAngle() {
          return this;
        },
        clearTint() {},
      },
    },
    actors: { drawActors() {} },
    hud: { updateHUD() {} },
    effects: { addEffect() {} },
    menu: { toast() {} },
  };
  const death = () => resolveDeath(game, prepareRevival(game));
  const panel = element('revival');
  const watchButton = element('revive-watch');
  const tryAgain = element('revive-retry');
  const campButton = element('revive-camp');
  // A fast no-fill followed by a slow timeout, empty response, then no-fill.
  replies.push({ result: false }, new Promise(() => {}), undefined, { result: false });
  const first = death();
  await settle();
  assert.equal(panel.open, true);
  await advance(2000);
  await advance(6000);
  await advance(4000);
  await advance(8000);
  assert.equal(tasks.size, 0);
  assert.equal(tryAgain.hidden, false);
  assert.equal(watchButton.hidden, true);
  assert.equal(camps, 0);
  assert.equal(panel.open, true);
  replies.push({ result: true }, { result: false });
  tryAgain.click();
  tryAgain.click();
  await settle();
  assert.equal(watchButton.hidden, false);
  watchButton.click();
  await settle();
  assert.equal(camps, 0);
  assert.equal(area.revivalUsed, undefined);
  assert.equal(tryAgain.hidden, false);
  assert.equal(panel.open, true);
  campButton.click();
  await first;
  assert.equal(camps, 1);
  assert.equal(panel.open, false);

  // No retry survives an opt-out.
  replies.push({ result: false });
  const leaving = death();
  await settle();
  campButton.click();
  await leaving;
  assert.equal(tasks.size, 0);
  assert.equal(camps, 2);

  // Hide during the countdown, then resume the pending check. Only a click
  // after an affirmative availability check may request the actual video.
  const start = calls.length;
  replies.push({ result: false }, { result: true }, { result: true });
  const last = death();
  await settle();
  document.hidden = true;
  await advance(2000);
  assert.equal(calls.length, start + 1);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.equal(calls.length, start + 2);
  assert.equal(watchButton.hidden, false);
  watchButton.click();
  watchButton.click();
  await last;
  const params = { ad_format: 'reward', use_waterfall: true };
  assert.deepEqual(calls.slice(start), [
    [check, { ad_format: 'reward' }],
    [check, params],
    [show, params],
  ]);
  assert.equal(game.hero.hp, 50);
  assert.equal(game.hero.hurtLeft, 3);
  assert.equal(area.coins, 24);
  assert.equal(area.revivalUsed, true);
  assert.equal(prepareRevival(game), undefined);
  assert.equal(camps, 2);
  assert.equal(tasks.size, 0);
  assert.equal(game.events.listenerCount('shutdown'), 0);
  console.log(
    'VK revival: no fill, delayed retry, visibility, explicit camp and single revival OK',
  );
  console.log(
    'VK: preload, consent, skip, late responses, timeout, repeated clicks and confirmed rewards OK',
  );
} finally {
  await vite.close();
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.HTMLDialogElement;
  delete globalThis.MutationObserver;
}
