import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { randomBytes } from 'node:crypto';
const remote = new Map();
let ignorePart = false,
  offline = false;
const local = new Map();
const session = new Map();
const storage = (items) => ({
  getItem: (key) => items.get(key) ?? null,
  setItem: (key, value) => items.set(key, value),
  removeItem: (key) => items.delete(key),
  get length() {
    return items.size;
  },
  key: (index) => [...items.keys()][index] ?? null,
});
globalThis.localStorage = storage(local);
globalThis.sessionStorage = storage(session);
globalThis.testStorage = async (method, args) => {
  if (offline) throw new Error('offline');
  if (method === 'VKWebAppStorageGet')
    return { keys: args.keys.map((key) => ({ key, value: remote.get(key) ?? '' })) };
  assert.equal(method, 'VKWebAppStorageSet');
  assert.ok(args.key.length < 64 && args.value.length < 4096);
  if (!ignorePart || !/_[ab]1$/.test(args.key)) remote.set(args.key, args.value);
  return { result: true };
};
const vite = await createServer({
  configFile: false,
  mode: 'vk',
  ssr: { noExternal: ['@vkontakte/vk-bridge'] },
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  plugins: [
    {
      name: 'mock-vk',
      enforce: 'pre',
      resolveId(id) {
        if (id === '@vkontakte/vk-bridge') return '\0mock-storage';
      },
      load(id) {
        if (id === '\0mock-storage') return 'export default {send:globalThis.testStorage}';
      },
    },
  ],
});
try {
  const load = (key) => vite.ssrLoadModule('/src/game/' + key + '.ts');
  const platform = await load('core/Platform');
  const launch = new URLSearchParams('vk_app_id=54990674&vk_user_id=287');
  platform.bindAccount(launch, { vk_app_id: 54990674, vk_user_id: 333 });
  assert.equal(platform.account, '');
  platform.bindAccount(launch, { vk_app_id: 54990674, vk_user_id: 287 });
  assert.equal(platform.localKey('old'), 'vk:287:old');
  const { SaveSlots } = await load('persistence/SaveSlots');
  const { newProfile } = await load('progression/PlayerProgression');
  const { REGIONS } = await load('Constants');
  const make = (coins) => ({
    version: 7,
    manual: true,
    savedAt: '2025-10-11T11:11:00.000Z',
    region: 0,
    progress: REGIONS.map(() => ({ coins: 0 })),
    profile: { ...newProfile(), coins },
  });
  const device = async (id, dir = 'pc') => {
    const slots = new SaveSlots(id, dir + id + 'm', dir + id + 'a');
    await slots.start();
    await slots.settled();
    return slots;
  };
  local.set('pc287m', JSON.stringify(make(12)));
  const pc = await device('287');
  assert.equal(pc.read().profile.coins, 12);
  assert.ok(remote.has('os2_287'));
  pc.save('auto', make(45));
  pc.save('auto', make(57));
  pc.restoreWeapons(['dawnblade']);
  await pc.settled();
  const phone = await device('287', 'phone');
  assert.equal(phone.read('manual').profile.coins, 12);
  assert.equal(phone.read().profile.coins, 57);
  const arsenal = [];
  phone.restoreWeapons(arsenal);
  assert.deepEqual(arsenal, ['dawnblade']);
  const other = await device('333');
  assert.equal(other.read(), null);
  other.save('manual', make(300));
  await other.settled();
  assert.equal((await device('287')).read().profile.coins, 57);
  const guest = await device('');
  assert.equal(guest.canPersist, false);
  assert.equal(guest.save('manual', make(8)), false);
  assert.equal(await guest.confirmed(), false);
  assert.equal((await device('')).read(), null);
  assert.equal(remote.has('os2_'), false);
  offline = true;
  assert.equal(phone.canPersist, true);
  assert.equal(phone.save('manual', make(199)), true);
  await phone.settled();
  assert.match(phone.notice, /устройстве/);
  offline = false;
  const resumed = await device('287', 'phone');
  assert.equal((await device('287', 'tablet')).read().profile.coins, 199);
  resumed.save('manual', null);
  await resumed.settled();
  const synced = await device('287');
  assert.equal(synced.read('manual'), null);
  assert.equal(synced.read().profile.coins, 57);
  const previous = remote.get('os2_287');
  const large = { ...make(400), test: randomBytes(4200).toString('base64') };
  ignorePart = true;
  synced.save('auto', large);
  await synced.settled();
  assert.equal(remote.get('os2_287'), previous);
  assert.equal((await device('287', 'other')).read().profile.coins, 57);
  ignorePart = false;
  synced.save('auto', large);
  await synced.settled();
  assert.match(remote.get('os2_287'), /^@a/);
  assert.equal((await device('287', 'new')).read().profile.coins, 400);
  const oldHead = remote.get('os2_287');
  ignorePart = true;
  synced.save('auto', { ...large, profile: make(501).profile });
  await synced.settled();
  assert.equal(remote.get('os2_287'), oldHead);
  assert.equal((await device('287', 'clean')).read().profile.coins, 400);
  ignorePart = false;
  remote.set('os2_404', remote.get('os2_333'));
  assert.equal((await device('404')).read(), null);
  pc.save('auto', make(888));
  await pc.settled();
  assert.equal(remote.get('os2_287'), oldHead);
  assert.match(pc.notice, /изменилась/);
  remote.set('os2_287', 'broken');
  const fallback = await device('287', 'clean');
  assert.equal(fallback.read().profile.coins, 400);
  assert.match(fallback.notice, /прочитать сохранение/);
  // Explicit profile deletion is separate from clearing the two visible slots.
  await assert.rejects(guest.eraseAll());
  const { resetKey } = await load('persistence/VkStorage');
  const marker = await resetKey('os2_287');
  const otherSave = remote.get('os2_333');
  local.set('vk:287:raid-coin-record-events', '1');
  local.set('vk:287:raid-coin-audio', 'volume');
  local.set('vk:287:revival-off', '1');
  local.set('vk:2871:raid-coin-audio', 'other');
  local.set('vk:287:different-project', 'keep');
  session.set('vk:287:raid-coin-stats-v2', 'private');
  session.set('vk:333:raid-coin-stats-v2', 'other');
  remote.set('os2_287_b15', 'old revision');
  const sameTab = await device('287');
  offline = true;
  await assert.rejects(synced.eraseAll());
  assert.equal(remote.get('os2_287'), 'broken');
  offline = false;
  ignorePart = true;
  await assert.rejects(synced.eraseAll(), /remains/);
  assert.match(remote.get(marker), /^!/);
  const interrupted = await device('287', 'old');
  assert.ok(interrupted.deletionInterrupted);
  assert.equal(interrupted.canPersist, false);
  assert.equal(interrupted.read(), null);
  assert.equal(interrupted.save('auto', make(902)), false);
  ignorePart = false;
  const clearing = synced.eraseAll();
  assert.equal(synced.eraseAll(), clearing);
  assert.equal(synced.save('auto', make(901)), false);
  await clearing;
  assert.equal(synced.read(), null);
  assert.equal(sameTab.canPersist, false);
  assert.equal(sameTab.save('manual', make(900)), false);
  assert.match(remote.get(marker), /^[a-f0-9]{32}$/);
  for (const [key, value] of remote) if (/^os2_287($|_)/.test(key)) assert.equal(value, '');
  assert.equal(remote.get('os2_333'), otherSave);
  assert.equal(local.get('vk:2871:raid-coin-audio'), 'other');
  assert.equal(local.get('vk:287:different-project'), 'keep');
  assert.equal(session.get('vk:333:raid-coin-stats-v2'), 'other');
  assert.equal(session.has('vk:287:raid-coin-stats-v2'), false);
  for (const key of local.keys())
    assert.doesNotMatch(key, /^vk:287:(raid-coin-|revival-off)|^pc287[ma]$/);
  // A second device with a valid but stale save must not restore erased data.
  const fresh = await device('287');
  assert.equal(fresh.read(), null);
  const profileWeapons = [];
  fresh.restoreWeapons(profileWeapons);
  assert.deepEqual(profileWeapons, []);
  resumed.save('manual', make(999));
  await resumed.settled();
  assert.equal(remote.get('os2_287'), '');
  // A packet from an outstanding, pre-deletion request is harmless too.
  remote.set('os2_287', previous);
  assert.equal((await device('287', 'phone')).read(), null);
  const restarted = await device('287');
  restarted.save('manual', make(42));
  await restarted.settled();
  assert.ok(await restarted.confirmed());
  assert.equal((await device('287', 'tablet')).read().profile.coins, 42);
  restarted.save('auto', large);
  await restarted.settled();
  assert.equal((await device('287', 'phone')).read().profile.coins, 400);
  // Queueing a save immediately before erasure cannot bring it back.
  restarted.save('manual', make(555));
  await restarted.eraseAll();
  assert.equal((await device('287')).read(), null);
  assert.equal((await device('333')).read().profile.coins, 300);
  // A WebView with blocked storage cannot re-import old caches or report a false success.
  const locked = await device('333');
  const browser = globalThis.localStorage;
  globalThis.localStorage = {
    ...browser,
    removeItem() {
      throw new Error('blocked');
    },
  };
  await assert.rejects(locked.eraseAll(), /Local reset/);
  const cloudOnly = await device('333', 'mobile');
  assert.equal(cloudOnly.read(), null);
  assert.equal(cloudOnly.canPersist, true);
  assert.equal(cloudOnly.save('auto', make(21)), false);
  assert.ok(await cloudOnly.confirmed());
  // A previous cloud success cannot authorize exit after the next save fails.
  offline = true;
  assert.equal(cloudOnly.save('manual', make(22)), false);
  assert.equal(await cloudOnly.confirmed(), false);
  assert.match(cloudOnly.notice, /не подтверждена/);
  assert.equal(cloudOnly.read('manual').profile.coins, 22);
  offline = false;
  assert.equal(cloudOnly.save('manual', make(22)), false);
  assert.ok(await cloudOnly.confirmed());
  globalThis.localStorage = browser;
  await locked.eraseAll();
  assert.equal((await device('333')).read().profile.coins, 22);
  console.log(
    'VK: full wipe, both banks, local and session data, pending wipe/retry, stale devices and queued writes OK',
  );
  const { GameStateSystem } = await load('core/GameStateSystem');
  const { MenuController } = await load('ui/MenuController');
  const flow = new GameStateSystem();
  flow.transitionTo('playing');
  flow.transitionTo('menu');
  const nodes = new Map();
  const element = (id) => {
    if (!nodes.has(id)) nodes.set(id, { focus() {}, disabled: false });
    return nodes.get(id);
  };
  const menu = new MenuController({
    flow,
    ui: {},
    saves: guest,
    element,
    controls: { resetInput() {} },
  });
  let exits = 0;
  menu.commitExit = () => exits++;
  menu.confirmExit('title');
  assert.equal(element('confirm-save').hidden, true);
  assert.match(element('confirm-message').textContent, /Нет ID VK/);
  await menu.saveAndExit();
  assert.equal(exits, 0);
  menu.cancelExit();
  assert.equal(flow.state, 'menu');

  let calls = 0,
    reply;
  const storageMenu = new MenuController({
    flow,
    ui: {},
    element,
    controls: { resetInput() {} },
    saves: {
      canPersist: true,
      notice: 'Сбой записи',
      finishSave: () =>
        new Promise((resolve) => {
          calls++;
          reply = resolve;
        }),
    },
  });
  storageMenu.commitExit = () => exits++;
  storageMenu.confirmExit('title');
  const pending = storageMenu.saveAndExit();
  await storageMenu.saveAndExit();
  assert.equal(calls, 1);
  assert.equal(element('confirm-save').disabled, true);
  assert.equal(element('confirm-discard').disabled, false);
  reply(false);
  await pending;
  assert.equal(element('confirm-message').textContent, 'Сбой записи');
  assert.equal(element('confirm-save').disabled, false);
  const retry = storageMenu.saveAndExit();
  storageMenu.cancelExit();
  storageMenu.confirmExit('title');
  reply(true);
  await retry;
  assert.equal(exits, 0);
  const current = storageMenu.saveAndExit();
  reply(true);
  await current;
  assert.equal(exits, 1);
  console.log('VK exit: guest notice, retry, cancel, duplicate click and late reply OK');
  const { footAt, STRIDE, rise } = await load('rendering/textures/RunCycle');
  for (let i = 0; i < 100; i++) {
    const u = i / 100;
    const a = footAt(u),
      b = footAt(u + 0.5);
    assert.ok(a.lift >= 0 && b.lift >= 0 && rise(u) >= 0);
    if (u < 0.37) assert.ok(Math.abs(a.x - footAt(u + 0.01).x - STRIDE * 0.01) < 0.001);
    if (u < 0.38) assert.ok(b.lift > 0);
  }
  console.log(
    'VK: account isolation, local migration, offline, permanent unlocks, two slots, conflict, deletion, partial writes and gait OK',
  );
} finally {
  await vite.close();
}
