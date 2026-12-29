import { type GameScene } from '../GameScene';

/** Житель один раз кланяется при встрече. Опора остаётся у ног, точка взаимодействия не сдвигается. */
export class ResidentRenderer {
  private readonly quiet = window.matchMedia('(prefers-reduced-motion: reduce)');
  constructor(private readonly context: GameScene) {}

  draw(): void {
    const { worldState, visuals } = this.context;
    const t = visuals.animationTime;
    for (const n of worldState.villagers) {
      const inside = worldState.area === 'interior' && n.role === worldState.interiorRole;
      const outside = worldState.area === 'village' || worldState.area === 'tutorial';
      const visible = n.village === worldState.villageIndex && (inside || outside);
      n.sprite.setVisible(visible);
      if (!visible) {
        n.near = false;
        n.greetUntil = 0;
        continue;
      }
      const h = worldState.houses.find((h) => h.village === n.village && h.role === n.role)!;
      const x = inside ? h.x + 15 : h.door.x + 65;
      const y = inside ? h.y - 27 : h.door.y + 20;
      // При смене помещения не переносим наклон к старой позиции героя.
      if (n.sprite.y !== y) n.greetUntil = 0;
      const dx = visuals.player.x - x;
      const distance = Math.hypot(dx, visuals.player.y - y);
      if (this.context.flow.playing && distance < 165 && !n.near) {
        n.near = true;
        n.greetUntil = t + 1.15;
      }
      if (distance > 225) n.near = false;
      const phase = Math.max(0, n.greetUntil - t) / 1.15;
      const bow = this.quiet.matches ? 0 : Math.sin(phase * Math.PI) ** 2;
      const breath = this.quiet.matches ? 0 : Math.sin(t * 2 + n.village + n.role.length) * 0.008;
      const height = 86 * (1 + breath - bow * 0.052);
      const lean = 0.038 * bow * Math.tanh(dx / 75);
      // Компенсируем поворот в локальных координатах. Середина подошв
      // остаётся в (x, y + 43), а центр взаимодействия по-прежнему в (x, y).
      n.sprite
        .setPosition(x, y)
        .setOrigin(0.5 - (43 * Math.sin(lean)) / 86, 1 - (43 * Math.cos(lean)) / height)
        .setDisplaySize(86, height)
        .setRotation(lean)
        .setDepth(20 + y * 0.01);
    }
  }
}
