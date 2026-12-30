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
  console.log('VK: achievement thresholds, awards and queue OK');
} finally {
  await vite.close();
}
