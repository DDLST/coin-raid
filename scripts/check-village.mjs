// Последний шаг практики должен продолжить движение к воротам и записать позицию у маяка.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  ssr: { noExternal: ['phaser'] },
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  plugins: [
    {
      name: 'headless-village',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'phaser') return '\0headless-phaser';
      },
      load(id) {
        if (id === '\0headless-phaser') return 'export default {}';
      },
    },
  ],
});
try {
  const load = (id) => vite.ssrLoadModule('/src/game/' + id + '.ts');
  const { TutorialSystem } = await load('story/TutorialSystem');
  const { WorldSystem } = await load('world/WorldSystem');
  const { JourneyState } = await load('core/JourneyState');
  const { stats } = await load('combat/CombatRules');
  const { regionStart, villagePosition } = await load('world/WorldLayout');
  const { LESSONS, TUTORIAL_CONFIG, RESIDENT_NAMES, RESIDENT_ROLES } = await load('Constants');
  const { residentDialogue, residentTexture, VILLAGE_ROLES } = await load('village/Residents');
  const journey = new JourneyState();
  journey.reset();
  journey.campVisits.add(-1);
  journey.lessonIndex = LESSONS.length - 1;
  const goal = TUTORIAL_CONFIG.practiceGoal;
  const player = { x: goal.x - 50, y: goal.y + 6 };
  const hero = { hp: 20, stamina: 10, flasks: 0, velocity: { x: 250, y: 0 } };
  const worldState = {
    area: 'tutorial',
    interiorReturn: 'tutorial',
    enemies: [],
    chests: [],
    coins: [],
  };
  const saves = [];
  const noop = () => {};
  const context = {
    journey,
    worldState,
    hero,
    visuals: { player, sword: { setVisible: noop } },
    element: () => ({}),
    ui: {},
    flow: { playing: true, transitionTo: noop },
    telemetry: { record: noop },
    achievements: { syncAchievements: noop },
    village: { clearInterior: noop },
    scenery: { ensureVillageArt: noop, ensureRegionArt: noop },
    bosses: { resetBossCountdown: noop },
    projectiles: { reset: noop },
    hazards: { reset: noop },
    weather: { resetWeather: noop },
    audio: { setRegion: noop },
    menu: { syncGuide: noop, toast: noop },
    actors: { drawGates: noop, drawActors: noop },
    hud: { updateHUD: noop },
    controls: { resetInput: () => assert.fail('Сброшено направление движения') },
    saves: {
      checkpoint: () =>
        saves.push({ ...player, area: worldState.area, back: worldState.interiorReturn }),
    },
  };
  const world = (context.world = new WorldSystem(context));
  const tutorial = new TutorialSystem(context);
  assert.equal(tutorial.updateProgress(), false);
  player.x += 5;
  const at = { ...player };
  tutorial.practiceElapsed = TUTORIAL_CONFIG.practiceTime;
  assert.equal(tutorial.updateProgress(), false);
  assert.equal(journey.tutorialCompleted, false);
  tutorial.practiceElapsed -= 1;
  assert.equal(tutorial.updateProgress(), true);
  assert.equal(tutorial.updateProgress(), false);
  assert.equal(journey.tutorialCompleted, true);
  assert.deepEqual(player, at);
  assert.deepEqual(hero.velocity, { x: 250, y: 0 });
  assert.deepEqual(saves, [{ ...at, area: 'village', back: 'village' }]);
  const camp = villagePosition(-1);
  assert.deepEqual(journey.checkpoint, { x: camp.x + 15, y: camp.y + 95 });
  const { maxHP, maxStamina, flasks } = stats(journey.profile);
  assert.deepEqual([hero.hp, hero.stamina, hero.flasks], [maxHP, maxStamina, flasks]);
  const entries = [];
  world.startRegion = (...args) => entries.push(args);
  while (player.x < regionStart(0) + 45) {
    world.checkProgress();
    player.x += 4;
  }
  assert.deepEqual(entries, []);
  world.checkProgress();
  assert.deepEqual(entries, [[0, false, false]]);

  assert.deepEqual(VILLAGE_ROLES, RESIDENT_ROLES);
  for (const [row, names] of RESIDENT_NAMES.entries()) {
    for (const [i, role] of VILLAGE_ROLES.entries()) {
      assert.equal(residentDialogue(row - 1, role).name, names[i]);
      assert.match(residentTexture(row - 1, role), new RegExp('^resident-[0-7]-' + role + '$'));
    }
  }
  console.log('Проверены маяк, сохранение у ворот, первый биом и диалоги всех деревень.');
} finally {
  await vite.close();
}
