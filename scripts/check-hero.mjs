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
  const { ARM_GRID } = await load('rendering/textures/ArmFrames');
  const { projectedElbow, sleevePose } = await load('rendering/HeroArm');
  const { rollPose } = await load('rendering/HeroRoll');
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
  // All atlas cells, both bends and every octant must have exactly
  // the same wrist anchor, including non-integer projected reaches.
  const frames = new Set();
  const { rows, cols, minReach, density } = ARM_GRID;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      for (const sign of [-1, 1])
        for (let octant = 0; octant < 8; octant++) {
          const angle = (tau * octant) / 8;
          const d = minReach + i + 0.23;
          const bend = sign * (j * 0.5 + 0.11);
          const wrist = { x: d * Math.cos(angle), y: d * Math.sin(angle) };
          const elbow = {
            x: 0.455 * wrist.x + bend * Math.sin(angle),
            y: 0.455 * wrist.y - bend * Math.cos(angle),
          };
          const pose = sleevePose(shoulder, elbow, wrist);
          assert.equal(pose.frame, j * cols + i);
          frames.add(pose.frame);
          const axis = (minReach + i) * density * pose.scaleY;
          close(-axis * Math.sin(pose.angle), wrist.x);
          close(axis * Math.cos(pose.angle), wrist.y);
          assert.equal(Math.sign(pose.scaleX), sign);
        }
    }
  assert.equal(frames.size, 576);
  for (const fps of [30, 60, 120]) {
    const motion = new HeroMotion(),
      sprite = {};
    motion.sample(sprite, 0, 0, running, false, false);
    const sequence = [];
    let glance = false;
    for (let frame = 1; frame <= fps / 5; frame++) {
      const view = motion.sample(sprite, frame / fps, Math.PI, running, false, false);
      if (sequence.at(-1) !== view.direction) sequence.push(view.direction);
      if (view.look !== view.direction) glance = true;
      assert.ok(view.viewMix >= 0 && view.viewMix <= 1);
    }
    assert.ok(sequence.includes('front') && sequence.at(-1) === 'left');
    if (fps >= 60) assert.ok(glance);
    for (let frame = 1; frame <= fps / 10; frame++) {
      const aim = motion.sample(
        sprite,
        0.2 + frame / fps,
        0,
        running,
        false,
        true,
        false,
        0.1 - frame / fps,
      );
      if (frame === fps / 10) assert.equal(aim.direction, 'right');
    }
  }
  for (const sign of [-1, 1])
    for (let i = 0; i < 64; i++) {
      const a = (tau * i) / 64;
      const wrist = { x: 20 * Math.cos(a), y: 20 * Math.sin(a) };
      const elbow = armElbow(shoulder, wrist, sign);
      close(length(shoulder, elbow), UPPER_ARM_LENGTH);
      close(length(wrist, elbow), FOREARM_LENGTH);
    }
  // Mirror the entire rig, including the bent elbow, instead of flipping a
  // shoulder piece when the hand passes the body centreline.
  for (const profile of [true, false]) {
    for (let i = 0; i < 32; i++) {
      const a = (tau * i) / 32;
      let previous;
      for (let n = 0; n <= 260; n++) {
        const wrist = { x: n * 0.1 * Math.cos(a), y: n * 0.1 * Math.sin(a) };
        const elbow = projectedElbow(shoulder, wrist, 1, profile);
        const reflected = projectedElbow(shoulder, { x: -wrist.x, y: wrist.y }, -1, profile);
        close(elbow.x, -reflected.x);
        close(elbow.y, reflected.y);
        if (previous) assert.ok(length(previous, elbow) < 1.3);
        previous = elbow;
      }
    }
  }
  for (const view of ['front', 'side', 'back']) {
    for (const sign of [-1, 1]) {
      const { hip } = legPose(view, sign, 0.32, 1, 0.87, 1, 0, 0.12, 12);
      close(
        length({ x: 0, y: 12 }, hip),
        Math.hypot(view === 'side' ? 1.2 : 5.2, -7.6 - 0.87 - 12),
      );
    }
  }
  for (let n = 0; n <= 120; n++) {
    const phase = n / 120;
    const a = rollPose('right', phase),
      b = rollPose('left', phase);
    close(a.x, -b.x);
    close(a.y, b.y);
    close(a.angle, -b.angle);
    close(a.originX + b.originX, 1);
    for (const direction of ['front', 'back', 'right', 'left']) {
      const r = rollPose(direction, phase);
      assert.ok(r.visibility >= 0 && r.visibility <= 1 && Number.isFinite(r.angle));
      if (n === 0 || n === 120) close(r.visibility, 1);
      if (n === 60) close(r.visibility, 0);
      assert.ok(r.tuck >= 0 && r.tuck <= 1);
      const next = rollPose(direction, Math.min(1, phase + 1 / 120));
      assert.ok(length(r, next) < 4);
      for (const [i, leg] of r.legs.entries()) {
        assert.ok(length(leg.ankle, next.legs[i].ankle) < 5);
        assert.ok(length(leg.knee, next.legs[i].knee) < 4);
      }
    }
  }
  const guide = new HeroMotion();
  guide.easeWeapon(0, { x: 0, y: 0 }, 1 / 60, 0);
  const release = guide.easeWeapon(1.2, { x: 13, y: 6 }, 1 / 60, 1);
  close(release.angle, 1.2);
  close(release.x, 13);
  close(release.y, 6);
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
    `Hero: continuous gait, contacts, frame rates, turns, ${frames.size} whole-arm poses, mirrored rolls and ${attacks} attack directions OK`,
  );
} finally {
  await vite.close();
}
