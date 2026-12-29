import assert from 'node:assert/strict';
import { createServer } from 'vite';
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
try {
  const load = (path) => vite.ssrLoadModule('/src/game/' + path + '.ts');
  const { LegendarySystem } = await load('enemies/LegendarySystem');
  const { REGIONS, PLAYER_RADIUS } = await load('Constants');
  const { LEGENDS, legendaryPattern, castTime } = await load('enemies/LegendaryPatterns');
  const { bossStrikeHits } = await load('enemies/BossPatterns');
  const { HazardSystem } = await load('combat/HazardSystem');
  const { newProfile } = await load('progression/PlayerProgression');
  const { parseSave } = await load('persistence/SaveSchema');
  const { enemyStats } = await load('enemies/EnemyStats');
  assert.equal(LEGENDS.length, 8);
  assert.equal(new Set(LEGENDS.map((l) => l.name)).size, 8);
  assert.equal(LEGENDS[7].duration, 20);
  const empty = () => {};
  let salvos = 0;
  for (const [region, rule] of LEGENDS.entries()) {
    const target = { x: 1555, y: 440 };
    assert.ok(rule.duration >= 10 && rule.duration <= 20);
    // A player reacting after 250 ms must have at least one safe step in open ground,
    // even at reduced speed. Check the full footprint against all marks in a salvo.
    for (let wave = 0; castTime(region, wave) + rule.warning <= rule.duration - 0.48; wave++) {
      salvos++;
      const pattern = legendaryPattern(region, { ...target, wave });
      assert.ok(pattern.some((a) => bossStrikeHits(a, target, PLAYER_RADIUS)));
      let exits = 0;
      for (let i = 0; i < 32; i++) {
        const angle = (i * Math.PI) / 16;
        for (let distance = 50; distance <= (rule.warning - 0.25) * 170; distance += 5) {
          const step = {
            x: target.x + distance * Math.cos(angle),
            y: target.y + distance * Math.sin(angle),
          };
          if (pattern.every((a) => !bossStrikeHits(a, step, PLAYER_RADIUS))) {
            exits++;
            break;
          }
        }
      }
      assert.ok(exits >= 2, rule.name + ' wave ' + wave + ' exits ' + exits);
    }
    let reference;
    for (const fps of [25, 60, 120]) {
      const dt = 1 / fps;
      let starts = 0,
        summons = 0,
        hits = 0;
      const { hp, damage } = enemyStats('boss', region);
      let boss = {
        id: 12,
        kind: 'boss',
        sprite: { x: 1650, y: 340 },
        region,
        hp,
        maxHP: hp,
        damage,
        phase2: false,
        stun: 1,
        markLeft: 3,
        radius: 34,
      };
      const w = {
        area: 'biome',
        regionIndex: region,
        hazards: [{ ownerId: 12, left: 3 }],
        enemies: [boss],
      };
      const game = {
        worldState: w,
        hero: { hp: 5000 },
        audio: { play: empty },
        ui: {},
        visuals: { player: target },
        telemetry: {
          record() {
            starts++;
          },
        },
        effects: { particles: empty, addEffect: empty },
        player: {
          damagePlayer(amount) {
            hits++;
            game.hero.hp -= amount;
          },
        },
        enemyAttacks: {
          summonMinions() {
            summons++;
          },
        },
      };
      const system = new LegendarySystem(game);
      game.legends = system;
      const hazards = new HazardSystem(game);
      if (fps === 25) hazards.damageEnemiesInArea(boss.sprite, 100, 1e6);
      else system.damage(boss, fps === 60 ? hp / 2 : 1e6);
      assert.equal(boss.hp, hp / 2);
      assert.equal(boss.markLeft, 0);
      assert.ok(boss.phase2 && boss.legend);
      assert.equal(w.hazards[0].left, 0);
      let loaded = false;
      for (let n = 1; n <= rule.duration * fps + 2; n++) {
        system.update(boss, dt);
        hazards.update(dt);
        if (!boss.legend) {
          assert.ok(Math.abs(n / fps - rule.duration) <= dt + 1e-5);
          break;
        }
        assert.equal(system.damage(boss, 10000), 0);
        hazards.damageEnemiesInArea(boss.sprite, 100, 1e6);
        assert.equal(boss.hp, hp / 2);
        if (!loaded && boss.legend.wave >= 3 && fps === 60) {
          const snapshot = parseSave(
            JSON.stringify({
              version: 7,
              manual: true,
              profile: newProfile(),
              area: 'biome',
              region,
              progress: REGIONS.map((r, i) => ({
                coins: r.coins,
                elapsed: 1,
                spawned: true,
                bossDead: i < region,
                cleared: i < region,
              })),
              enemies: [{ ...boss, ...boss.sprite }],
            }),
          );
          const state = snapshot.enemies[0].legend;
          const pending = w.hazards.filter((h) => !h.fired);
          w.hazards = [];
          boss = { ...boss, legend: undefined };
          w.enemies = [boss];
          system.restore(boss, state);
          assert.deepEqual(
            w.hazards.map((h) => h.bossStrike),
            pending.map((h) => h.bossStrike),
          );
          w.hazards.forEach((h, i) => assert.ok(Math.abs(h.warning - pending[i].warning) < 1e-6));
          loaded = true;
        }
      }
      assert.ok(fps !== 60 || loaded);
      assert.equal(boss.legend, undefined);
      assert.equal(w.hazards.length, 0);
      assert.equal(starts, 1);
      assert.equal(summons, 1);
      assert.ok(hits >= 5);
      reference ??= hits;
      assert.equal(hits, reference);
      system.damage(boss, 1);
      assert.equal(boss.hp, hp / 2 - 1);
      system.update(boss, dt);
      assert.equal(starts, 1);
      system.damage(boss, hp);
      assert.equal(boss.hp, 0);
    }
  }
  console.log(
    'VK: 8 legendary attacks, ' +
      salvos +
      ' salvos, 25/60/120 Hz, damage gate, safe steps, restore and recovery OK',
  );
} finally {
  await vite.close();
}
