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
  for (const [, args] of calls) assert.deepEqual(args, { ad_format: 'reward' });
  console.log('VK: preload, consent, repeated clicks, failed and confirmed rewards OK');
} finally {
  await vite.close();
  delete globalThis.window;
  delete globalThis.document;
}
