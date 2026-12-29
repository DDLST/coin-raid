import { INTERACT_DISTANCE, WORLD_HEIGHT, WORLD_WIDTH } from '../Constants';
import { type GameScene } from '../GameScene';
import { INTERIOR_ATLAS_KEY, loadInteriorArtwork } from '../rendering/ArtworkAssets';
import { type House, housePoint, interiorArt } from './VillageLayout';

const services = {
  smith: 'Оружие',
  armorer: 'Доспехи',
  healer: 'Лечение и прокачка',
  trader: 'Усиления и облики',
};

/** Дома, магазины и взаимодействия. */
export class VillageSystem {
  private interiorPrefetchStarted = false;
  private pendingEntrance: { house: House; revision: number } | null = null;

  constructor(private readonly context: GameScene) {}
  updateCamp(): void {
    const { worldState, ui, visuals } = this.context;
    ui.nearestNPC = -1;
    ui.nearestChest = -1;
    ui.nearestHouse = -1;
    let nearest = INTERACT_DISTANCE;
    if (worldState.area === 'interior') {
      worldState.villagers.forEach((n, i) => {
        if (n.village !== worldState.villageIndex || n.role !== worldState.interiorRole) {
          return;
        }
        const d = Math.hypot(visuals.player.x - n.sprite.x, visuals.player.y - n.sprite.y);
        if (d < nearest) {
          nearest = d;
          ui.nearestNPC = i;
        }
      });
    }
    if (worldState.area === 'village' || worldState.area === 'tutorial') {
      let doorFocus = 0;
      worldState.houses.forEach((h, i) => {
        if (h.village !== worldState.villageIndex) {
          return;
        }
        const d = Math.hypot(visuals.player.x - h.door.x, visuals.player.y - h.door.y);
        // Блик усиливается по мере приближения к двери, не сдвигая саму надпись.
        const near = Math.min(1, Math.max(0, (INTERACT_DISTANCE + 60 - d) / 90));
        const focus = near * near * (3 - 2 * near);
        h.glint.setAlpha(focus);
        doorFocus = Math.max(doorFocus, focus);
        if (d < nearest) {
          nearest = d;
          ui.nearestHouse = i;
        }
      });
      // На низком экране вывеска уходит под верхнюю панель. Камера плавно
      // приподнимает взгляд у входа и возвращает лиса в центр при отходе.
      const { height } = this.context.scale;
      if (this.context.touch.enabled && height < 380) {
        this.context.cameras.main.setFollowOffset(
          0,
          Math.min(60, (380 - height) * 0.7) * doorFocus,
        );
      }
    }
    worldState.chests.forEach((c, i) => {
      if (
        c.opened ||
        c.region !== worldState.regionIndex ||
        (c.quest === 'training' ? worldState.area !== 'tutorial' : worldState.area !== 'biome')
      ) {
        return;
      }
      const d = Math.hypot(c.x - visuals.player.x, c.y - visuals.player.y);
      if (d < nearest) {
        nearest = d;
        ui.nearestChest = i;
      }
    });
    const leaving =
      worldState.area === 'interior' &&
      visuals.player.y >
        housePoint(worldState.villageIndex, worldState.interiorRole ?? 'smith').y + 70;
    const house = worldState.houses[ui.nearestHouse];
    if (house && !this.interiorPrefetchStarted) {
      this.interiorPrefetchStarted = true;
      void loadInteriorArtwork(this.context).catch(() => {
        // Если подгрузка у двери не удалась, явный вход повторит запрос.
      });
    }
    const interaction = this.context.element('interaction');
    const hidden = ui.nearestNPC < 0 && ui.nearestChest < 0 && !house && !leaving;
    if (interaction.hidden !== hidden) interaction.hidden = hidden;
    if (hidden) return;

    const loading =
      house &&
      this.pendingEntrance?.house === house &&
      this.pendingEntrance.revision === this.context.flow.revision;
    const action = leaving
      ? 'Выйти на улицу'
      : ui.nearestNPC >= 0
        ? services[worldState.villagers[ui.nearestNPC].role]
        : house
          ? 'Войти'
          : 'Открыть сундук';
    const caption = loading
      ? 'Подготовка интерьера…'
      : this.context.touch.enabled
        ? action
        : `E · ${action}`;
    const button = this.context.element('interact-button');
    if (button.textContent !== caption) button.textContent = caption;
    if (this.context.tutorial.trainingArea())
      this.context.tutorial.highlightInteraction(button, leaving);
  }
  private requestEntrance(house: House): void {
    const { flow, visuals, worldState } = this.context;
    if (this.context.textures.exists(INTERIOR_ATLAS_KEY)) {
      this.enterHouse(house);
      return;
    }
    if (this.pendingEntrance?.house === house && this.pendingEntrance.revision === flow.revision) {
      return;
    }
    const request = { house, revision: flow.revision };
    this.pendingEntrance = request;
    const finish = () => {
      if (this.pendingEntrance !== request) {
        return false;
      }
      this.pendingEntrance = null;
      return (
        flow.revision === request.revision &&
        worldState.villageIndex === house.village &&
        Math.hypot(visuals.player.x - house.door.x, visuals.player.y - house.door.y) <
          INTERACT_DISTANCE
      );
    };
    void loadInteriorArtwork(this.context).then(
      () => {
        if (finish()) {
          this.enterHouse(house);
        }
      },
      () => {
        if (finish()) {
          this.context.menu.toast('Интерьер не загрузился. Попробуй войти ещё раз.');
        }
      },
    );
  }
  enterHouse(h: House, preserve = false): void {
    const { worldState, journey, visuals } = this.context;
    const previous = worldState.area;
    this.clearInterior();
    worldState.interiorRole = h.role;
    worldState.interiorReturn =
      previous === 'tutorial'
        ? 'tutorial'
        : worldState.interiorReturn === 'tutorial' && previous === 'interior'
          ? 'tutorial'
          : 'village';
    worldState.area = 'interior';
    worldState.outdoorArt.forEach((o) => o.setVisible(false));
    h.roof.setVisible(false);
    h.label.setVisible(false);
    worldState.interiorShade = this.context.add
      .rectangle(0, 0, WORLD_WIDTH, WORLD_HEIGHT, 0x030d10, 0.92)
      .setOrigin(0)
      .setDepth(12.5);
    worldState.interiorLayer = interiorArt(this.context, h).setDepth(14);
    worldState.villagers.forEach((n) =>
      n.sprite.setVisible(n.village === h.village && n.role === h.role),
    );
    if (!preserve) {
      visuals.player.setPosition(h.x, h.y + 85);
    }
    this.context.controls.resetInput();
    this.context.world.configureCamera();
    if (this.context.tutorial.trainingArea()) this.context.tutorial.renderLesson();
    this.context.actors.drawActors();
    this.context.hud.updateHUD();
    journey.dirty = true;
  }
  clearInterior(): void {
    const { worldState } = this.context;
    this.pendingEntrance = null;
    worldState.interiorLayer?.destroy(true);
    worldState.interiorLayer = null;
    worldState.interiorShade?.destroy();
    worldState.interiorShade = null;
    worldState.outdoorArt.forEach((o) => o.setVisible(true));
    for (const m of worldState.biomeMoods) {
      if (m) {
        m.inside = undefined;
      }
    }
    for (const h of worldState.houses) {
      h.roof.setVisible(true);
      h.label.setVisible(true);
      h.glint.setAlpha(0);
    }
    worldState.villagers.forEach((n) => {
      n.sprite.setVisible(false);
    });
    worldState.interiorRole = null;
  }
  exitHouse(): void {
    const { worldState, visuals } = this.context;
    const role = worldState.interiorRole;
    if (!role) {
      return;
    }
    const h = worldState.houses.find(
      (h) => h.role === role && h.village === worldState.villageIndex,
    )!;
    this.clearInterior();
    worldState.area = worldState.interiorReturn;
    visuals.player.setPosition(h.door.x, h.door.y + 27);
    this.context.controls.resetInput();
    this.context.world.configureCamera();
    if (this.context.tutorial.trainingArea()) {
      this.context.tutorial.renderLesson();
    }
    this.context.hud.updateHUD();
    this.context.actors.drawActors();
  }
  interact(): void {
    const { worldState, ui, visuals } = this.context;
    if (this.context.flow.state !== 'playing') {
      return;
    }
    this.updateCamp();
    if (
      worldState.area === 'interior' &&
      visuals.player.y >
        housePoint(worldState.villageIndex, worldState.interiorRole ?? 'smith').y + 70
    ) {
      this.exitHouse();
      return;
    }
    if (ui.nearestHouse >= 0) {
      this.requestEntrance(worldState.houses[ui.nearestHouse]);
      return;
    }
    if (ui.nearestChest >= 0) {
      this.context.loot.openChest(worldState.chests[ui.nearestChest]);
      return;
    }
    if (ui.nearestNPC < 0) {
      return;
    }
    const npc = worldState.villagers[ui.nearestNPC];
    this.context.economy.openShop(npc.role);
    if (npc.role === 'smith') this.context.tutorial.lessonEvent('smith_shop');
  }
}
