// Проверка той же геометрии, которой пользуются перемещение, перекат и боевые приёмы.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
try {
  const { moveCircle, GATE_HALF_HEIGHT, freePoint } = await vite.ssrLoadModule(
    '/src/game/world/Navigation.ts',
  );
  const { WORLD_HEIGHT, PLAYER_RADIUS, REGIONS } =
    await vite.ssrLoadModule('/src/game/Constants.ts');
  const { regionStart, regionEnd } = await vite.ssrLoadModule('/src/game/world/WorldLayout.ts');
  const mid = WORLD_HEIGHT / 2;
  let checked = 0;
  for (let i = 0; i < REGIONS.length; i++) {
    const gates = [regionStart(i), regionEnd(i)];
    for (const gate of gates) {
      const world = {
        gates,
        top: 65,
        left: gates[0] - 500,
        width: gates[1] + 500,
        height: WORLD_HEIGHT,
        margin: 35,
      };
      for (const dir of [-1, 1]) {
        const move = (y, length, dy = 0, bounds = world) => {
          checked++;
          return moveCircle({ x: gate - dir * 60, y }, dir * length, dy, PLAYER_RADIUS, [], bounds);
        };
        for (const length of [100, 170, 500, 1200]) {
          for (const sign of [-1, 1]) {
            const y = mid + sign * (GATE_HALF_HEIGHT + 1);
            assert.ok((move(y, length).x - gate) * dir <= -35);
            assert.ok((move(y, length, sign * 300).x - gate) * dir <= -35);
            assert.equal(freePoint({ x: gate, y }, PLAYER_RADIUS, [], world), false);
            const corner = move(mid + sign * (GATE_HALF_HEIGHT - 1), length, sign * length);
            assert.ok((corner.x - gate) * dir <= -35);
          }
          assert.ok((move(mid, length).x - gate) * dir > 0);
          const sealed = dir > 0 ? { ...world, width: gate } : { ...world, left: gate + 35 };
          assert.ok((move(mid, length, 0, sealed).x - gate) * dir <= -35);
        }
      }
    }
  }
  console.log('Пройдено проверок перемещения через границы:', checked);
} finally {
  await vite.close();
}
