import { type default as Phaser } from 'phaser';
import { REGIONS, WORLD_HEIGHT, WORLD_WIDTH } from '../Constants';
import { type GameScene } from '../GameScene';
import { regionEnd, regionStart } from '../world/WorldLayout';
import { EnemyRenderer } from './EnemyRenderer';
import { HeroRenderer } from './HeroRenderer';
import { ResidentRenderer } from './ResidentRenderer';
import { WorldObjectRenderer } from './WorldObjectRenderer';

/** Задаёт порядок отрисовки акторов и туманных границ биома. */
export class ActorRenderer {
  private readonly hero: HeroRenderer;
  private readonly enemies: EnemyRenderer;
  private readonly residents: ResidentRenderer;
  private readonly objects: WorldObjectRenderer;
  private gateInk: Phaser.GameObjects.Graphics | null = null;
  private gateRegion = -1;
  private gateMask = 0;
  constructor(private readonly context: GameScene) {
    this.hero = new HeroRenderer(context);
    this.enemies = new EnemyRenderer(context);
    this.residents = new ResidentRenderer(context);
    this.objects = new WorldObjectRenderer(context);
  }
  hideArms(): void {
    this.hero.hideArms();
  }
  drawActors(): void {
    const { visuals } = this.context;
    const frame = this.hero.drawBody();
    this.residents.draw();
    this.objects.drawBiomeMoods();
    visuals.attackImageCursor = 0;
    visuals.combatInk.clear();
    this.hero.drawOverlays(frame);
    this.objects.drawHazards();
    this.enemies.draw();
    this.objects.drawProjectiles();
    this.objects.drawCollectibles();
    this.context.weather.drawWeather();
    for (let i = visuals.attackImageCursor; i < visuals.attackImages.length; i++) {
      visuals.attackImages[i].setVisible(false);
    }
  }
  drawGates(): void {
    const { worldState, journey, visuals } = this.context;
    const g = visuals.gateInk;
    const i = worldState.area === 'biome' ? worldState.regionIndex : -1;
    const p = journey.progress[i];
    const west = Boolean(p && !p.bossDead);
    const east = Boolean(p && !p.cleared);
    const mask = Number(west) + 2 * Number(east);
    if (this.gateInk !== g || this.gateRegion !== i || this.gateMask !== mask) {
      g.clear();
      const [westGate, eastGate] = visuals.gates;
      westGate.setVisible(west);
      eastGate.setVisible(east);
      if (mask) {
        const color = REGIONS[i].fog;
        if (this.gateInk !== g || this.gateRegion !== i || !this.gateMask) {
          this.paintGate(color);
        }
        if (west) {
          const left = regionStart(i) + 30;
          g.fillStyle(0x0a2226, 0.42);
          g.fillRect(0, 0, Math.max(0, left), WORLD_HEIGHT);
          westGate.setPosition(left, 0).setTexture('seal-wall');
        }
        if (east) {
          const right = regionEnd(i) - 30;
          g.fillStyle(color, 0.1);
          g.fillRect(right, 0, WORLD_WIDTH - right, WORLD_HEIGHT);
          eastGate.setPosition(right, 0).setTexture('seal-wall');
        }
      }
      this.gateInk = g;
      this.gateRegion = i;
      this.gateMask = mask;
    }
    if (mask) {
      const pulse = 0.92 + 0.08 * Math.sin(visuals.animationTime * 1.2);
      for (const gate of visuals.gates) {
        if (gate.visible) {
          gate.setAlpha(pulse);
        }
      }
    }
  }
  private paintGate(color: number): void {
    const { textures, add } = this.context;
    const key = 'seal-wall';
    const width = 144;
    const x = width / 2;
    if (textures.exists(key)) {
      const texture = textures.get(key) as Phaser.Textures.CanvasTexture;
      texture.getContext().clearRect(0, 0, width, WORLD_HEIGHT);
    }
    const wall = add.graphics();
    wall.fillStyle(color, 0.18);
    wall.fillRect(x - 34, 65, 68, WORLD_HEIGHT - 100);
    wall.lineStyle(3, color, 0.48);
    wall.lineBetween(x, 65, x, WORLD_HEIGHT - 35);
    for (let n = 0; n < 25; n++) {
      wall.fillStyle(color, 0.14 + 0.04 * Math.sin(n));
      wall.fillEllipse(x + Math.sin(n * 1.8) * 14, 65 + n * 42, 65 + Math.sin(n) * 17, 82);
    }
    wall.lineStyle(2, 0xdfe3d0, 0.45);
    wall.strokeCircle(x, 550, 28);
    wall.beginPath();
    wall.moveTo(x - 12, 550);
    wall.lineTo(x, 532);
    wall.lineTo(x + 12, 550);
    wall.lineTo(x, 568);
    wall.closePath();
    wall.strokePath();
    wall.generateTexture(key, width, WORLD_HEIGHT);
    wall.destroy();
  }
}
