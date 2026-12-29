import type { GameScene } from '../GameScene';
import type { Point } from '../world/Navigation';
import { type bowPose, ease } from './EnemyAction';

type Project = (x: number, y: number) => Point;
// The atlas includes profile views with only one visible eye.
const eyes: Record<string, number[][]> = {
  skeleton: [
    [103.5, 24.5],
    [112.4, 25.5],
  ],
  zombie: [
    [249, 26.5],
    [258, 29],
  ],
  necromancer: [
    [377.5, 29.5],
    [383, 30],
  ],
  vampire: [
    [527, 28],
    [536, 29],
  ],
  dragon: [[156, 234]],
  wraith: [
    [268.5, 212],
    [275, 214],
  ],
  knight: [
    [370, 210],
    [379, 210],
  ],
  archer: [
    [70.5, 44.5],
    [77, 42.5],
  ],
  alchemist: [[225, 23.5]],
  shade: [
    [392, 43.5],
    [399, 44],
  ],
  gargoyle: [
    [527, 87],
    [542, 91],
  ],
};

export class EnemyDetails {
  private readonly traces: { t: number; tip: Point; inner: Point }[] = [];
  constructor(
    private readonly scene: GameScene,
    private readonly key: string,
  ) {}
  clear() {
    this.traces.length = 0;
  }
  eyes(point: Project, scale: number, alpha: number, t: number, dir: number) {
    const g = this.scene.visuals.combatInk;
    const heat = 0.87 + 0.13 * Math.sin(t * 9);
    const radius = scale * 3.42 * heat + 0.32;
    for (const [u, v] of eyes[this.key]) {
      const { x, y } = point(u, v);
      g.fillStyle(0xff1126, 0.14 * alpha).fillCircle(x, y, radius * 2.34);
      g.fillStyle(0xff0715, 0.39 * alpha).fillCircle(x, y, radius * 1.26);
      g.fillStyle(0xff1222, alpha).fillEllipse(x, y, radius * 1.82, radius * 0.99);
      g.fillStyle(0xffb689, alpha).fillEllipse(
        x + dir * radius * 0.18,
        y,
        radius * 0.72,
        radius * 0.5,
      );
    }
  }
  // Connect successive actual blade positions. The afterimage fades in
  // game time so that it lasts just as long on a 30 Hz phone.
  trail(t: number, hand: Point, tip: Point, active: boolean, alpha: number) {
    const samples = this.traces;
    while (samples.length && t - samples[0].t > 0.085) samples.shift();
    const last = samples.at(-1);
    if (active && last?.t !== t) {
      if (last && Math.hypot(tip.x - last.tip.x, tip.y - last.tip.y) > 92) this.clear();
      samples.push({
        t,
        tip,
        inner: { x: tip.x + 0.31 * (hand.x - tip.x), y: tip.y + 0.31 * (hand.y - tip.y) },
      });
    }
    const g = this.scene.visuals.combatInk;
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1],
        b = samples[i];
      // Interpolate along the angular sweep between rendered frames, rather
      // than leaving straight chords across a fast cut on slower displays.
      const dx = a.tip.x - a.inner.x,
        dy = a.tip.y - a.inner.y;
      const ex = b.tip.x - b.inner.x,
        ey = b.tip.y - b.inner.y;
      const sweep = Math.atan2(dx * ey - dy * ex, dx * ex + dy * ey);
      const steps = Math.ceil(Math.abs(sweep) / 0.21) || 1;
      let from = a.tip,
        inside = a.inner;
      for (let n = 1; n <= steps; n++) {
        const k = n / steps;
        const opacity = alpha * ease(1 - (t - a.t - ((b.t - a.t) * (n - 1)) / steps) / 0.085);
        const inner = {
          x: a.inner.x + (b.inner.x - a.inner.x) * k,
          y: a.inner.y + (b.inner.y - a.inner.y) * k,
        };
        const cos = Math.cos(k * sweep),
          sin = Math.sin(k * sweep);
        const tip =
          n === steps
            ? b.tip
            : { x: inner.x + cos * dx - sin * dy, y: inner.y + sin * dx + cos * dy };
        g.fillStyle(0xffd48f, 0.23 * opacity).fillTriangle(
          inside.x,
          inside.y,
          from.x,
          from.y,
          tip.x,
          tip.y,
        );
        g.fillTriangle(inside.x, inside.y, inner.x, inner.y, tip.x, tip.y);
        g.lineStyle(1.4, 0xffecb8, 0.77 * opacity).lineBetween(from.x, from.y, tip.x, tip.y);
        from = tip;
        inside = inner;
      }
    }
  }
  archery(
    bow: ReturnType<typeof bowPose>,
    point: Project,
    warning: number,
    kick: number,
    scale: number,
    opacity: number,
  ) {
    const g = this.scene.visuals.combatInk;
    const project = (p: Point) => point(90 + p.x, 66 + p.y);
    const n = project(bow.nock);
    g.lineStyle(0.9, 0xf2deb0, opacity * 0.81);
    for (const end of [bow.upperTip, bow.lowerTip]) {
      const p = project(end);
      g.lineBetween(n.x, n.y, p.x, p.y);
    }
    if (kick > 0 || !warning) return;
    const a = bow.angleOfArrow;
    const p = (x: number, y: number) =>
      project({
        x: bow.nock.x + x * Math.cos(a) - y * Math.sin(a),
        y: bow.nock.y + x * Math.sin(a) + y * Math.cos(a),
      });
    const tip = p(84, 0),
      l = p(69, 5),
      r = p(69, -5);
    const alpha = opacity * ease(warning / 0.25);
    g.lineStyle(3.65 * scale, 0x472a21, alpha).lineBetween(n.x, n.y, tip.x, tip.y);
    g.lineStyle(1.4 * scale, 0xf3d39a, alpha).lineBetween(n.x, n.y, tip.x, tip.y);
    g.fillStyle(0xffebc2, alpha).fillTriangle(l.x, l.y, r.x, r.y, tip.x, tip.y);
    g.fillStyle(0x987255, alpha).fillTriangle(
      l.x,
      l.y,
      (r.x + l.x) * 0.5,
      (r.y + l.y) * 0.5,
      tip.x,
      tip.y,
    );
  }
}
