import type { GameScene } from '../GameScene';
import type { Enemy } from '../enemies/EnemyTypes';
import type { Hazard } from '../combat/HazardSystem';
import { LEGENDS } from '../enemies/LegendaryPatterns';
import { wardTexture } from './textures/WarningArtwork';
import { guardians } from './AttackWarnings';
import type { EnemyMotion } from './EnemyMotion';

const tau = Math.PI * 2;
export function drawWard(scene: GameScene, enemy: Enemy, pose: ReturnType<EnemyMotion['pose']>) {
  const { x, y, charge, pulse, w } = pose;
  const { color, sigil } = LEGENDS[enemy.region];
  const t = enemy.legend!.elapsed;
  const g = scene.visuals.combatInk;
  const r = w * (0.45 + 0.19 * charge + 0.027 * pulse);
  const volume = 0.93 * charge * enemy.sprite.alpha;
  scene.effects.drawCombatImage(
    wardTexture(scene, guardians[enemy.region]),
    x,
    y,
    r * 2.37,
    t * (enemy.region % 2 ? 0.28 : -0.28),
    volume,
  );
  for (let n = 0; n < 3; n++) {
    const a = (n * tau) / 3 + t * 0.92;
    g.lineStyle(1.6, color, volume * 0.78);
    g.beginPath();
    g.arc(x, y, r + 6, a - 0.99, a, false);
    g.strokePath();
    g.fillStyle(0xfff3cf, volume);
    g.fillCircle(x + Math.cos(a) * (r + 6), y + Math.sin(a) * (r + 6), 2.4);
  }
  // The spell is channelled from the lifted hand or the dragon's jaws.
  const side = enemy.sprite.flipX ? -1 : 1;
  const originX = x + side * w * (enemy.region === 7 ? 0.31 : 0.24);
  const originY = y - w * (enemy.region === 7 ? 0.2 : 0.24);
  scene.effects.drawCombatImage(
    sigil,
    originX,
    originY,
    32 + pulse * 45,
    t * 0.5,
    volume * (0.6 + 0.4 * pulse),
  );
  for (let i = 0; i < 13; i++) {
    const k = (i / 13 + t * 0.72) % 1,
      a = t * 0.6 + i * 2.4;
    const radius = r * (0.92 + 0.16 * Math.sin(i * 37));
    g.fillStyle(i % 3 ? color : 0xffffda, volume * Math.sin(k * Math.PI));
    g.fillCircle(x + Math.sin(a) * radius, y + radius * (1 - 2 * k), 1.4 + (i % 3) * 0.58);
  }
  if (enemy.region === 7 || enemy.region === 3 || enemy.region === 6) {
    const floor = scene.visuals.warningInk;
    for (let n = 0; n < 2; n++) {
      const phase = (t * 1.35 + n / 2) % 1;
      floor.lineStyle(2, color, charge * (1 - phase) * 0.68);
      floor.strokeEllipse(enemy.sprite.x, enemy.sprite.y + 42, 86 + phase * 152, 22 + phase * 38);
    }
  }
}

// Approach effects are keyed to the actual remaining warning. No extra hitboxes.
export function drawArrival(scene: GameScene, h: Hazard) {
  const a = h.bossStrike!;
  const { x, y, warning, region } = h;
  const k = Math.max(0, 1 - warning / Math.min(h.legendSpan!, 0.62));
  if (!k) return;
  const cam = scene.cameras.main.worldView;
  const g = scene.visuals.combatInk;
  const color = LEGENDS[region].color;
  if (a.shape === 'line') {
    const c = Math.cos(a.angle),
      s = Math.sin(a.angle);
    for (const side of [-1, 1]) {
      const length = side * (1 - k) * a.length * 0.5;
      const px = x + length * c,
        py = y + length * s;
      scene.effects.drawCombatImage(
        a.visual,
        px,
        py,
        a.width * 1.39,
        a.angle + (side === 1 ? Math.PI : 0),
        k * 0.86,
      );
    }
    return;
  }
  if (a.shape === 'ring') {
    for (let n = 0; n < 6; n++) {
      const angle = (n * tau) / 6 + k * 0.9,
        r = (a.radius + a.inner) * 0.5;
      scene.effects.drawCombatImage(
        a.visual,
        x + Math.cos(angle) * r,
        y + Math.sin(angle) * r,
        41,
        angle + Math.PI / 2,
        k * 0.82,
      );
    }
    return;
  }
  if (x < cam.left - 170 || x > cam.right + 170 || y < cam.top - 80 || y > cam.bottom + 260) return;
  if (region === 6) {
    const offset = Math.round(x * 17 + y);
    g.lineStyle(k * 2.3, 0xd0efff, k * 0.83);
    g.beginPath();
    g.moveTo(x - 18, y - 228);
    for (let n = 1; n <= 6; n++) {
      const f = (k * n) / 6;
      g.lineTo(x + (1 - f) * (Math.sin(offset + n * 5) * 37 - 18), y - 228 * (1 - f));
    }
    g.strokePath();
    scene.effects.drawCombatImage('shot-spirit', x, y - 228 * (1 - k), 55, Math.PI / 2, k * 0.87);
  } else if (region === 7) {
    const rem = 1 - k * k;
    const px = x - rem * 106,
      py = y - rem * 244;
    g.lineStyle(4, color, 0.45 * k);
    g.lineBetween(px, py, px - 32, py - 75);
    scene.effects.drawCombatImage('fx-meteor', px, py, 44 + k * 48, -0.09, k * 0.96);
  } else {
    const angle = region === 1 ? -Math.PI / 2 : Math.atan2(y, x) * 8 + k * 2.2;
    const u = region === 1 ? 0 : Math.cos(angle) * (1 - k) * 62;
    const v = region === 1 ? 32 * (1 - k) : Math.sin(angle) * (1 - k) * 62;
    scene.effects.drawCombatImage(
      a.visual,
      x + u,
      y + v,
      a.radius * (0.44 + k * 0.74),
      angle,
      k * 0.88,
    );
  }
}
