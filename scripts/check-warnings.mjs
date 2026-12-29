import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
try {
  const load = (path) => vite.ssrLoadModule('/src/game/' + path + '.ts');
  const { AttackWarnings } = await load('rendering/AttackWarnings');
  const { bossPattern } = await load('enemies/BossPatterns');
  const {
    ENEMY_ATTACK_MOVES,
    COMBAT_TEXTURE_KEYS,
    ENEMY_TEXTURE_KEYS,
    EQUIPMENT_ATLAS_FRAMES,
    REGIONS,
    BOSS_CONFIG: b,
    ENEMY_ATTACK_CONFIG: a,
  } = await load('Constants');
  const { monsterCuts, combatCuts } = await load('rendering/textures/SpriteFrames');
  const checkCut = (key, box, width, height) => {
    assert.ok(box, 'Missing sprite ' + key);
    const [x, y, r, bottom] = box;
    assert.ok(
      x >= 0 && y >= 0 && x < r && y < bottom && r <= width && bottom <= height,
      'Invalid sprite ' + key,
    );
  };
  for (const key of new Set([
    ...Object.keys(ENEMY_ATTACK_MOVES),
    ...ENEMY_TEXTURE_KEYS,
    ...REGIONS.map((region) => region.bossTexture),
  ]))
    checkCut(key, monsterCuts[key], 576, 384);
  for (const key of COMBAT_TEXTURE_KEYS) checkCut(key, combatCuts[key], 832, 832);
  for (const [key, ...rect] of EQUIPMENT_ATLAS_FRAMES) checkCut(key, rect, 1160, 870);
  const { volleySize, shotAngle } = await load('enemies/EnemyAttackGeometry');
  const sprite = { x: 200, y: 175 },
    target = { x: 340, y: 175 };
  // Record the actual image layout, skipping only texture generation and GPU drawing.
  const drawn = [];
  const warnings = new AttackWarnings({
    weather: { groundSpeed: () => 1 },
    visuals: { warningInk: { lineStyle() {}, lineBetween() {} } },
  });
  warnings.place = (shape, motif, x, y, width, height, angle, amount, inner = 0) => {
    assert.ok(motif && [x, y, width, height, angle, amount, inner].every(Number.isFinite));
    assert.ok(
      width > 0 && height > 0 && amount >= 0 && amount <= 1 && inner >= 0 && inner < width / 2,
    );
    drawn.push({ shape, motif, x, y, width, height, angle, amount, inner });
    return false;
  };
  let mobMoves = 0,
    bossMoves = 0;
  for (const [kind, moves] of Object.entries(ENEMY_ATTACK_MOVES))
    for (const move of moves) {
      for (const phase2 of [false, true]) {
        drawn.length = 0;
        warnings.windup({
          kind,
          move,
          sprite,
          target,
          phase2,
          aim: { x: 1, y: 0 },
          clock: 0.23,
          warningSpan: 0.62,
          radius: 24,
        });
        assert.ok(drawn.length > 0, kind + ' ' + move);
        if (['fan', 'breath', 'nova', 'snipe'].includes(move)) {
          const n = volleySize(move, phase2);
          assert.equal(drawn.length, n);
          drawn.forEach((r, i) => assert.equal(r.angle, shotAngle(move, 0, i, n)));
        }
        if (move === 'slash' || move === 'combo')
          assert.equal(
            drawn[0].width,
            2 *
              (kind === 'knight'
                ? a.knightReach
                : kind === 'zombie'
                  ? a.zombieReach
                  : a.slashReach),
          );
      }
      mobMoves++;
    }
  for (const [region, area] of REGIONS.entries())
    for (const move of area.bossMoves) {
      for (const phase2 of [false, true]) {
        const plan = bossPattern(move, sprite, target, phase2);
        const wait = phase2 ? b.rageWarning : b.warning;
        drawn.length = 0;
        warnings.windup({ kind: 'boss', region, phase2, clock: 0, bossPlan: plan });
        assert.equal(drawn.length, plan.length, move);
        const initial = drawn.splice(0);
        for (const [i, s] of plan.entries()) {
          assert.ok(
            combatCuts[s.visual === 'shot-spirit' ? 'shot-violet' : s.visual],
            'Missing impact artwork for ' + move,
          );
          const r = initial[i];
          assert.deepEqual([r.shape, r.x, r.y, r.inner], [s.shape, s.x, s.y, s.inner]);
          assert.deepEqual(
            [r.width, r.height],
            s.shape === 'line' ? [s.length, s.width] : [s.radius * 2, s.radius * 2],
          );
          if (s.shape === 'line') assert.equal(r.angle, s.angle);
          warnings.hazard({
            kind: 'boss',
            region,
            bossStrike: s,
            warning: (wait + s.delay) / b.tempo,
          });
        }
        // Transition to the hazard must not move, resize or reset any part of a multi-hit warning.
        assert.deepEqual(drawn, initial);
      }
      bossMoves++;
    }
  console.log('Warnings verified for both phases, enemy moves', mobMoves, 'boss moves', bossMoves);
} finally {
  await vite.close();
}
