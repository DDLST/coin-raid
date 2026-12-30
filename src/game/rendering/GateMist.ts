import type Phaser from 'phaser';
import { REGIONS, WORLD_HEIGHT, WORLD_WIDTH } from '../Constants';
import type { GameScene } from '../GameScene';
import { regionEnd, regionStart } from '../world/WorldLayout';
import { themes } from './Ramparts';

// World-space layers sit between the ramparts (18.5) and attack warnings (19).
const depth = 18.6;
const ink = 0x070e19;
const reach = 980;
const margin = 62;
const cloudKey = 'gate-vapour';
const middle = WORLD_HEIGHT / 2;

function smooth(x: number) {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
}

// Make one soft, turbulent cloud field for both renderers. Local noise never
// consumes game randomness. The texture is uploaded just once per game.
function vapour(scene: GameScene) {
  if (scene.textures.exists(cloudKey)) return;
  const width = 288,
    height = 464;
  const canvas = scene.textures.createCanvas(cloudKey, width, height)!;
  const ctx = canvas.getContext();
  const pixels = ctx.createImageData(width, height);
  let seed = 31779;
  const table = Float32Array.from({ length: 4096 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  const noise = (x: number, y: number) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    const u = smooth(x - i),
      v = smooth(y - j);
    const row = (j & 63) * 64,
      next = ((j + 1) & 63) * 64;
    const a = i & 63,
      b = (i + 1) & 63;
    return (
      (1 - v) * ((1 - u) * table[row + a] + u * table[row + b]) +
      v * ((1 - u) * table[next + a] + u * table[next + b])
    );
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width,
        v = y / height;
      const a = u * 6.3,
        b = v * 13;
      const wx = a + 1.45 * noise(a, b * 0.72) + 0.3 * noise(b * 2.6, a * 2.6);
      const wy = b + 1.6 * noise(b * 0.76, a + 21) + 0.24 * noise(a * 3, b * 3);
      const curls =
        noise(wx, wy) * 0.48 +
        noise(wy * 2.2, wx * 2.2) * 0.26 +
        noise(wx * 4.5, wy * 4.5) * 0.15 +
        noise(wy * 9, wx * 9) * 0.075 +
        noise(wx * 18, wy * 18) * 0.035;
      const w = smooth((curls - 0.23) * 1.9);
      const falloff = smooth((u + (curls - 0.5) * 0.15) / 0.16) * smooth((1 - u) / 0.52);
      const k = 4 * (y * width + x);
      pixels.data[k] = 22 + 90 * w;
      pixels.data[k + 1] = 36 + 116 * w;
      pixels.data[k + 2] = 59 + 127 * w;
      pixels.data[k + 3] = falloff * (34 + 150 * w * w) * (1 - u * 0.5) * smooth(u / 0.045);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  canvas.refresh();
}

function backdrop(scene: GameScene, index: number) {
  const key = 'gate-night-' + index;
  if (scene.textures.exists(key)) return key;
  const theme = themes[index];
  const tex = scene.textures.createCanvas(key, 384, 96)!;
  const c = tex.getContext();
  const g = c.createLinearGradient(0, 0, 384, 0);
  const stop = (x: number, color: string) => g.addColorStop((x + margin) / (reach + margin), color);
  stop(-margin, theme.dark + '00');
  stop(-24, theme.dark + '00');
  stop(0, theme.dark + '34');
  stop(20, theme.dark + 'b8');
  stop(42, theme.dark);
  stop(265, '#10192b');
  stop(740, '#070e19');
  c.fillStyle = g;
  c.fillRect(0, 0, 384, 96);
  // Coloured light in the entrance picks up the jewel of this particular seal.
  c.globalCompositeOperation = 'source-atop';
  const light = c.createRadialGradient(28, 48, 0, 28, 48, 120);
  light.addColorStop(0, theme.light + '52');
  light.addColorStop(0.42, theme.light + '1c');
  light.addColorStop(1, theme.light + '00');
  c.fillStyle = light;
  c.fillRect(0, 0, 384, 96);
  tex.refresh();
  return key;
}

type Edge = {
  base: Phaser.GameObjects.Image;
  tail: Phaser.GameObjects.Rectangle;
  low: Phaser.GameObjects.Image;
  high: Phaser.GameObjects.Image;
  sparks: Phaser.GameObjects.Graphics;
};

function createEdge(scene: GameScene): Edge {
  const layer = (z: number) =>
    scene.add
      .image(0, middle, cloudKey)
      .setOrigin(0, 0.5)
      .setDepth(depth + z)
      .setVisible(false);
  const edge = {
    tail: scene.add
      .rectangle(0, middle, WORLD_WIDTH, WORLD_HEIGHT, ink)
      .setOrigin(0, 0.5)
      .setDepth(depth)
      .setVisible(false),
    base: layer(0.01),
    low: layer(0.02),
    high: layer(0.03),
    sparks: scene.add
      .graphics()
      .setDepth(depth + 0.04)
      .setVisible(false),
  };
  // Use the actual camera rectangle at render time, including orientation
  // changes during pause. The clouds can drift a little beyond their gate.
  for (const obj of [edge.base, edge.low, edge.high, edge.tail, edge.sparks]) {
    const willRender = obj.willRender;
    obj.willRender = function (camera) {
      const view = camera.worldView;
      const visible = !('displayWidth' in obj)
        ? obj.x + 375 >= view.x && obj.x - 375 <= view.right
        : obj.x + obj.displayWidth >= view.x && obj.x <= view.right;
      return visible && willRender.call(obj, camera);
    };
  }
  return edge;
}

function hide(edge: Edge) {
  edge.base.setVisible(false);
  edge.tail.setVisible(false);
  edge.low.setVisible(false);
  edge.high.setVisible(false);
  edge.sparks.setVisible(false);
}

// Each chamber has two edges. During a crossing, retain the previous pair
// briefly so the new view opens outwards behind the moving character.
export class GateMist {
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly edges: Edge[];
  private zone = -1;
  private previous = -1;
  private changed = 0;
  private lastX = -Infinity;

  constructor(private readonly scene: GameScene) {
    vapour(scene);
    this.edges = Array.from({ length: 4 }, () => createEdge(scene));
  }

  draw() {
    const { worldState: w, visuals } = this.scene;
    const x = visuals.player.x;
    if (w.area === 'interior') {
      if (this.zone !== -1) this.edges.forEach(hide);
      this.zone = this.previous = -1;
      return;
    }
    // Even numbers are camps (the training yard is camp zero).
    const id =
      w.area === 'biome'
        ? 2 * w.regionIndex + 1
        : w.area === 'tutorial'
          ? 0
          : 2 * (w.villageIndex + 1);
    const now = visuals.animationTime;
    const jump = Math.abs(x - this.lastX) > 170;
    this.lastX = x;
    if (id !== this.zone || jump) {
      const crossing = !jump && this.zone >= 0 && Math.abs(this.zone - id) === 1;
      this.previous = crossing ? this.zone : -1;
      this.zone = id;
      this.changed = now;
    }
    const t = this.reduced.matches ? 0 : now;
    const mix = this.previous < 0 || this.reduced.matches ? 1 : smooth((now - this.changed) / 0.42);
    this.chamber(0, id, mix, t, false);
    if (mix < 1) this.chamber(2, this.previous, 1 - mix, t, true);
    else {
      if (this.edges[2].base.visible) hide(this.edges[2]);
      if (this.edges[3].base.visible) hide(this.edges[3]);
      this.previous = -1;
    }
  }

  private chamber(slot: number, id: number, strength: number, t: number, leaving: boolean) {
    const arena = id % 2 === 1;
    const i = Math.floor(id / 2);
    const left = arena ? regionStart(i) : regionEnd(i - 1);
    const right = arena ? regionEnd(i) : regionStart(i);
    // Cross-fade only the threshold being crossed. On a wide monitor
    // the more distant gates must stay opaque for the entire transition.
    const other = leaving ? this.zone : this.previous;
    if (id > 0)
      this.edge(
        this.edges[slot],
        left,
        -1,
        arena ? i : i - 1,
        other === id - 1 ? strength : 1,
        t,
        leaving,
      );
    else if (this.edges[slot].base.visible) hide(this.edges[slot]);
    if (id < REGIONS.length * 2 - 1)
      this.edge(this.edges[slot + 1], right, 1, i, other === id + 1 ? strength : 1, t, leaving);
    else if (this.edges[slot + 1].base.visible) hide(this.edges[slot + 1]);
  }

  private edge(
    edge: Edge,
    gate: number,
    dir: number,
    region: number,
    strength: number,
    time: number,
    leaving: boolean,
  ) {
    const { base, tail, low, high, sparks } = edge;
    const t = time + region * 4.55 + dir * 1.53;
    const fade = 1 - strength;
    const x = gate + dir * fade * (leaving ? 236 : 80);
    const place = (
      image: Phaser.GameObjects.Image,
      start: number,
      y: number,
      width: number,
      height: number,
      opacity: number,
    ) => {
      image
        .setVisible(true)
        .setFlipX(dir < 0)
        .setAlpha(strength * opacity)
        .setPosition(x + dir * start - (dir < 0 ? width : 0), y)
        .setDisplaySize(width, height);
    };
    const key = backdrop(this.scene, region);
    if (base.texture.key !== key) base.setTexture(key);
    place(base, -margin, middle, reach + margin, WORLD_HEIGHT, 1);
    tail
      .setVisible(true)
      .setAlpha(strength)
      .setPosition(x + dir * (reach - 3) - (dir < 0 ? WORLD_WIDTH : 0), middle);
    low.setFlipY(dir < 0);
    high.setFlipY(dir > 0);
    place(
      low,
      -84 + 23 * Math.sin(t * 0.55),
      middle + 207 * Math.sin(t * 0.16),
      936 + 65 * Math.cos(t * 0.31),
      1580,
      0.72,
    );
    place(
      high,
      -68 + 18 * Math.cos(t * 0.76),
      middle - 169 * Math.sin(t * 0.27),
      524 + 46 * Math.sin(t * 0.39),
      1480,
      0.59 + 0.09 * Math.cos(t * 0.54),
    );
    sparks.clear().setPosition(x, 0).setVisible(true).setAlpha(strength);
    const color = parseInt(themes[region].light.slice(1), 16);
    for (let i = 0; i < 26; i++) {
      const f = time * (0.063 + 0.013 * (i % 5)) + i * 0.618 + region * 0.17;
      const life = f - Math.floor(f);
      const glow = Math.sin(Math.PI * life) ** 2;
      const sx = dir * (39 + ((i * 137) % 303) + Math.sin(t * 0.83 + i * 1.8) * 23);
      const sy = 105 + ((i * 219) % 985) - life * 114;
      sparks.fillStyle(color, 0.075 * glow).fillCircle(sx, sy, 4.8);
      sparks.fillStyle(color, 0.79 * glow).fillCircle(sx, sy, 0.8 + 0.65 * glow);
    }
  }
}
