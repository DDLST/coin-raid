import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  mode: 'vk',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
  ssr: { noExternal: ['phaser', '@vkontakte/vk-bridge'] },
  plugins: [
    {
      name: 'headless-combat',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'phaser') return '\0angles';
        if (id === '@vkontakte/vk-bridge') return '\0offline';
      },
      load(id) {
        if (id === '\0angles')
          return 'export default { Math: { Angle: { Wrap: x => Math.atan2(Math.sin(x), Math.cos(x)) } } }';
        if (id === '\0offline') return 'export default {}';
      },
    },
  ],
});
try {
  const load = (path) => vite.ssrLoadModule('/src/game/' + path + '.ts');
  const { JourneyState } = await load('core/JourneyState');
  const { questEvent } = await load('quests/TrialRules');
  const { enemyStats } = await load('enemies/EnemyStats');
  const { EnemySystem } = await load('enemies/EnemySystem');
  const { LegendarySystem } = await load('enemies/LegendarySystem');
  const { EnemyDefeatSystem } = await load('enemies/EnemyDefeatSystem');
  const { CombatSystem } = await load('combat/CombatSystem');
  const { HazardSystem } = await load('combat/HazardSystem');
  const { ProjectileSystem } = await load('combat/ProjectileSystem');
  const { EconomySystem } = await load('economy/EconomySystem');
  const { WeatherSystem } = await load('world/WeatherSystem');
  const { SaveSystem } = await load('persistence/SaveSystem');
  const { parseSave } = await load('persistence/SaveSchema');
  const { BOSS_SPARKS, REGION_INCOME, REGIONS } = await load('Constants');
  const region = 2;
  const dt = 1 / 60;
  const noop = () => {};
  const bounds = () => ({ width: 8000, height: 1000, margin: 20, top: 20 });
  const center = { x: 6100, y: 500 };
  function scene(count = 3) {
    const journey = new JourneyState();
    journey.reset();
    for (let i = 0; i < region; i++)
      Object.assign(journey.progress[i], {
        coins: REGIONS[i].coins,
        bossDead: true,
        cleared: true,
      });
    const enemies = Array.from({ length: count }, (_, id) => ({
      ...enemyStats('zombie', region),
      id,
      kind: 'zombie',
      region,
      hp: 10,
      stun: 0,
      dead: false,
      training: false,
      aim: { x: 1, y: 0 },
      sprite: {
        ...center,
        setPosition(x, y) {
          this.x = x;
          this.y = y;
        },
      },
    }));
    const worldState = {
      area: 'biome',
      regionIndex: region,
      enemies,
      projectiles: [],
      hazards: [],
      coins: [],
      chests: [],
      terrainByRegion: { [region]: [] },
      weatherLeft: 1,
      strikeNext: 1,
      windSoundLeft: 1,
    };
    const game = {
      journey,
      worldState,
      hero: { hp: 50, ultimate: 0, armed: true, dodgeLeft: 0 },
      visuals: { player: { x: 6490, y: 540, setPosition: noop } },
      quests: { onQuestEvent: (event) => questEvent(journey.quests[region], event) },
      audio: { play: noop, weaponSound: noop },
      effects: { particles: noop, popup: noop, addEffect: noop },
      tweens: { add: noop },
      achievements: { syncAchievements: noop },
      tutorial: { lessonEvent: noop },
      hud: { updateHUD: noop },
      bosses: { resetBossCountdown: noop },
      saves: { checkpoint: noop },
      world: {
        regionBounds: bounds,
        playerBounds: bounds,
        activeTerrain: () => [],
        checkProgress: noop,
      },
      enemies: { enemyBounds: bounds },
    };
    game.economy = new EconomySystem(game);
    game.legends = new LegendarySystem(game);
    game.defeats = new EnemyDefeatSystem(game);
    game.hazards = new HazardSystem(game);
    game.combat = new CombatSystem(game);
    return game;
  }
  function area(game, kind = 'meteor') {
    game.worldState.hazards.push({
      ...center,
      kind,
      environment: kind === 'meteor',
      radius: 120,
      damage: 20,
      warning: 0.01,
      left: 0.5,
      region,
      fired: false,
    });
    game.hazards.update(dt);
  }
  const result = ({ journey: j }) => [
    j.kills,
    j.score,
    j.quests[region][0].progress,
    j.quests[region][0].complete,
  ];
  for (const kind of ['meteor', 'storm', 'hurricane']) {
    const game = scene();
    const w = game.worldState;
    if (kind === 'meteor') area(game);
    else {
      w.weather = kind;
      if (kind === 'storm') w.strike = { ...center, left: 0.01, phase: 'warning' };
      else {
        w.hurricane = { ...center, phase: 0 };
        for (const e of w.enemies) e.hp = 0.1;
      }
      new WeatherSystem(game).updateWeather(dt);
    }
    assert.ok(
      w.enemies.every((e) => e.dead),
      kind,
    );
    assert.deepEqual(result(game), [0, 0, 0, false]);
    assert.equal(game.journey.profile.coins, 30);
    assert.equal(game.journey.progress[region].coins, 30);
    assert.equal(game.journey.progress[region].income, 30);
    assert.equal(game.hero.ultimate, 36);
  }

  // Only the wounded target counts, even when one meteor kills all three.
  const mixed = scene();
  mixed.combat.hitEnemy(mixed.worldState.enemies[0], 1, 0);
  const saved = new SaveSystem(mixed).snapshot();
  const read = (data) => parseSave(JSON.stringify(data)).enemies.map((e) => !!e.hitByPlayer);
  assert.deepEqual(read(saved), [true, false, false]);
  delete saved.enemies[0].hitByPlayer;
  saved.enemies[1].hitByPlayer = 'false';
  assert.deepEqual(read(saved), [false, false, false]);
  area(mixed);
  mixed.defeats.killEnemy(mixed.worldState.enemies[0]);
  assert.deepEqual(result(mixed), [1, 1400, 1, false]);
  assert.equal(mixed.journey.profile.coins, 30);

  const direct = scene();
  area(direct, 'sigil');
  assert.deepEqual(result(direct), [3, 4200, 3, true]);
  const shot = scene(1);
  const projectiles = new ProjectileSystem(shot);
  projectiles.shoot(center, 0, 1, 2, true, region, 0, 0);
  Object.assign(shot.worldState.projectiles[0], center);
  projectiles.update(dt);
  area(shot);
  assert.deepEqual(result(shot), [1, 1400, 1, false]);
  const mark = scene(1);
  Object.assign(mark.worldState.enemies[0], { hp: 1, markLeft: 1, markTick: 0 });
  new EnemySystem(mark).updateEnemies(dt);
  assert.deepEqual(result(mark), [1, 1400, 1, false]);

  // An environmental finishing blow must never block a seal, wallet or boss reward.
  const end = scene(1);
  const boss = end.worldState.enemies[0];
  Object.assign(boss, enemyStats('boss', region), { kind: 'boss', hp: 5, legend: {} });
  end.combat.hitEnemy(boss, 1);
  assert.ok(!boss.hitByPlayer);
  Object.assign(boss, { legend: undefined, phase2: true, legendUsed: true, openingUsed: true });
  area(end);
  assert.deepEqual(result(end), [0, 0, 0, false]);
  assert.ok(end.journey.progress[region].bossDead);
  assert.equal(end.journey.profile.coins, REGION_INCOME[region]);
  assert.equal(end.journey.profile.skillPoints, BOSS_SPARKS);
  console.log(
    'VK: environmental kills, assisted kills, trial credit, save history and unchanged payouts OK',
  );
} finally {
  await vite.close();
}
