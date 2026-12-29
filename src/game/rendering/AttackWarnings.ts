import {
  BOSS_CONFIG,
  ENEMY_ATTACK_CONFIG as A,
  PROJECTILE_CONFIG,
  SPAWN_CONFIG,
} from '../Constants';
import type { Hazard } from '../combat/HazardSystem';
import type { BossStrike } from '../enemies/BossPatterns';
import {
  enemyAreaRadius,
  enemyChargeSpeed,
  enemyMeleeReach,
  shotAngle,
  volleySize,
} from '../enemies/EnemyAttackGeometry';
import type { Enemy } from '../enemies/EnemyTypes';
import type { GameScene } from '../GameScene';
import type { EnemyKind } from '../world/WorldLayout';
import {
  artworkWidth,
  FRAME_PAD,
  type Motif,
  type WarningShape,
  warningTexture,
} from './textures/WarningArtwork';

const emblems: Record<Exclude<EnemyKind, 'boss'>, Motif> = {
  skeleton: 'steel',
  zombie: 'thorn',
  necromancer: 'fire',
  vampire: 'moon',
  dragon: 'dragon',
  wraith: 'eye',
  knight: 'frost',
  archer: 'arrow',
  alchemist: 'venom',
  shade: 'shade',
  gargoyle: 'stone',
};
export const guardians: Motif[] = [
  'steel',
  'thorn',
  'moon',
  'fire',
  'frost',
  'eye',
  'storm',
  'dragon',
];
const tau = 2 * Math.PI;
const progress = (left: number, span: number) => Math.max(0, Math.min(1, 1 - left / span));

// Under the actors, above the terrain. The same image pool serves the whole scene.
export class AttackWarnings {
  private used = 0;
  constructor(private readonly scene: GameScene) {}
  begin() {
    this.used = 0;
    this.scene.visuals.warningInk.clear();
  }
  end() {
    const pool = this.scene.visuals.warningImages;
    for (let i = this.used; i < pool.length; i++) pool[i].setVisible(false);
  }
  private place(
    shape: WarningShape,
    motif: Motif,
    x: number,
    y: number,
    width: number,
    height: number,
    angle: number,
    amount: number,
    inner = 0,
  ) {
    const camera = this.scene.cameras.main.worldView;
    const half = Math.hypot(width, height) / 2 + FRAME_PAD;
    if (
      width <= 0 ||
      height <= 0 ||
      x + half < camera.left ||
      x - half > camera.right ||
      y + half < camera.top ||
      y - half > camera.bottom
    )
      return false;
    const key = warningTexture(this.scene, shape, motif, width, height, inner);
    const pool = this.scene.visuals.warningImages;
    const image =
      pool[this.used] ?? (pool[this.used] = this.scene.add.image(x, y, key).setDepth(18));
    this.used++;
    if (image.texture.key !== key) image.setTexture(key);
    const alpha =
      shape === 'portal' ? 0.6 : shape === 'ray' ? 0.58 + 0.38 * amount : 0.57 + 0.43 * amount;
    const margin = FRAME_PAD * 2;
    image
      .setPosition(x, y)
      .setDisplaySize(width + (margin * width) / artworkWidth(shape, width), height + margin)
      .setRotation(angle)
      .setVisible(true)
      .setAlpha(alpha);
    return true;
  }
  // Keep the damage boundary fixed. A fine highlight travels along it, never across the safe area.
  private disk(
    motif: Motif,
    x: number,
    y: number,
    r: number,
    amount: number,
    inner = 0,
    portal = false,
  ) {
    if (
      !this.place(
        portal ? 'portal' : inner ? 'ring' : 'mark',
        motif,
        x,
        y,
        2 * r,
        2 * r,
        0,
        amount,
        inner,
      ) ||
      portal
    )
      return;
    this.edge(x, y, r, -Math.PI / 2, tau, amount);
  }
  private edge(x: number, y: number, r: number, start: number, span: number, amount: number) {
    if (amount < 0.015) return;
    const g = this.scene.visuals.warningInk;
    const end = start + span * amount;
    g.lineStyle(1.9, 0xfff3d1, 0.48 + 0.48 * amount);
    g.beginPath();
    g.arc(x, y, r, start, end, false);
    g.strokePath();
    g.fillStyle(0xfff5da, 0.91);
    g.fillCircle(x + r * Math.cos(end), y + r * Math.sin(end), 2.35);
  }
  private strike(s: BossStrike, region: number, seconds: number, span?: number) {
    // A shared clock makes staggered hits brighten in their actual order.
    const amount = progress(
      seconds,
      span ?? (BOSS_CONFIG.windup + BOSS_CONFIG.warning) / BOSS_CONFIG.tempo,
    );
    const motif = guardians[region];
    if (s.shape !== 'line') {
      this.disk(motif, s.x, s.y, s.radius, amount, s.inner);
      return;
    }
    if (!this.place('line', motif, s.x, s.y, s.length, s.width, s.angle, amount) || amount <= 0)
      return;
    const c = Math.cos(s.angle),
      n = Math.sin(s.angle);
    const dx = c * s.length * 0.5 * amount,
      dy = n * s.length * 0.5 * amount;
    const g = this.scene.visuals.warningInk;
    g.lineStyle(1.7, 0xfff1ce, 0.35 + 0.6 * amount);
    for (let sign = -1; sign <= 1; sign += 2) {
      const x = s.x - (sign * n * s.width) / 2,
        y = s.y + (sign * c * s.width) / 2;
      g.lineBetween(x - dx, y - dy, x + dx, y + dy);
    }
  }
  hazard(h: Hazard) {
    const { x, y, radius: r, warning } = h;
    switch (h.kind) {
      case 'boss':
        if (h.bossStrike) this.strike(h.bossStrike, h.region, warning, h.legendSpan);
        break;
      case 'poison':
        this.disk('venom', x, y, r, progress(warning, A.complexWindup + A.poisonWarning));
        break;
      case 'curse':
        this.disk('eye', x, y, r, progress(warning, A.complexWindup + A.curseWarning));
        break;
      case 'meteor':
        this.disk('dragon', x, y, r, progress(warning, A.complexWindup + A.meteorWarning));
        break;
      case 'wave':
        this.disk('stone', x, y, r, progress(warning, A.quakeWarning));
        break;
      case 'ring':
        this.disk('eye', x, y, r, progress(warning, SPAWN_CONFIG.warningDuration), 0, true);
        break;
    }
  }
  windup(enemy: Enemy) {
    const { kind, sprite, aim, move, target, clock } = enemy;
    if (kind === 'boss') {
      const warning = enemy.phase2 ? BOSS_CONFIG.rageWarning : BOSS_CONFIG.warning;
      for (const s of enemy.bossPlan ?? [])
        this.strike(s, enemy.region, (clock + warning + s.delay) / BOSS_CONFIG.tempo);
      return;
    }
    const { x, y } = sprite;
    const motif = emblems[kind];
    const angle = Math.atan2(aim.y, aim.x);
    const amount = progress(clock, enemy.warningSpan ?? A.simpleWindup);
    switch (move) {
      case 'slash':
      case 'combo': {
        const r = enemyMeleeReach(kind);
        if (
          this.place(move === 'slash' ? 'arc' : 'combo', motif, x, y, 2 * r, 2 * r, angle, amount)
        )
          this.edge(x, y, r, angle - A.slashArc, A.slashArc * 2, amount);
        break;
      }
      case 'charge': {
        const distance =
          enemyChargeSpeed(kind) * A.chargeDuration * this.scene.weather.groundSpeed(sprite, false);
        const r = enemy.radius + 9;
        if (
          this.place(
            'rush',
            motif,
            x + (aim.x * distance) / 2,
            y + (aim.y * distance) / 2,
            distance + 2 * r,
            2 * r,
            angle,
            amount,
          )
        ) {
          const g = this.scene.visuals.warningInk;
          g.lineStyle(1.8, 0xfff1ce, 0.35 + amount * 0.6);
          for (const dir of [-1, 1]) {
            const sx = x - dir * aim.y * r,
              sy = y + dir * aim.x * r;
            g.lineBetween(sx, sy, sx + aim.x * distance * amount, sy + aim.y * distance * amount);
          }
        }
        break;
      }
      case 'snipe':
      case 'fan':
      case 'breath':
      case 'nova': {
        const count = volleySize(move, enemy.phase2);
        const reach =
          move === 'nova'
            ? A.novaPreviewRadius
            : Math.min(
                550,
                Math.max(A.conePreviewReach, Math.hypot(target.x - x, target.y - y) + 42),
              );
        const length = reach - PROJECTILE_CONFIG.muzzleOffset;
        const center = reach - length / 2;
        for (let i = 0; i < count; i++) {
          const a = shotAngle(move, angle, i, count);
          const cos = Math.cos(a),
            sin = Math.sin(a);
          if (
            this.place(
              'ray',
              motif,
              x + cos * center,
              y + sin * center,
              length,
              PROJECTILE_CONFIG.enemyRadius * 2,
              a,
              amount,
            ) &&
            amount > 0
          ) {
            const ink = this.scene.visuals.warningInk;
            const start = PROJECTILE_CONFIG.muzzleOffset + 8;
            const end = start + (length - 27) * amount;
            ink.lineStyle(move === 'snipe' ? 1.9 : 1.3, 0xfff3d3, 0.28 + 0.48 * amount);
            ink.lineBetween(x + cos * start, y + sin * start, x + cos * end, y + sin * end);
          }
        }
        break;
      }
      case 'curse':
      case 'meteor':
      case 'poison': {
        const delay =
          move === 'curse' ? A.curseWarning : move === 'poison' ? A.poisonWarning : A.meteorWarning;
        const at = move === 'poison' ? sprite : target;
        this.disk(
          move === 'poison' ? 'venom' : move === 'curse' ? 'eye' : 'dragon',
          at.x,
          at.y,
          enemyAreaRadius(move),
          progress(clock + delay, (enemy.warningSpan ?? A.complexWindup) + delay),
        );
        break;
      }
      case 'blink':
        this.disk(motif, target.x, target.y, enemyAreaRadius(move), amount, 0, true);
        break;
      case 'summon':
        this.disk('eye', x, y, 58, amount, 0, true);
        break;
      case 'quake':
        this.disk(motif, x, y, enemyAreaRadius(move), amount, enemyAreaRadius(move) - 18);
        break;
      case 'slam':
        this.disk(motif, x, y, enemyAreaRadius(move), amount);
        break;
    }
  }
}
