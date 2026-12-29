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
