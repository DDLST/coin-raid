import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { randomBytes } from 'node:crypto';
const remote = new Map();
let ignorePart = false,
  offline = false;
const local = new Map();
globalThis.localStorage = {
  getItem: (key) => local.get(key) ?? null,
  setItem: (k, v) => local.set(k, v),
};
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
  guest.save('manual', make(8));
  assert.equal((await device('')).read(), null);
  assert.equal(remote.has('os2_'), false);
  offline = true;
  phone.save('manual', make(199));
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
  assert.equal((await device('287', 'clean')).read().profile.coins, 400);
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
