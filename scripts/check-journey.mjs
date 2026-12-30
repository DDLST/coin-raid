import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  mode: 'vk',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
try {
  const load = (path) => vite.ssrLoadModule('/src/game/' + path + '.ts');
  const { AchievementSystem } = await load('quests/AchievementSystem');
  const { REGIONS, FAST_CLEAR_SECONDS, ACHIEVEMENTS } = await load('Constants');
  const { newProfile } = await load('progression/PlayerProgression');
  const { newQuests } = await load('quests/TrialRules');
  const journey = {
    progress: REGIONS.map(() => ({ bossDead: false, cleared: false, elapsed: 0 })),
    profile: newProfile(),
    tutorialCompleted: false,
    quests: REGIONS.map((_, i) => newQuests(i)),
    elapsed: 0,
    kills: 0,
    deaths: 0,
  };
  const worldState = { area: 'biome', regionIndex: 0, enemies: [] };
  const ui = { pendingAchievements: [] };
  const context = { journey, worldState, ui };
  const system = new AchievementSystem(context);
  const awards = journey.profile.achievements;
  system.syncAchievements();
  assert.deepEqual(awards, []);
  journey.tutorialCompleted = true;
  system.syncAchievements();
  assert.deepEqual(awards, ['training']);
  system.survived(true);
  assert.deepEqual(awards, ['training', 'survivor']);
  system.survived(false);
  system.survived(false);
  assert.deepEqual(ui.pendingAchievements, ['training', 'survivor', 'unscathed']);
  for (const [i, p] of journey.progress.entries()) {
    const fast = 'swift_' + i;
    p.elapsed = 1;
    system.cleared(i);
    assert.ok(!awards.includes(fast));
    p.bossDead = true;
    p.cleared = true;
    journey.quests[i][0].complete = true;
    p.elapsed = FAST_CLEAR_SECONDS[i] + 0.01;
    system.cleared(i);
    system.syncAchievements();
    assert.ok(!awards.includes(fast));
    assert.ok(awards.includes('boss_' + i));
    assert.equal(awards.includes('trials'), i === 7);
    p.elapsed = FAST_CLEAR_SECONDS[i];
    system.cleared(i);
    assert.ok(awards.includes(fast));
  }
  assert.equal(awards.length, new Set(awards).size);
  assert.equal(ACHIEVEMENTS.length, new Set(ACHIEVEMENTS.map((a) => a.id)).size);
  const memory = new Map();
  globalThis.window = {
    ym() {
      assert.fail('External stats called');
    },
  };
  globalThis.sessionStorage = globalThis.localStorage = {
    getItem: (k) => memory.get(k),
    setItem: (k, v) => memory.set(k, v),
  };
  const platform = await load('core/Platform');
  assert.equal(platform.isVK, true);
  const guestModule = await vite.ssrLoadModule('/src/game/core/Telemetry.ts?guest');
  const guest = new guestModule.Telemetry(context);
  guest.setEnabled(true);
  guest.startJourney('new', true);
  assert.equal(guest.summary().new_games, 1);
  assert.equal(memory.size, 0);
  platform.bindAccount(new URLSearchParams(), { vk_app_id: 54990674, vk_user_id: 287 });
  assert.equal(platform.account, '287');
  const { Telemetry } = await load('core/Telemetry');
  const { trackingActive } = await load('core/Metrika');
  assert.equal(trackingActive(), false);
  const stats = new Telemetry(context);
  stats.startJourney('new', false);
  stats.record('legend_started', {});
  assert.equal(stats.count, 0);
  assert.equal(memory.size, 0);
  stats.setEnabled(true);
  stats.startJourney('new', true);
  stats.record('tutorial_finished', { skipped: true });
  stats.record('tutorial_finished', { skipped: false });
  const progress = journey.progress[0];
  Object.assign(progress, { spawned: true, cleared: false, elapsed: 109.5 });
  worldState.enemies.push({ kind: 'boss', region: 0, legend: {}, phase2: true });
  stats.record('phase_changed', { stage: 'boss_enraged' });
  stats.record('legend_started', {});
  stats.record('player_died', { cause: 'magic' });
  stats.record('legend_survived', { flawless: false });
  stats.record('biome_cleared', {});
  stats.setEnabled(false);
  stats.record('biome_cleared', {});
  const report = new Telemetry(context).summary();
  assert.ok([...memory.keys()].every((key) => key.startsWith('vk:287:')));
  assert.equal(report.tutorials, 1);
  assert.equal(report.new_games, 1);
  assert.deepEqual(report.regions[0], {
    region: 1,
    trials: 0,
    rages: 1,
    shields: 1,
    survived: 1,
    deaths: 1,
    deaths_under_shield: 1,
    clears: 1,
    fastest_sec: 109,
  });
  assert.doesNotMatch(
    JSON.stringify([...memory.values(), report]),
    /timestamp|player_id|session_id|run_id|vk_user_id|[0-9a-f]{32}/i,
  );
  stats.clear();
  assert.equal(new Telemetry(context).count, 0);
  console.log(
    'VK: achievement thresholds, queue, opt-in, local counters, export fields and clear OK',
  );
} finally {
  await vite.close();
}
