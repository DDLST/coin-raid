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
  const { EnemySpawnSystem } = await load('enemies/EnemySpawnSystem');
  const { EnemySystem } = await load('enemies/EnemySystem');
  const { EnemyDefeatSystem } = await load('enemies/EnemyDefeatSystem');
  const { REGIONS, PLAYER_RADIUS, MAX_MINIONS } = await load('Constants');
  const { LEGENDS, legendaryPattern, castTime, legendDuration, lastImpact } = await load(
    'enemies/LegendaryPatterns',
  );
  const { bossStrikeHits } = await load('enemies/BossPatterns');
  const { HazardSystem } = await load('combat/HazardSystem');
  const { newProfile } = await load('progression/PlayerProgression');
  const { parseSave } = await load('persistence/SaveSchema');
  const { enemyStats } = await load('enemies/EnemyStats');
  assert.equal(LEGENDS.length, 8);
  assert.equal(new Set(LEGENDS.map((l) => l.name)).size, 8);
  assert.equal(new Set(LEGENDS.flatMap((l) => [l.openingName, l.name])).size, 16);
  assert.deepEqual(legendDuration, { opening: 30, final: 40 });
  const image = (x, y) => ({
    x,
    y,
    setDisplaySize() {
      return this;
    },
    setDepth() {
      return this;
    },
  });
  const empty = () => {};
  let salvos = 0;
  for (const [region, rule] of LEGENDS.entries()) {
    const target = { x: 1555, y: 440 };
    const stages = Object.keys(legendDuration);
    const counts = {};
    for (const stage of stages) {
      counts[stage] = 0;
      // A player reacting after 250 ms must have at least one safe step in open ground,
      // even at reduced speed. Check the full footprint against all marks in a salvo.
      for (let wave = 0; castTime(region, wave) + rule.warning <= lastImpact(stage); wave++) {
        salvos++;
        counts[stage]++;
        const pattern = legendaryPattern(region, { ...target, wave }, stage);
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
    }
    const reference = {};
    for (const fps of [25, 60, 120]) {
      const dt = 1 / fps;
      let starts = 0,
        rages = 0,
        completions = 0,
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
        journey: { nextId: 13, progress: REGIONS.map(() => ({ spawned: true, bossDead: false })) },
        world: { freePosition: () => ({ x: 1980, y: 200 }) },
        add: { image, ellipse: image },
        hero: { hp: 5000 },
        audio: { play: empty },
        ui: {},
        visuals: { player: target },
        telemetry: {
          record(event) {
            if (event === 'legend_started') starts++;
            if (event === 'phase_changed') rages++;
          },
        },
        achievements: { survived: () => completions++ },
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
      game.enemies = new EnemySystem(game);
      const defeats = new EnemyDefeatSystem(game);
      const escort = game.enemies.spawnEnemy('skeleton', region, 0, { x: 1980, y: 200 });
      assert.equal(escort.enraged, false);
      for (const stage of stages) {
        const first = stage === 'opening';
        const duration = legendDuration[stage];
        const floor = hp * (first ? 0.8 : 0.1);
        if (fps === 25) hazards.damageEnemiesInArea(boss.sprite, 100, 1e6);
        else if (fps === 60) {
          if (!first) {
            system.damage(boss, boss.hp - hp / 2);
            assert.ok(boss.enraged && boss.phase2 && !boss.legend && escort.enraged);
          }
          system.damage(boss, boss.hp - floor - 1);
          assert.ok(!boss.legend && !boss.legendUsed);
          system.damage(boss, 1);
        } else system.damage(boss, 1e6);
        assert.equal(rages, first ? 0 : 1);
        assert.ok(boss.openingUsed && boss.enraged && escort.enraged);
        assert.equal(boss.legendUsed, !first);
        assert.equal(boss.legend.stage, stage);
        assert.equal(boss.phase2, !first);
        defeats.killEnemy(boss);
        assert.ok(!boss.dead);
        assert.equal(boss.hp, floor);
        assert.equal(boss.markLeft, 0);
        if (first) assert.equal(w.hazards[0].left, 0);
        let loaded = false;
        const initialHits = hits;
        let event = boss.legend;
        // Check real spawnEnemy() flags, cap, and replenishment under both wards.
        const spawner = new EnemySpawnSystem(game);
        spawner.reset(region);
        for (let n = 1; n <= duration * fps; n++) {
          if (n === (duration - 3) * fps) {
            assert.equal(w.enemies.length - 1, MAX_MINIONS + region);
            assert.ok(w.enemies.every((e) => e.enraged));
            w.enemies.splice(
              w.enemies.findLastIndex((e) => e.kind !== 'boss'),
              1,
            );
          }
          spawner.updateWaves(dt);
          system.update(boss, dt);
          hazards.update(dt);
          if (!boss.legend) {
            assert.equal(n, duration * fps);
            assert.equal(w.enemies.length - 1, MAX_MINIONS + region);
            assert.ok(w.enemies.every((e) => e.enraged === !first));
            break;
          }
          assert.equal(system.damage(boss, 10000), 0);
          hazards.damageEnemiesInArea(boss.sprite, 100, 1e6);
          assert.equal(boss.hp, floor);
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
            assert.equal(snapshot.enemies[0].legendUsed, !first);
            assert.equal(snapshot.enemies[0].openingUsed, true);
            const state = snapshot.enemies[0].legend;
            assert.equal(state.tookDamage, false);
            assert.equal(state.stage, stage);
            const pending = w.hazards.filter((h) => h.bossStrike && !h.fired);
            w.hazards = [];
            boss = { ...boss, legend: undefined };
            w.enemies = [...w.enemies.filter((e) => e.kind !== 'boss'), boss];
            system.restore(boss, state);
            event = boss.legend;
            system.resume(boss);
            assert.equal(boss.hp, floor);
            assert.equal(boss.phase2, !first);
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
        assert.equal(starts, first ? 1 : 2);
        assert.equal(summons, first ? 0 : 1);
        assert.equal(completions, starts);
        assert.equal(escort.enraged, !first);
        assert.equal(event.wave, counts[stage]);
        assert.ok(hits - initialHits >= 5);
        reference[stage] ??= hits - initialHits;
        assert.equal(hits - initialHits, reference[stage]);
        // Defeat the escort between phases so both wave schedules start empty.
        w.enemies = [boss, escort];
        system.resume(boss);
        // Regaining HP (e.g. the vampire boss) must not rearm a spent ward.
        boss.hp += 10;
        system.damage(boss, 11);
        assert.equal(boss.hp, floor - 1);
        system.update(boss, dt);
        assert.equal(starts, first ? 1 : 2);
      }
      system.damage(boss, hp);
      assert.equal(boss.hp, 0);

      // A 10.11 save could already have phase2 without having fired the new shield.
      const other = { region, kind: 'skeleton' };
      const legacy = { ...boss, hp: hp * 0.08, phase2: true, legendUsed: undefined };
      w.enemies = [other, legacy];
      system.resume(legacy);
      assert.ok(legacy.legend && other.enraged && legacy.hp === hp * 0.08);
      const completed = { ...legacy, legend: undefined, legendUsed: true };
      system.resume(completed);
      assert.ok(!completed.legend);
      // Old v7 snapshots have no opening marker; do not replay it below 80% HP.
      function migrate(saved) {
        const result = parseSave(
          JSON.stringify({
            version: 7,
            manual: true,
            profile: newProfile(),
            area: 'biome',
            region,
            progress: REGIONS.map((r, i) => ({
              coins: r.coins,
              spawned: true,
              bossDead: i < region,
              cleared: i < region,
            })),
            enemies: [{ kind: 'boss', region, ...saved }],
          }),
        );
        return result.enemies[0];
      }
      assert.equal(migrate({ hp: hp * 0.9 }).openingUsed, false);
      assert.equal(migrate({ hp: hp * 0.7 }).openingUsed, true);
      assert.equal(migrate({ hp: hp * 0.7, openingUsed: true }).legendUsed, false);
      const old = migrate({
        hp: hp / 10,
        phase2: true,
        legendUsed: true,
        legend: { elapsed: 6.25 },
      });
      assert.equal(old.legend.stage, 'final');
      assert.equal(old.legend.elapsed, 6.25);
      assert.ok(old.openingUsed && old.legendUsed);
    }
  }
  console.log(
    'VK: 16 legendary attacks, ' +
      salvos +
      ' salvos, 25/60/120 Hz, 80%/30s, 50% rage, 10%/40s, waves under shield, safe steps, restore and recovery OK',
  );
} finally {
  await vite.close();
}
