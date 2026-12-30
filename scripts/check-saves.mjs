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
  local.set('vk:2871:raid-coin-record-events', '1');
  local.set('vk:287:raid-coin-event-player', 'legacy-id');
  local.set('raid-coin-event-player', 'web');
  session.set('vk:287:raid-coin-events-v1', 'legacy-log');
  const sameTab = await device('287');
  assert.equal(local.has('vk:287:raid-coin-event-player'), false);
  assert.equal(session.has('vk:287:raid-coin-events-v1'), false);
  assert.equal(local.get('raid-coin-event-player'), 'web');
  local.delete('raid-coin-event-player');
  assert.equal(local.has('vk:287:raid-coin-record-events'), false);
  assert.equal(session.has('vk:287:raid-coin-stats-v2'), false);
  assert.equal(local.get('vk:287:raid-coin-audio'), 'volume');
  assert.equal(local.get('vk:2871:raid-coin-record-events'), '1');
  assert.equal(session.get('vk:333:raid-coin-stats-v2'), 'other');
  assert.equal(remote.get('os2_287'), 'broken');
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
  // Two copies of the same slot diverge. A restart must not silently prefer the
  // device with a later clock, nor upload the local snapshot before confirmation.
  const seed = await device('610');
  seed.save('manual', make(10));
  await seed.settled();
  const second = await device('610', 'phone');
  seed.save('manual', make(99));
  await seed.settled();
  const saved99 = remote.get('os2_610');
  second.save('manual', make(11));
  await second.settled();
  assert.equal(remote.get('os2_610'), saved99);
  assert.equal(await second.confirmed(), false);
  assert.deepEqual(second.conflicts, ['manual']);
  const restartedPhone = await device('610', 'phone');
  assert.equal(restartedPhone.comparison('manual', 'device').save.profile.coins, 11);
  assert.equal(restartedPhone.comparison('manual', 'vk').save.profile.coins, 99);
  assert.equal(await restartedPhone.resolveConflicts({}), false);
  assert.equal(restartedPhone.save('manual', make(12)), false);
  assert.equal(remote.get('os2_610'), saved99);
  assert.equal(await restartedPhone.resolveConflicts({ manual: 'vk' }), true);
  assert.equal(remote.get('os2_610'), saved99);
  assert.equal((await device('610', 'phone')).read().profile.coins, 99);
  // A third device changes the remote head while the chooser is on screen.
  seed.save('manual', make(101));
  await seed.settled();
  restartedPhone.save('manual', make(13));
  await restartedPhone.settled();
  seed.save('manual', make(102));
  await seed.settled();
  assert.equal(await restartedPhone.resolveConflicts({ manual: 'device' }), false);
  assert.equal(restartedPhone.reviewOutdated, true);
  const currentPhone = await device('610', 'phone');
  assert.equal(currentPhone.comparison('manual', 'vk').save.profile.coins, 102);
  offline = true;
  assert.equal(await currentPhone.resolveConflicts({ manual: 'device' }), false);
  assert.equal(currentPhone.comparison('manual', 'device').save.profile.coins, 13);
  offline = false;
  const win = currentPhone.resolveConflicts({ manual: 'device' });
  assert.equal(await currentPhone.resolveConflicts({ manual: 'vk' }), false);
  assert.equal(await win, true);
  assert.equal((await device('610')).read().profile.coins, 13);

  // A manual save and a checkpoint modified independently merge without a prompt.
  const desk = await device('611');
  desk.save('manual', make(7));
  desk.save('auto', make(8));
  await desk.settled();
  const mobile = await device('611', 'phone');
  offline = true;
  mobile.save('auto', make(9));
  await mobile.settled();
  offline = false;
  desk.save('manual', make(20));
  await desk.settled();
  const merged = await device('611', 'phone');
  assert.deepEqual(merged.conflicts, []);
  assert.equal(merged.read('auto').profile.coins, 9);
  assert.equal(merged.read('manual').profile.coins, 20);
  const independent = await device('611', 'other');
  assert.equal(independent.read('auto').profile.coins, 9);
  assert.equal(independent.read('manual').profile.coins, 20);

  // Discovering a conflict during a fight must not interrupt play or prevent
  // the next checkpoint from reaching the local cache.
  const home = await device('614');
  home.save('auto', make(12));
  await home.settled();
  const battle = await device('614', 'phone');
  battle.inJourney = () => true;
  home.save('auto', make(70));
  await home.settled();
  battle.save('auto', make(20));
  await battle.settled();
  assert.deepEqual(battle.conflicts, ['auto']);
  assert.equal(battle.save('auto', make(25)), true);
  await battle.settled();
  battle.inJourney = () => false;
  assert.equal(battle.comparison('auto', 'device').save.profile.coins, 25);
  assert.equal(battle.comparison('auto', 'vk').save.profile.coins, 70);
  assert.equal(battle.canPersist, false);
  assert.equal(await battle.resolveConflicts({ auto: 'device' }), true);
  assert.equal((await device('614')).read().profile.coins, 25);

  // A deletion has its own timestamp. Deleting a slot and playing it offline
  // on the other device must require a choice, even when its clock is behind.
  const beforeDeletion = await device('611');
  offline = true;
  merged.save('manual', make(50));
  merged.save('auto', make(51));
  await merged.settled();
  offline = false;
  beforeDeletion.save('manual', null);
  beforeDeletion.save('auto', make(81));
  await beforeDeletion.settled();
  const departed = await device('611', 'phone');
  assert.deepEqual(departed.conflicts, ['manual', 'auto']);
  assert.equal(departed.comparison('manual', 'vk').save, null);
  assert.equal(await departed.resolveConflicts({ manual: 'vk' }), false);
  assert.equal(await departed.resolveConflicts({ manual: 'vk', auto: 'device' }), true);
  assert.equal((await device('611')).read('manual'), null);
  assert.equal((await device('611')).read('auto').profile.coins, 51);

  // Saving a small sync marker may succeed even though the full snapshot cannot fit.
  const limited = await device('612');
  limited.save('manual', make(10));
  await limited.settled();
  const writer = await device('612', 'phone');
  writer.save('manual', make(99));
  await writer.settled();
  globalThis.localStorage = {
    ...browser,
    setItem(key, value) {
      if (key === 'pc612m') throw new Error('Quota exceeded');
      browser.setItem(key, value);
    },
  };
  assert.equal((await device('612')).read('manual').profile.coins, 99);
  globalThis.localStorage = browser;
  const limitedRetry = await device('612');
  assert.deepEqual(limitedRetry.conflicts, ['manual']);
  assert.equal((await device('612', 'reader')).read().profile.coins, 99);
  assert.equal(await limitedRetry.resolveConflicts({ manual: 'vk' }), true);
  remote.set('os2_612', '');
  const missing = await device('612');
  assert.equal(missing.read().profile.coins, 99);
  assert.deepEqual(missing.conflicts, ['manual']);
  assert.equal(await missing.resolveConflicts({ manual: 'device' }), true);
  assert.equal((await device('612', 'other')).read().profile.coins, 99);

  // Model two VK writes both passing their pre-write check before either put.
  const firstWriter = await device('613');
  firstWriter.save('manual', make(5));
  await firstWriter.settled();
  const lastWriter = await device('613', 'phone');
  const ordinaryRequest = globalThis.testStorage;
  let release,
    passed = false;
  globalThis.testStorage = async (method, args) => {
    if (method === 'VKWebAppStorageSet' && !passed) {
      if (!release)
        await new Promise((resolve) => {
          release = resolve;
        });
      else {
        passed = true;
        release();
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    }
    return ordinaryRequest(method, args);
  };
  firstWriter.save('manual', make(80));
  lastWriter.save('manual', make(90));
  await Promise.all([firstWriter.settled(), lastWriter.settled()]);
  globalThis.testStorage = ordinaryRequest;
  const copies = await Promise.all([device('613'), device('613', 'phone')]);
  const diverged = copies.find((copy) => copy.conflicts.length);
  assert.ok(diverged);
  assert.deepEqual(new Set(copies.map((copy) => copy.read().profile.coins)), new Set([80, 90]));
  assert.equal(await diverged.resolveConflicts({ manual: 'vk' }), true);
  console.log(
    'VK: restart, explicit choice, stale decisions, independent slots, deletion, quota, empty response and concurrent writes OK',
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
