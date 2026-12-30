import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
try {
  const load = (path) => vite.ssrLoadModule('/src/game/' + path + '.ts');
  const {
    REGIONS,
    REGION_INCOME,
    FIELD_INCOME,
    BOSS_SPARKS,
    BOSS_CONFIG,
    WAVE_SIZE,
    ARMORS,
    SKINS,
    WEAPONS,
    UPGRADES,
    SKILL_TREE,
    SUPPLY_BUDGET,
  } = await load('Constants');
  const { credit, remainingField, permanentValue, supplyRemaining } = await load('economy/Budget');
  const { EconomySystem } = await load('economy/EconomySystem');
  const { newProfile, itemUnlock, MASTERY_BRANCHES } = await load('progression/PlayerProgression');
  const { learnSkill, learnMastery, refundBranch } = await load('progression/Skills');
  const { villageStock } = await load('village/Residents');
  const { enemyStats } = await load('enemies/EnemyStats');
  const { rollLoot } = await load('quests/LootRollRules');
  const { parseSave } = await load('persistence/SaveSchema');
  const { newQuests, TRIAL_SPARKS } = await load('quests/TrialRules');

  const total = REGION_INCOME.reduce((sum, n) => sum + n, 0);
  assert.equal(total, 6500);
  assert.equal(total - SUPPLY_BUDGET * REGIONS.length, permanentValue());
  const paidGear = WEAPONS.filter((w) => !w.quest);
  const catalog = [...paidGear, ...ARMORS, ...SKINS, ...UPGRADES];
  function shop(p, seals) {
    return new EconomySystem({
      journey: { profile: p },
      hero: { hp: 1, flasks: 0 },
      seals: () => seals,
      worldState: { villageIndex: Math.min(seals - 1, 6) },
      telemetry: { record() {} },
      audio: { play() {} },
    });
  }
  function buyEverything(p, seals) {
    const store = shop(p, seals);
    for (const item of catalog) for (let rank = 0; rank < 4; rank++) store.buyItem(item.id);
  }
  const collector = newProfile();
  const showcase = newProfile();
  showcase.coins = total;
  showcase.skillPoints = 40;
  const rows = [];
  let gross = 0;
  const freshLand = () => ({ income: 0, bossDead: false, rewarded: false });
  const run = { score: 0, profile: newProfile(), progress: [{ ...freshLand(), coins: 0 }] };
  const hero = { armed: true, ultimate: 0 };
  const economy = new EconomySystem({
    journey: run,
    hero,
    worldState: { area: 'biome', regionIndex: 0 },
    hud: { updateHUD() {} },
  });
  assert.equal(economy.grantCoins(3, 0, 'chest'), 3);
  assert.equal(run.profile.coins, 3);
  assert.equal(run.score, 0);
  assert.equal(run.progress[0].coins, 0);
  assert.ok(hero.ultimate > 0);
  economy.grantCoins(1, 0, 'pickup');
  assert.ok(run.score > 0);
  assert.equal(run.progress[0].coins, 1);
  for (const [i, land] of REGIONS.entries()) {
    const seals = i + 1;
    const roster = land.roster.flatMap((g) => Array(g.count).fill(g.kind));
    const reward = (kind) => enemyStats(kind, i).reward;
    const fullWave = Array.from(
      { length: WAVE_SIZE },
      (_, k) => roster[(WAVE_SIZE + k) % roster.length],
    );
    const sums = (kinds) => kinds.reduce((sum, kind) => sum + reward(kind), 0);
    const summons = land.roster.map((_, start) =>
      sums(
        Array.from(
          { length: BOSS_CONFIG.rageMinions },
          (_, n) => land.roster[(start + n) % land.roster.length].kind,
        ),
      ),
    );
    const chest = rollLoot(newProfile(), i, () => 0.4);
    assert.equal(chest.kind, 'souls');
    // Награды за стартовую группу, сундук, волны и повторные заходы делят один лимит.
    const state = freshLand();
    assert.equal(credit(state, i, 'boss', reward('boss')), 0);
    let payout = credit(state, i, 'pickup', land.coins);
    for (const kind of roster) payout += credit(state, i, 'enemy', reward(kind));
    payout += credit(state, i, 'chest', chest.value);
    for (let n = 0; n < 100; n++) {
      for (const kind of fullWave) payout += credit(state, i, 'enemy', reward(kind));
      payout += credit(state, i, 'enemy', summons[n % summons.length]);
    }
    assert.equal(payout, FIELD_INCOME[i]);
    assert.equal(remainingField(state, i), 0);
    for (const source of ['pickup', 'enemy', 'chest'])
      assert.equal(credit(state, i, source, 1e5), 0);
    state.bossDead = true;
    const boss = credit(state, i, 'boss', reward('boss'));
    assert.equal(payout + boss, REGION_INCOME[i]);
    assert.equal(credit(state, i, 'boss', reward('boss')), 0);
    assert.equal(credit(state, i, 'chest', 40), 0);
    const early = freshLand();
    credit(early, i, 'pickup', land.coins);
    early.bossDead = true;
    assert.equal(credit(early, i, 'boss', reward('boss')), REGION_INCOME[i] - land.coins);
    const partial = freshLand();
    credit(partial, i, 'enemy', FIELD_INCOME[i] - 1);
    assert.equal(credit(partial, i, 'chest', chest.value), 1);

    for (const w of paidGear)
      if (seals >= itemUnlock(w.id)) assert.ok(villageStock(Math.min(i, 6)).includes(w.id), w.id);
    for (const chance of [0.85, 0.99])
      for (let j = 0; j < 50; j++) {
        let first = true;
        const loot = rollLoot(newProfile(), i, () => {
          if (first) {
            first = false;
            return chance;
          }
          return j / 50;
        });
        if (loot.item) assert.ok(itemUnlock(loot.item) <= i);
      }
    buyEverything(showcase, seals);
    for (const skill of SKILL_TREE) learnSkill(showcase, skill.id, seals);
    for (const branch of MASTERY_BRANCHES) learnMastery(showcase, branch.id, seals);
    assert.deepEqual(
      showcase.skills.toSorted(),
      SKILL_TREE.filter((s) => s.seals <= seals)
        .map((s) => s.id)
        .toSorted(),
    );
    gross += state.income;
    collector.coins += state.income;
    // Выкупаем каждое открывшееся оружие, чтобы учить его приёмы.
    for (const w of paidGear) {
      if (seals < itemUnlock(w.id)) continue;
      shop(collector, seals).buyItem(w.id);
      assert.ok(collector.weapons.includes(w.id));
    }
    collector.skillPoints += BOSS_SPARKS + TRIAL_SPARKS;
    for (const skill of SKILL_TREE) learnSkill(collector, skill.id, seals);
    for (const branch of MASTERY_BRANCHES)
      for (let j = 0; j < 3; j++) learnMastery(collector, branch.id, seals);
    rows.push({
      land: land.name,
      goal: land.coins,
      roster: sums(roster),
      wave: sums(fullWave),
      summons: [Math.min(...summons), Math.max(...summons)].join('–'),
      chest: chest.value,
      field: payout,
      boss,
      total: state.income,
      earned: gross,
      unlocked: permanentValue(showcase),
      skills: showcase.skills.length,
      points: 40 - showcase.skillPoints,
    });
  }
  console.table(rows);
  assert.deepEqual(
    rows.map((r) => r.unlocked),
    [990, 1215, 2635, 3590, 4680, 5090, 5860, 5860],
  );
  assert.deepEqual(
    rows.map((r) => r.points),
    [6, 15, 18, 19, 34, 38, 40, 40],
  );
  assert.deepEqual(
    rows.map((r) => r.skills),
    [2, 3, 6, 7, 9, 11, 12, 12],
  );
  assert.deepEqual(
    rows.map((r) => r.total),
    [240, 460, 690, 830, 960, 1030, 1110, 1180],
  );
  assert.equal(showcase.coins, 640);
  assert.equal(collector.skillPoints, 0);
  assert.equal(collector.skills.length, 12);
  assert.ok(Object.values(collector.mastery).every((n) => n === 3));
  assert.equal(refundBranch(collector, 'sword'), 4);
  assert.equal(refundBranch(collector, 'sword'), 0);
  for (const skill of SKILL_TREE) learnSkill(collector, skill.id, 8);
  assert.equal(collector.skillPoints, 0);
  // Тратим весь резерв до покупки остальных постоянных вещей. Лечение сверх резерва запрещено.
  for (let i = 0; i < 8; i++) {
    const store = shop(collector, i);
    assert.equal(supplyRemaining(collector, i), SUPPLY_BUDGET);
    for (const id of [
      'rest-service',
      'rest-service',
      'heal-service',
      'heal-service',
      'heal-service',
      'refill',
      'refill',
    ]) {
      store.context.hero.hp = 1;
      store.context.hero.flasks = 0;
      store.buyItem(id);
    }
    assert.equal(supplyRemaining(collector, i), 0);
    const before = collector.coins;
    store.buyItem('field-potion');
    assert.equal(collector.coins, before);
  }
  assert.equal(supplyRemaining(collector, 8), 0);
  buyEverything(collector, 8);
  assert.equal(collector.coins, 0);
  assert.equal(permanentValue(collector), permanentValue());
  const gifted = newProfile();
  gifted.coins = permanentValue();
  gifted.owned.push(SKINS[1].id);
  assert.equal(supplyRemaining(gifted, 8), SKINS[1].price);

  // Сохранение из 10.11 восстанавливает доход и искры один раз, не отнимая старые вещи.
  const profile = newProfile();
  delete profile.supplySpent;
  profile.mastery.power = 1;
  const quests = REGIONS.map((_, i) => newQuests(i));
  Object.assign(quests[0][0], { complete: true, progress: quests[0][0].target, sparksEarned: 1 });
  const progress = REGIONS.map((r, i) =>
    i === 0
      ? { coins: r.coins, bossDead: true, cleared: true }
      : { coins: i === 1 ? 39 : 0, elapsed: 45.125 },
  );
  const save = { version: 7, manual: true, region: 1, area: 'biome', profile, progress, quests };
  const reload = (data) => parseSave(JSON.stringify(data));
  const migrated = reload(save);
  assert.equal(migrated.profile.coins, 279);
  assert.equal(migrated.profile.skillPoints, 4);
  assert.equal(migrated.quests[0][0].sparksEarned, 1);
  assert.equal(migrated.progress[1].elapsed, 45.125);
  migrated.progress[1].coins = 0;
  migrated.profile.coins -= 25;
  migrated.profile.supplySpent = 25;
  const restored = reload(migrated);
  assert.equal(restored.progress[1].income, 39);
  assert.equal(restored.profile.coins, 254);
  assert.equal(restored.profile.supplySpent, 25);
  assert.equal(restored.profile.skillPoints, 4);
  for (const version of [5, 6, 7]) {
    const old = reload({
      ...save,
      version,
      progress: progress.slice(0, version === 7 ? 8 : 5),
      profile: { ...profile, coins: 9333, healthLevel: 11 },
    });
    assert.equal(old.profile.coins, 9333);
    assert.equal(old.profile.healthLevel, 11);
    assert.equal(remainingField(old.progress[1], 1), 0);
  }
  console.log('Economy OK: 6500 = 5860 + 640, 40 sparks, old saves preserved.');
} finally {
  await vite.close();
}
