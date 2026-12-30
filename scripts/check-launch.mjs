import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  mode: 'vk',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
try {
  const bridge = { vk_app_id: 54990674, vk_user_id: 287 };
  const query = 'vk_app_id=54990674&vk_user_id=287';
  const sessions = new Set();
  let runs = 0;
  async function check(params, launch, expected) {
    // Each launch has its own module state, just like a new page.
    const platform = await vite.ssrLoadModule('/src/game/core/Platform.ts?launch=' + ++runs);
    assert.equal(platform.account, '');
    platform.bindAccount(new URLSearchParams(params), launch);
    assert.equal(platform.account, expected);
    const key = platform.localKey('progress');
    if (expected) assert.equal(key, 'vk:' + expected + ':progress');
    else {
      assert.match(key, /^vk:session-[a-z0-9]+:progress$/);
      assert.ok(!sessions.has(key));
      sessions.add(key);
    }
  }
  await check('', bridge, '287');
  await check(query, bridge, '287');
  await check(query + '&sign=provided', undefined, '287');
  await check(query, undefined, '');
  await check('', undefined, '');
  await check(query, { ...bridge, vk_user_id: 288 }, '');
  await check(query, { ...bridge, vk_app_id: 888 }, '');
  await check('vk_app_id=888', bridge, '');
  await check('vk_user_id=287&sign=provided', undefined, '');
  await check('vk_app_id=54990674&vk_user_id=0&sign=provided', undefined, '');
  const writes = new Map();
  globalThis.localStorage = {
    getItem: (key) => writes.get(key) ?? null,
    setItem: (key, value) => writes.set(key, value),
  };
  const settings = await vite.ssrLoadModule('/src/game/ui/UserSettings.ts');
  const guest = { master: 0.5, music: 0.8, effects: 0.4, muted: true };
  settings.setPreferredAudio(guest);
  settings.setOfferRevival(false);
  assert.deepEqual(settings.preferredAudio({ ...guest, muted: false }), guest);
  assert.equal(settings.offerRevival(), false);
  assert.equal(writes.size, 0);
  const platform = await vite.ssrLoadModule('/src/game/core/Platform.ts');
  platform.bindAccount(new URLSearchParams(query), bridge);
  settings.setOfferRevival(true);
  settings.setPreferredAudio(guest);
  assert.equal(writes.get('vk:287:revival-off'), '0');
  assert.deepEqual(JSON.parse(writes.get('vk:287:raid-coin-audio')), guest);
  console.log('VK launch and session isolation OK (' + runs + ' cases)');
} finally {
  await vite.close();
}
