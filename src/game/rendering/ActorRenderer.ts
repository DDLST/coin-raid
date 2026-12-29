import { type GameScene } from '../GameScene';
import { updateGates } from './Ramparts';
import { AttackWarnings } from './AttackWarnings';
import { EnemyRenderer } from './EnemyRenderer';
import { HeroRenderer } from './HeroRenderer';
import { ResidentRenderer } from './ResidentRenderer';
import { WorldObjectRenderer } from './WorldObjectRenderer';

/** Задаёт порядок отрисовки акторов и стен биома. */
export class ActorRenderer {
  private readonly warnings: AttackWarnings;
  private readonly hero: HeroRenderer;
  private readonly enemies: EnemyRenderer;
  private readonly residents: ResidentRenderer;
  private readonly objects: WorldObjectRenderer;
  constructor(private readonly context: GameScene) {
    this.warnings = new AttackWarnings(context);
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
    this.warnings.begin();
    this.objects.drawHazards(this.warnings);
    this.enemies.draw(this.warnings);
    this.warnings.end();
    this.objects.drawProjectiles();
    this.objects.drawCollectibles();
    this.context.weather.drawWeather();
    // The gold chevron tracks the hero even through a dense volley.
    const { worldState } = this.context;
    const shield =
      worldState.area === 'biome' &&
      worldState.enemies.find((e) => e.region === worldState.regionIndex && e.legend)?.legend;
    if (shield) {
      const strength = Math.min(1, shield.elapsed * 3);
      const x = visuals.player.x,
        y = visuals.player.y - 52 + 2 * Math.sin(visuals.animationTime * 4);
      for (const edge of [true, false]) {
        visuals.combatInk.lineStyle(
          edge ? 7 : 3,
          edge ? 0x102433 : 0xffe9a1,
          strength * (edge ? 0.85 : 1),
        );
        visuals.combatInk
          .beginPath()
          .moveTo(x - 9, y - 5)
          .lineTo(x, y + 1)
          .lineTo(x + 9, y - 5)
          .strokePath();
      }
    }
    for (let i = visuals.attackImageCursor; i < visuals.attackImages.length; i++) {
      visuals.attackImages[i].setVisible(false);
    }
  }
  drawGates(): void {
    const { worldState: w, journey } = this.context;
    w.biomeMoods.forEach((m, i) => {
      const p = journey.progress[i];
      if (m)
        updateGates(
          m.gates,
          w.area === 'biome' && w.regionIndex === i && !p?.bossDead,
          !p?.cleared,
          w.area === 'interior',
        );
    });
  }
}
