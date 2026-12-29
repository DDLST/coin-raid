import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  mode: 'vk',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  plugins: [
    {
      name: 'offline-hero',
      enforce: 'pre',
      resolveId(id) {
        if (id === '@vkontakte/vk-bridge') return '\0offline-bridge';
      },
      load(id) {
        if (id === '\0offline-bridge') return 'export default {}';
      },
    },
  ],
});
try {
  const load = (key) => vite.ssrLoadModule('/src/game/' + key + '.ts');
  const { HeroMotion, directionFor, legPose } = await load('rendering/HeroMotion');
  const { footAt, rise, STRIDE } = await load('rendering/textures/RunCycle');
  const { weaponPose, armElbow } = await load('rendering/WeaponAnimation');
  const { WEAPONS, SKILL_ATTACKS, SKILL_TREE, FOREARM_LENGTH, UPPER_ARM_LENGTH } =
    await load('Constants');
  const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} ≠ ${b}`);
  const tau = 2 * Math.PI;
  for (const edge of [0, 0.38]) {
    const h = 0.000001;
    for (const dx of [-h, h]) {
      const before = footAt(edge);
      const after = footAt(edge + dx);
      close((after.x - before.x) / dx, -STRIDE, 0.01);
      close((after.lift - before.lift) / dx, 0, 0.001);
    }
  }
  for (const view of ['front', 'back', 'side']) {
    for (const side of [-1, 1]) {
      for (const stride of [0, 0.5, 1]) {
        for (const heading of [0, Math.PI / 2, Math.PI]) {
          let last;
          for (let i = 0; i <= 256; i++) {
            const phase = i / 256;
            const leg = legPose(
              view,
              side,
              phase,
              stride,
              rise(phase) * stride,
              Math.cos(heading),
              Math.sin(heading),
            );
            const { hip, knee, ankle } = leg;
            assert.ok(hip.y < -6 && Math.abs(hip.x) < 6);
            for (const l of [length(hip, knee), length(knee, ankle)]) assert.ok(l > 6 && l < 18);
            if (last) assert.ok(length(last.knee, knee) < 1 && length(last.ankle, ankle) < 1);
            last = leg;
          }
        }
      }
    }
  }
  assert.equal(directionFor(Math.PI / 4, 'right'), 'right');
  assert.equal(directionFor(Math.PI / 4, 'front'), 'front');
  const rest = { x: 0, y: 0 },
    running = { x: 230, y: 0 };
  function strideAt(fps) {
    const motion = new HeroMotion();
    const sprite = {};
    motion.sample(sprite, 0, 0, rest, false, false);
    let frame;
    for (let i = 1; i <= fps / 10; i++)
      frame = motion.sample(sprite, i / fps, Math.PI, running, false, false);
    assert.equal(frame.direction, 'left');
    assert.equal(motion.sample(sprite, 0.101, 0, rest, false, true).direction, 'right');
    assert.equal(motion.sample(sprite, 0.12, 0, running, true, false).stride, 0);
    return frame.stride;
  }
  close(strideAt(30), strideAt(120));
  const shoulder = { x: 0, y: 0 };
  for (const sign of [-1, 1])
    for (let i = 0; i < 64; i++) {
      const a = (tau * i) / 64;
      const wrist = { x: 20 * Math.cos(a), y: 20 * Math.sin(a) };
      const elbow = armElbow(shoulder, wrist, sign);
      close(length(shoulder, elbow), UPPER_ARM_LENGTH);
      close(length(wrist, elbow), FOREARM_LENGTH);
    }
  let attacks = 0;
  for (const weapon of WEAPONS) {
    const moves = [0, 1, 2].map((combo) => ({ spec: weapon, combo }));
    for (const skill of SKILL_TREE.filter((s) => s.style === weapon.style)) {
      moves.push({ spec: SKILL_ATTACKS[skill.id], skill: skill.id, combo: 0 });
    }
    for (const { spec, skill, combo } of moves)
      for (let i = 0; i < 8; i++) {
        const a = (tau * i) / 8;
        const side = Math.cos(a) < -0.01 || Math.sin(a) < -0.99 ? -1 : 1;
        const { windup, activeEnd, duration, arc, pulses = 1 } = spec;
        const at = (t) =>
          weaponPose(weapon.id, a, t, windup, activeEnd, duration, arc, false, {
            side,
            combo,
            skill,
            pulses,
          });
        for (const instant of [0, windup, activeEnd, duration]) {
          const before = at(instant - 1e-6);
          const after = at(instant + 1e-6);
          close(Math.cos(before.angle), Math.cos(after.angle), 0.001);
          close(Math.sin(before.angle), Math.sin(after.angle), 0.001);
          close(before.handX, after.handX, 0.001);
          close(before.handY, after.handY, 0.001);
        }
        // Each pulse reverses smoothly. Recovery must start at the final endpoint.
        if (pulses > 1)
          for (let n = 0; n <= pulses; n++) {
            const predicted = a + (n % 2 ? 1 : -1) * side * arc;
            const actual = at(windup + ((activeEnd - windup) * n) / pulses).angle;
            close(Math.sin(predicted), Math.sin(actual));
            close(Math.cos(predicted), Math.cos(actual));
          }
        attacks++;
      }
  }
  console.log(
    `Hero: continuous gait, contacts, frame rates, turns, elbows and ${attacks} attack directions OK`,
  );
} finally {
  await vite.close();
}
