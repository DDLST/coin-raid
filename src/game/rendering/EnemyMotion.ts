import type Phaser from 'phaser';
import { BOSS_CONFIG, ENEMY_ATTACK_CONFIG, REGIONS } from '../Constants';
import type { Enemy } from '../enemies/EnemyTypes';
import { LEGENDS, castTime } from '../enemies/LegendaryPatterns';
import type { GameScene } from '../GameScene';
import { monsterCuts } from './textures/SpriteFrames';

// Coordinates in the two original sheets. Cut only free silhouettes, leaving
// a small overlapping joint under the torso. The body keeps the collision anchor.
type Joint = [
  motion: 'foot' | 'arm' | 'wing' | 'veil' | 'bow' | 'staff' | 'blade',
  x: number,
  y: number,
  side: number,
  path: string,
];
const joints: Record<string, Joint[]> = {
  skeleton: [
    ['blade', 31, 94, -1, 'M22 108L42 83L47 85L38 95Q82 136 101 172Q82 157 32 102L25 111Z'],
    ['foot', 47, 137, -1, 'M14 128L47 122L59 133L47 182H14Z'],
    ['foot', 110, 143, 1, 'M99 133L116 131L123 165L142 177V187H97L102 174Z'],
    ['arm', 117, 59, 1, 'M111 53L122 37L153 28V134L123 129L108 84Z'],
  ],
  zombie: [
    ['foot', 215, 154, 1, 'M205 145L224 144L229 189H191Z'],
    ['arm', 190, 57, -1, 'M158 29L198 46L190 83L181 116H158Z'],
    ['arm', 251, 61, 1, 'M244 54L280 49L293 111L265 111L242 69Z'],
  ],
  necromancer: [
    ['staff', 327, 69, -1, 'M295 0H341L340 32L332 48L336 70L308 67H295Z'],
    ['arm', 416, 61, 1, 'M409 60L403 2H442V53L422 69Z'],
    ['veil', 391, 158, 1, 'M369 154L411 147L434 188H352Z'],
  ],
  vampire: [
    ['arm', 546, 61, 1, 'M529 53L575 43V94L551 85L522 72Z'],
    ['foot', 511, 162, -1, 'M498 157L521 158L535 191H500Z'],
    ['veil', 479, 147, 1, 'M441 131L491 135L501 191H441Z'],
  ],
  dragon: [
    [
      'wing',
      62,
      248,
      -1,
      'M0 181H102L95 212L79 205L79 237L58 246L46 263L43 282L31 287L26 301L18 303L8 327H0Z',
    ],
    [
      'wing',
      137,
      266,
      1,
      'M123 236L134 238L166 312L168 345L158 340L151 315L142 302L130 294L125 291Z',
    ],
  ],
  wraith: [
    ['veil', 233, 312, 1, 'M168 286L270 299V375H168Z'],
    ['arm', 288, 261, 1, 'M286 264L284 214H311V296L283 292Z'],
  ],
  knight: [
    ['foot', 354, 340, 1, 'M343 331L363 330L367 382H336Z'],
    ['blade', 315, 277, -1, 'M294 261L313 270L320 278L298 345L280 382H270V322Z'],
    ['arm', 392, 239, 1, 'M370 244L405 220L437 225V338L411 316L390 298Z'],
  ],
  archer: [
    ['foot', 33, 150, -1, 'M7 133L43 137L40 194H7Z'],
    ['foot', 99, 147, 1, 'M89 145L104 137L139 194H96Z'],
    ['bow', 118, 77, 1, 'M93 0H153V154L108 145L102 127L87 94L90 68L94 60L85 51Z'],
  ],
  alchemist: [
    ['arm', 250, 65, 1, 'M242 4H280V97L248 86L241 57Z'],
    ['arm', 175, 100, -1, 'M153 80L183 86L181 111L198 129L197 151L178 154L169 166H153Z'],
    ['foot', 248, 172, 1, 'M239 169L251 164L280 194H231Z'],
  ],
  shade: [
    ['veil', 374, 128, -1, 'M328 117L417 118L441 188H318Z'],
    ['arm', 408, 78, 1, 'M402 68L442 67V163L436 157L426 116L399 85Z'],
    ['arm', 323, 77, -1, 'M289 59L331 66L313 104L347 166L323 160L289 124Z'],
  ],
  gargoyle: [
    ['wing', 473, 55, -1, 'M441 0H507L484 23L480 55L480 88L471 114L465 137L472 162L467 168H441Z'],
    ['wing', 553, 47, 1, 'M533 0H576V169L558 159L562 112L558 89L560 58L535 43Z'],
    ['arm', 503, 143, 1, 'M493 136L508 135L523 171L509 196L480 196L474 171Z'],
  ],
};
type Limb = { image: Phaser.GameObjects.Image; u: number; v: number; mode: Joint[0]; side: number };
const dim = 192;
function prepare(scene: GameScene, key: string) {
  const body = 'body-' + key;
  if (scene.textures.exists(body)) return;
  const original = scene.textures.get(key).getSourceImage() as HTMLCanvasElement;
  const base = scene.textures.createCanvas(body, dim, dim)!;
  const torso = base.getContext();
  torso.drawImage(original, 0, 0);
  const [x, y, r, b] = monsterCuts[key];
  const k = (dim - 10) / Math.max(r - x, b - y);
  const coords = new DOMMatrix([
    k,
    0,
    0,
    k,
    dim / 2 - ((x + r) * k) / 2,
    dim / 2 - ((y + b) * k) / 2,
  ]);
  let underlay = original;
  if (key === 'skeleton') {
    // The diagonal sword crosses the near leg on the original sheet.
    // Extend the adjacent greave and fabric under it once, before splitting the limbs.
    underlay = document.createElement('canvas');
    underlay.width = underlay.height = dim;
    const c = underlay.getContext('2d')!;
    c.drawImage(original, 0, 0);
    c.setTransform(coords);
    c.globalCompositeOperation = 'destination-out';
    c.fill(new Path2D('M17 112L44 82L49 88L42 95Q88 138 101 169L101 177L87 177L30 106L23 115Z'));
    c.globalCompositeOperation = 'source-over';
    c.clip(new Path2D('M49 100L85 132L78 134L76 129L68 145L67 131L62 136L62 129L54 138L46 134Z'));
    c.drawImage(original, coords.e + 50 * k, coords.f + 83 * k, 26 * k, 20 * k, 46, 100, 32, 36);
    c.drawImage(original, coords.e + 46 * k, coords.f + 125 * k, 10 * k, 16 * k, 45, 115, 15, 18);
    torso.clearRect(0, 0, dim, dim);
    torso.drawImage(underlay, 0, 0);
  }
  for (const [i, [, px, py, , path]] of joints[key].entries()) {
    const texture = scene.textures.createCanvas(body + i, dim, dim)!;
    const ctx = texture.getContext();
    const mask = new Path2D();
    mask.addPath(new Path2D(path), coords);
    ctx.clip(mask);
    ctx.drawImage(i === 0 ? original : underlay, 0, 0);
    if (underlay !== original && i === 0) {
      texture.refresh();
      continue;
    }
    torso.save();
    torso.clip(mask);
    torso.globalCompositeOperation = 'destination-out';
    torso.fillRect(0, 0, dim, dim);
    torso.restore();
    // Keep skin under moving joints and a narrow seam allowance.
    const seam = new Path2D(mask);
    const cx = dim / 2 + (px - (x + r) / 2) * k,
      cy = dim / 2 + (py - (y + b) / 2) * k;
    seam.moveTo(cx + 9, cy);
    seam.arc(cx, cy, 9, 0, 2 * Math.PI);
    const fill = document.createElement('canvas');
    fill.width = fill.height = dim;
    const f = fill.getContext('2d')!;
    f.save();
    f.beginPath();
    f.arc(cx, cy, 31, 0, Math.PI * 2);
    f.clip();
    f.lineWidth = joints[key][i][0] === 'wing' ? 14 : 9;
    f.stroke(seam);
    f.beginPath();
    f.arc(cx, cy, 10, 0, Math.PI * 2);
    f.fill();
    f.restore();
    f.globalCompositeOperation = 'source-in';
    f.drawImage(underlay, 0, 0);
    torso.drawImage(fill, 0, 0);
    texture.refresh();
  }
  base.refresh();
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};
export function legendMotion(e: Enemy) {
  const state = e.legend;
  if (!state) return { lift: 0, charge: 0, pulse: 0, drift: 0 };
  const t = state.elapsed,
    end = LEGENDS[e.region].duration - t;
  const flight = e.region === 7;
  const charge = ease(t / (flight ? 1.03 : 0.52)) * ease(end / (flight ? 0.95 : 0.47));
  const pulse =
    state.wave > 0 ? Math.sin(Math.PI * clamp((t - castTime(e.region, state.wave - 1)) / 0.51)) : 0;
  const lift = flight
    ? 113 + 11 * Math.sin(3.6 * t) + Math.min(0, e.sprite.y - 203) * 0.7
    : [3, 2, 25, 19, 4, 31, 28][e.region] + Math.sin(3 * t) * 3;
  return {
    lift: Math.max(0, lift) * charge,
    charge,
    pulse,
    drift: flight ? Math.sin(t * 1.03) * 47 * charge : 0,
  };
}
export class EnemyMotion {
  private readonly limbs: Limb[] = [];
  private readonly key: string;
  private t: number;
  private x: number;
  private y: number;
  private step = 0;
  private walk = 0;
  private lean = 0;
  private face = 1;
  private heading = 1;
  private vanish = 0;
  constructor(scene: GameScene, enemy: Enemy) {
    this.key = enemy.kind === 'boss' ? REGIONS[enemy.region].bossTexture : enemy.kind;
    const sprite = enemy.sprite;
    this.face = this.heading = sprite.flipX ? -1 : 1;
    this.t = scene.visuals.animationTime;
    this.x = sprite.x;
    this.y = sprite.y;
    prepare(scene, this.key);
    const [x, y, r, b] = monsterCuts[this.key];
    const k = (dim - 10) / Math.max(r - x, b - y);
    this.limbs = joints[this.key].map(([mode, px, py, side], i) => {
      const u = ((px - (x + r) / 2) * k) / dim,
        v = ((py - (y + b) / 2) * k) / dim;
      const image = scene.add.image(0, 0, 'body-' + this.key + i).setOrigin(0.5 + u, 0.5 + v);
      return { mode, side, u, v, image };
    });
    sprite.setTexture('body-' + this.key);
    sprite.once('destroy', () => {
      for (const part of this.limbs) part.image.destroy();
    });
  }
  hide(e: Enemy) {
    for (const part of this.limbs) part.image.setVisible(false);
    if (e.dead && e.sprite.scene && e.sprite.texture.key !== this.key)
      e.sprite.setTexture(this.key);
  }
  pose(e: Enemy, t: number, size: number, tint: number, player: { x: number; y: number }) {
    const { sprite: s } = e;
    const dt = Math.min(0.075, Math.max(0, t - this.t)),
      travel = Math.hypot(s.x - this.x, s.y - this.y);
    const moving = travel > 0.03 && travel < 40 && (e.mode === 'chase' || e.mode === 'charge');
    const mix = 1 - Math.exp(-dt * 16);
    this.walk += ((moving ? 1 : 0) - this.walk) * mix;
    if (moving) this.step += (Math.min(travel, size * 0.15) * Math.PI * 2) / (size * 0.91);
    const attack = e.mode === 'windup' ? ease(1 - e.clock / (e.warningSpan || 1)) : 0;
    const kick = clamp(
      e.recoil / (e.kind === 'boss' ? BOSS_CONFIG.recoil : ENEMY_ATTACK_CONFIG.recoil),
    );
    const release = ease((1 - kick) / 0.38);
    const hit = release * ease(kick / 0.62);
    const wind = Math.max(attack, 1 - release);
    const slam = e.move === 'slam' || e.move === 'quake';
    const channel =
      e.move === 'meteor' || e.move === 'curse' || e.move === 'summon' || e.move === 'nova';
    const launch = slam
      ? Math.sin(Math.PI * attack) * size * 0.16
      : channel
        ? wind * size * 0.064
        : 0;
    const winged = this.key === 'dragon' || this.key === 'gargoyle';
    const ghost = this.key === 'wraith' || this.key === 'shade';
    const airborne = winged || ghost;
    const float = t * (winged ? 5.4 : 3.65) + e.id;
    const { lift, charge, pulse, drift } = legendMotion(e);
    const aim =
      e.mode === 'windup' || e.mode === 'charge' ? e.aim.x : moving ? (s.x - this.x) / travel : 0;
    // Filter tiny changes of direction as the path curves around an obstacle.
    if (Math.abs(aim) > 0.19 && !e.legend) {
      this.heading += (Math.sign(aim) - this.heading) * (1 - Math.exp(-dt * 24));
      if (Math.abs(this.heading) > 0.16) this.face = Math.sign(this.heading);
    }
    if (e.legend && e.legend.elapsed < 0.12 && Math.abs(e.aim.x) > 0.1)
      this.face = this.heading = Math.sign(e.aim.x);
    const dir = this.face;
    const swing = Math.sin(this.step) * this.walk;
    const power = hit - 0.72 * wind + pulse * 0.69;
    const stride = airborne ? 0 : swing;
    const breath = Math.sin(t * 2.48 + e.id);
    const lean =
      dir *
        (0.036 * this.walk + power * 0.174 + (e.mode === 'charge' ? 0.155 : 0) - 0.043 * charge) +
      stride * 0.022;
    this.lean += (lean - this.lean) * (1 - Math.exp(-dt * 23));
    const flap = Math.sin(float + charge * 1.15);
    const rise =
      lift + launch + size * (airborne ? 0.038 * flap + 0.028 : Math.abs(stride) * 0.038);
    const w = size * (1 + charge * (this.key === 'dragon' ? 0.26 : 0.047) + 0.027 * hit);
    const h = w * (1 + 0.011 * breath - (slam ? 0.112 : 0.038) * wind + 0.026 * hit);
    const x = drift + dir * (power * 0.072 * size + stride * size * 0.018);
    const y = -rise - (h - w) * 0.38;
    const c = Math.cos(this.lean),
      sn = Math.sin(this.lean);
    const u0 = (x * c + y * sn) / w,
      v0 = (y * c - x * sn) / h;
    const separation = Math.hypot(player.x - s.x - x, player.y - 14 - s.y - y);
    this.vanish = e.move === 'blink' ? attack : this.vanish * Math.exp(-dt * 14);
    const blink = 1 - 0.66 * this.vanish;
    const opacity = blink * (1 - 0.54 * charge * ease((0.61 * w - separation) / (0.32 * w)));
    s.setAlpha(opacity)
      .setOrigin(0.5 - u0, 0.5 - v0)
      .setRotation(this.lean)
      .setFlipX(dir < 0)
      .setDisplaySize(w, h)
      .setTint(tint);
    const depth = 20 + s.y * 0.01 + charge * 18;
    if (s.depth !== depth) s.setDepth(depth);
    for (const { mode, side, u, v, image } of this.limbs) {
      let angle = 0,
        sy = 1,
        sx = 1;
      switch (mode) {
        case 'foot':
          angle = side * stride * 0.225 + side * wind * 0.02;
          sy = 1 - 0.15 * Math.max(0, side * Math.cos(this.step)) * this.walk;
          break;
        case 'arm':
          angle =
            side *
            (stride * 0.107 + breath * 0.026 + power * 0.205 - charge * 0.23) *
            (this.key === 'gargoyle' ? 0.32 : 1);
          break;
        case 'blade':
          angle =
            0.1 * stride +
            0.028 * breath -
            (this.key === 'knight' ? 1.26 : 0.78) * power -
            0.25 * charge;
          break;
        case 'staff':
          angle = power * 0.25 + breath * 0.03 - charge * 0.18;
          sy = 1 + 0.06 * wind;
          break;
        case 'bow':
          angle = power * 0.095 + stride * 0.075;
          sx = 1 - 0.19 * wind + 0.068 * hit;
          break;
        case 'wing':
          angle =
            side *
            (flap * (0.126 + charge * 0.3) - 0.13 * charge + 0.08 * power) *
            (this.key === 'gargoyle' ? 0.53 : 1);
          sy = 0.99 + 0.073 * flap;
          sx = 1 + 0.07 * flap + 0.19 * charge;
          break;
        case 'veil':
          angle = 0.076 * Math.sin(float - 0.6) + 0.051 * power;
          sy = 0.99 + 0.09 * Math.cos(float);
          break;
      }
      // Reflect the pivot along with its texture so the joint stays fixed.
      image
        .setOrigin(0.5 + u * dir, 0.5 + v)
        .setPosition(s.x + x + u * w * dir * c - v * h * sn, s.y + y + u * w * dir * sn + v * h * c)
        .setVisible(true)
        .setAlpha(opacity)
        .setRotation(this.lean + angle * dir)
        .setFlipX(dir < 0)
        .setDisplaySize(w * sx, h * sy)
        .setTint(tint);
      const z = s.depth + (mode === 'blade' ? 0.0005 : -0.0005);
      if (image.depth !== z) image.setDepth(z);
    }
    this.x = s.x;
    this.y = s.y;
    this.t = t;
    return { x: s.x + x, y: s.y + y, lift, charge, pulse, w, attack, hit };
  }
}
