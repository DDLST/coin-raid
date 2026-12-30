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
  const { REGIONS, ARMORS, WEAPONS, SKINS, UPGRADES, FIELD_INCOME, ATTRIBUTE_SEALS, UI_CONFIG } =
    await load('Constants');
  const { newProfile } = await load('progression/PlayerProgression');
  const { lootOdds, rollLoot } = await load('quests/LootRollRules');
  const { LootSystem } = await load('quests/LootSystem');
  const all = (items) => items.map((i) => i.id);
  const gear = { weapons: all(WEAPONS), armors: all(ARMORS) };
  const upgrades = {
    owned: all(SKINS),
    healthLevel: ATTRIBUTE_SEALS.length,
    enduranceLevel: ATTRIBUTE_SEALS.length,
    upgrades: Object.fromEntries(UPGRADES.map((u) => [u.id, u.prices.length])),
  };
  const show = (s) => s.replaceAll('\u00a0', ' ');
  let rolls = 0;
  // One deterministic draw for each interval of 1%, including unavailable pools.
  for (const region of REGIONS.keys()) {
    for (const owned of [{}, gear, upgrades, { ...gear, ...upgrades }]) {
      const p = { ...newProfile(), ...owned };
      const before = structuredClone(p);
      const equipment = region > 0 && !owned.weapons;
      const coins = 35 + (equipment ? 0 : 8) + (owned.owned ? 12 : 0);
      const counts = { souls: 0, empty: 0, heal: 0, item: 0 };
      for (let i = 0; i < 100; i++) {
        let calls = 0;
        const drop = rollLoot(p, region, () => (calls++ === 0 ? (i + 0.5) / 100 : 0.5));
        assert.equal(calls, drop.kind === 'item' ? 2 : 1);
        counts[drop.kind]++;
        rolls++;
      }
      assert.deepEqual(counts, { souls: coins, empty: 25, heal: 20, item: 55 - coins });
      const expected = ['Пусто 25%', 'Осколки ' + coins + '%', 'Лечение 20%'];
      if (!owned.owned) expected.push(region ? 'Облик/Улучшение 12%' : 'Улучшение 12%');
      if (equipment) expected.push('Оружие/Броня 8%');
      for (const remaining of [0, 1, FIELD_INCOME[region]]) {
        const label = show(lootOdds(p, region, remaining));
        assert.equal(
          label,
          expected.join(' · ').replace('Осколки', remaining ? 'Осколки' : 'Заряд силы'),
        );
        assert.equal(
          [...label.matchAll(/(\d+)%/g)].reduce((sum, match) => sum + Number(match[1]), 0),
          100,
        );
      }
      assert.deepEqual(p, before);
    }
  }
  const partial = { ...newProfile(), weapons: gear.weapons, owned: upgrades.owned };
  assert.match(show(lootOdds(partial, 1, 1)), /Улучшение 12% · Броня 8%$/);

  // Open an actual chest. The test draw lands on the locked gear slot in the first biome.
  const elements = {};
  const element = (id) => (elements[id] ??= { style: {}, querySelector: element });
  const journey = { profile: newProfile(), progress: [{ income: 0 }] };
  const grants = [];
  const game = {
    journey,
    element,
    worldState: { regionIndex: 0, area: 'tutorial' },
    ui: {},
    visuals: { player: { x: 0, y: 0 } },
    controls: { resetInput() {} },
    flow: { transitionTo() {} },
    economy: {
      grantCoins(n, region, source) {
        grants.push([n, region, source]);
      },
      applyEquipment() {},
    },
    hud: { updateHUD() {} },
    audio: { play() {} },
  };
  const system = new LootSystem(game);
  function open(quest) {
    const sprite = { setTexture: () => sprite, setAlpha() {} };
    const random = Math.random;
    try {
      Math.random = () => 0.99;
      system.openChest({ quest, x: 0, y: 0, opened: false, region: 0, sprite });
    } finally {
      Math.random = random;
    }
    return show(element('loot-odds').textContent);
  }
  assert.match(open('training'), /Награды не выдаются/);
  system.applyLoot(true);
  system.updateLoot(UI_CONFIG.lootDuration);
  assert.deepEqual(journey.profile, newProfile());
  assert.equal(grants.length, 0);
  game.worldState.area = 'biome';
  for (const left of [FIELD_INCOME[0], 1, 0]) {
    journey.progress[0].income = FIELD_INCOME[0] - left;
    for (const skip of [false, true]) {
      grants.length = 0;
      assert.ok(open('focus').includes((left ? 'Осколки' : 'Заряд силы') + ' 43%'));
      const chosen = game.ui.loot;
      assert.equal(chosen.value, Math.min(left, 40));
      assert.equal(element('loot-skip').hidden, false);
      assert.equal(element('loot-close').hidden, true);
      system.updateLoot(0.1);
      assert.equal(grants.length, 0);
      if (skip) {
        system.applyLoot(true);
        system.applyLoot(true);
        assert.equal(element('roll-track').style.transition, 'none');
        assert.equal(element('loot-close').disabled, true);
        system.updateLoot(0.3);
      } else system.updateLoot(UI_CONFIG.lootDuration);
      assert.equal(game.ui.loot, null);
      assert.equal(element('loot-result').textContent, 'Получено: ' + chosen.name);
      assert.equal(element('loot-overlay').hidden, false);
      assert.equal(element('loot-close').disabled, false);
      assert.equal(element('loot-close').hidden, false);
      assert.equal(element('loot-skip').hidden, true);
      system.updateLoot(UI_CONFIG.lootDuration);
      system.applyLoot(true);
      assert.deepEqual(grants, [[chosen.value || 1, 0, 'chest']]);
    }
  }
  console.log(
    'VK chest odds: ' + rolls + ' draws, all biomes, caps, tutorial and single payout on skip OK',
  );
} finally {
  await vite.close();
}
