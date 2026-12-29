import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
try {
  const load = (path) => vite.ssrLoadModule('/src/game/' + path + '.ts');
  const { stats } = await load('combat/CombatRules');
  const { newProfile, MASTERY_BRANCHES } = await load('progression/PlayerProgression');
  const { enemyStats } = await load('enemies/EnemyStats');
  const { parseSave } = await load('persistence/SaveSchema');
  const { newQuests, TRIAL_SPARKS, questEvent } = await load('quests/TrialRules');
  const { REGIONS } = await load('Constants');

  const profile = newProfile();
  const base = stats(profile).damage;
  const power = MASTERY_BRANCHES.find((b) => b.id === 'power');
  assert.equal(power.gain, 8);
  for (const rank of [1, 2, 3]) {
    profile.mastery.power = rank;
    assert.ok(Math.abs(stats(profile).damage - base * (1 + (rank * power.gain) / 100)) < 1e-8);
  }
  const hp = REGIONS.map((_, i) => enemyStats('boss', i).hp);
  assert.deepEqual(hp, [540, 780, 1040, 1300, 1640, 1950, 2260, 2940]);
  const { BOSS_CONFIG, ENEMY_PARAMETERS } = await load('Constants');
  assert.equal(BOSS_CONFIG.tempo, 1.12);
  for (const [i, region] of REGIONS.entries()) {
    const boss = enemyStats('boss', i);
    assert.ok(Math.abs(boss.speed / (region.speed * 0.95) - 1.12) < 1e-8);
    for (const kind of Object.keys(ENEMY_PARAMETERS)) {
      if (kind !== 'boss')
        assert.equal(enemyStats(kind, i).speed, region.speed * ENEMY_PARAMETERS[kind].speedScale);
    }
  }
  assert.equal(TRIAL_SPARKS, 2);
  const quests = REGIONS.map((_, i) => newQuests(i));
  for (const row of quests) {
    const q = row[0];
    const event = { sprint: 'pickup', triple: 'kill', focus: 'hit' }[q.id];
    q.progress = q.target - 1;
    assert.equal(questEvent(row, event).length, 1);
    assert.equal(questEvent(row, event).length, 0);
  }
  // Loading a save must not grant sparks again or change rewards recorded in earlier versions.
  const progress = REGIONS.map(() => ({ elapsed: 1, revivalUsed: true }));
  profile.skillPoints = 5;
  for (const count of [1, 2, 3]) {
    quests[0][0].sparksEarned = count;
    const save = parseSave(
      JSON.stringify({
        version: 7,
        manual: true,
        region: 0,
        area: 'biome',
        profile,
        quests,
        progress,
      }),
    );
    assert.equal(save.quests[0][0].sparksEarned, count);
    assert.equal(save.profile.skillPoints, 5);
    assert.equal(save.progress[0].revivalUsed, true);
  }
  const { grantBlessing, expireBlessing } = await load('player/Blessing');
  for (const kind of ['health', 'stamina']) {
    const profile = newProfile();
    const game = {
      hero: { hp: 73, stamina: 52 },
      journey: { profile, progress: REGIONS.map(() => ({ elapsed: 1 })), dirty: false },
      worldState: { regionIndex: 0 },
    };
    const base = stats(profile);
    const health = kind === 'health' ? 5 : 0;
    const energy = kind === 'stamina' ? 5 : 0;
    grantBlessing(game, kind);
    grantBlessing(game, kind);
    grantBlessing(game, kind === 'health' ? 'stamina' : 'health');
    assert.equal(game.journey.dirty, true);
    assert.deepEqual(game.hero, { hp: 73 + health, stamina: 52 + energy });
    const boosted = stats(profile);
    assert.equal(boosted.maxHP, base.maxHP + health);
    assert.equal(boosted.maxStamina, base.maxStamina + energy);
    assert.equal(boosted.damage, base.damage);
    const restore = (blessing) =>
      parseSave(
        JSON.stringify({
          version: 7,
          manual: true,
          area: 'biome',
          region: 0,
          progress: game.journey.progress,
          profile: { ...profile, blessing },
          hp: boosted.maxHP,
          stamina: boosted.maxStamina,
        }),
      );
    const saved = restore(profile.blessing);
    assert.deepEqual(saved.profile.blessing, { region: 0, kind });
    assert.equal(saved.hp, boosted.maxHP);
    assert.equal(saved.stamina, boosted.maxStamina);
    for (const value of [undefined, { region: 1, kind }, { region: 0, kind: 'damage' }]) {
      const invalid = restore(value);
      assert.equal(invalid.profile.blessing, undefined);
      assert.equal(invalid.hp, base.maxHP);
      assert.equal(invalid.stamina, base.maxStamina);
    }
    expireBlessing(game, 1);
    assert.equal(profile.blessing.kind, kind);
    game.hero.hp = boosted.maxHP;
    game.hero.stamina = boosted.maxStamina;
    game.journey.progress[0].cleared = true;
    expireBlessing(game, 0);
    grantBlessing(game, kind);
    assert.equal(profile.blessing, undefined);
    assert.deepEqual(game.hero, { hp: base.maxHP, stamina: base.maxStamina });
    game.worldState.regionIndex = 1;
    grantBlessing(game, kind);
    assert.deepEqual(profile.blessing, { region: 1, kind });
  }
  console.log('VK: both blessings, stacking limits, expiration and save compatibility OK');
  console.log('VK: 8 bosses, 8 trials, 3 power ranks and save compatibility OK');
} finally {
  await vite.close();
}
