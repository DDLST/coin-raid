import { GAME_CONFIG, INTERACT_DISTANCE, WORLD_HEIGHT, WORLD_WIDTH } from '../Constants';
import { type GameScene } from '../GameScene';
import { INTERIOR_ATLAS_KEY, loadInteriorArtwork } from '../rendering/ArtworkAssets';
import { houseName, resident } from './Residents';
import { type House, housePoint, interiorArt } from './VillageLayout';

/** Дома, собеседники и взаимодействия. */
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
      worldState.houses.forEach((h, i) => {
        if (h.village !== worldState.villageIndex) {
          return;
        }
        const d = Math.hypot(visuals.player.x - h.door.x, visuals.player.y - h.door.y);
        if (d < nearest) {
          nearest = d;
          ui.nearestHouse = i;
        }
      });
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
    this.context.element('interaction').hidden =
      ui.nearestNPC < 0 && ui.nearestChest < 0 && ui.nearestHouse < 0 && !leaving;
    this.context.element('interact-button').textContent = leaving
      ? 'E · Выйти на улицу'
      : ui.nearestNPC >= 0
        ? `E · ${resident(worldState.villageIndex, worldState.villagers[ui.nearestNPC].role).name}: поговорить`
        : house
          ? this.pendingEntrance?.house === house &&
            this.pendingEntrance.revision === this.context.flow.revision
            ? 'Подготовка интерьера…'
            : `E · Войти: ${houseName(worldState.villageIndex, house.role)}`
          : 'E · Открыть сундук';
    if (this.context.touch.enabled) {
      const b = this.context.element('interact-button');
      b.textContent = b.textContent?.replace(/^E · /, '') ?? '';
    }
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
          this.context.menu.toast('Интерьер не загрузился. Нажми E для повторной попытки.');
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
    }
    worldState.villagers.forEach((n) => {
      n.sprite.setVisible(false);
      n.gesture.setVisible(false);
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
    const person = resident(npc.village, npc.role);
    ui.dialogRole = npc.role;
    this.context.flow.transitionTo('dialog');
    this.context.controls.resetInput();
    this.context.element('interaction').hidden = true;
    this.context.element<HTMLImageElement>('merchant-portrait').src =
      this.context.textures.getBase64(person.texture);
    this.context.element<HTMLImageElement>('merchant-portrait').alt =
      `${person.name} · ${person.job}`;
    this.context.element('dialog-name').textContent = `${person.name} · ${person.job}`;
    this.context.element('dialog-trade').textContent =
      npc.role === 'smith'
        ? 'Оружие'
        : npc.role === 'armorer'
          ? 'Доспехи'
          : npc.role === 'healer'
            ? 'Лечение и прокачка'
            : 'Усиления и облики';
    this.context.element('dialog-overlay').hidden = false;
    this.context.menu.syncGuide();
    this.say(person.lore);
    this.context.tutorial.lessonEvent('talk');
  }
  say(text: string): void {
    const { ui } = this.context;
    ui.dialogTarget = text;
    ui.dialogTime = 0;
    this.context.element('dialog-text').textContent = '';
  }
  leaveDialog(): void {
    this.context.element('dialog-overlay').hidden = true;
    this.context.flow.transitionTo('playing');
    this.context.controls.resetInput();
    this.context.menu.syncGuide();
  }
  updateDialog(dt: number): void {
    const { ui } = this.context;
    ui.dialogTime += dt;
    this.context.element('dialog-text').textContent = ui.dialogTarget.slice(
      0,
      Math.floor(ui.dialogTime * GAME_CONFIG.dialogCharactersPerSecond),
    );
  }
}
