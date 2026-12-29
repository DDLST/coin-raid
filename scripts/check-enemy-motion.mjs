import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  mode: 'vk',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
try {
  const { actionFrame, rotate, bowPose, swordPose } = await vite.ssrLoadModule(
    '/src/game/rendering/EnemyAction.ts',
  );
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
  let tested = 0;
  for (const pitch of [-Math.PI / 2, -0.76, 0, 0.91, Math.PI / 2]) {
    for (const knight of [true, false]) {
      const read = (warning, recoil) =>
        swordPose(knight, actionFrame(warning, recoil), pitch, 0.027);
      // The attack dispatcher sets recoil and resets warning on the hit frame.
      // The same visible orientation must survive that state transition.
      const end = read(1, 0),
        start = read(0, 1);
      close(distance(end.hand, start.hand), 0);
      close(end.wrist - start.wrist, 2 * Math.PI);
      close(start.wrist + (knight ? 1.96 : 0.845), pitch);
      assert.ok(read(0.65, 0).hand.x < start.hand.x - 65);
      for (let i = 0; i <= 400; i++) {
        const value = i <= 200 ? read(i / 200, 0) : read(0, (400 - i) / 200);
        close(
          Math.hypot(value.elbow.x, value.elbow.y),
          knight ? Math.hypot(12, 17) : Math.hypot(15, 18),
        );
        close(distance(value.elbow, value.hand), Math.hypot(knight ? 13 : 14, 30));
        tested++;
      }
    }
    let previous = 0;
    for (let i = 0; i <= 200; i++) {
      const b = bowPose(actionFrame(i / 200, 0), pitch, 0);
      const length = distance(b.nock, b.grip);
      assert.ok(length >= previous - 1e-6);
      previous = length;
      // The pulling fingers stay on the nock for the whole windup.
      const hand = rotate(b.span * 34, 0, b.arm + 0.16);
      close(b.elbow.x + hand.x, b.nock.x);
      close(b.elbow.y + hand.y, b.nock.y);
      tested++;
    }
    close(previous, 62);
    const release = bowPose(actionFrame(0, 1), pitch, 0);
    close(release.angleOfArrow, pitch);
    close(distance(release.nock, release.grip), 62);
    const rest = bowPose(actionFrame(0, 0), pitch, 0);
    close(distance(rest.nock, rest.grip), 19);
    assert.ok(actionFrame(0, 0.72).vibration !== 0);
  }
  console.log(`Enemy motion: ${tested} poses, wrist contact, bowstring and release checked.`);
} finally {
  await vite.close();
}
