import { ARMORS, INTERACT_DISTANCE, SKINS, UI_CONFIG, UPGRADES, WEAPONS } from '../Constants';
import { remainingField } from '../economy/Budget';
import { stats } from '../combat/CombatRules';
import { type GameScene } from '../GameScene';
import { type SavedChest } from '../persistence/SaveSchema';
import { isAttribute } from '../progression/PlayerProgression';
import { type Chest } from '../world/WorldState';
import { lootOdds, rollLoot } from './LootRollRules';
import { armorArt } from '../rendering/GroveArt';
import { newQuests } from './TrialRules';

/** Сундуки, выбор награды и её однократное начисление. */
export class LootSystem {
  constructor(private readonly context: GameScene) {}

  resetAttemptRewards(index: number): void {
    const { journey } = this.context;
    journey.quests[index] = newQuests(index).map(
      (q) => journey.quests[index].find((old) => old.id === q.id && old.complete) ?? q,
    );
  }

  spawnChest(data: SavedChest): void {
    const { worldState } = this.context;
    if (worldState.chests.some((c) => c.region === data.region && c.quest === data.quest)) {
      return;
    }
    const sprite = this.context.add
      .image(data.x, data.y, data.opened ? 'chest-open' : 'chest')
      .setDisplaySize(69, 69)
      .setDepth(18 + data.y * 0.01);
    if (data.opened) {
      sprite.setAlpha(0.55);
    }
    worldState.chests.push({ ...data, sprite });
  }

  openChest(chest: Chest): void {
    const { worldState, journey, ui, visuals } = this.context;
    if (
      chest.opened ||
      Math.hypot(chest.x - visuals.player.x, chest.y - visuals.player.y) > INTERACT_DISTANCE
    ) {
      return;
    }
    chest.opened = true;
    chest.sprite.setTexture('chest-open').setAlpha(0.55);
    this.context.flow.transitionTo('loot');
    this.context.controls.resetInput();
    this.context.element('interaction').hidden = true;
    const training = chest.quest === 'training';
    const remaining = training
      ? null
      : remainingField(journey.progress[chest.region], chest.region);
    const roll = () => {
      const item = rollLoot(journey.profile, worldState.regionIndex);
      if (item.kind === 'souls' && remaining !== null) {
        item.value = Math.min(item.value, remaining);
        item.name = item.value ? `Осколки души · ${item.value} ◈` : 'Казна собрана · заряд силы';
      }
      return item;
    };
    ui.loot = roll();
    ui.lootLeft = UI_CONFIG.lootDuration;
    const overlay = this.context.element('loot-overlay');
    overlay.hidden = false;
    overlay.querySelector('.eyebrow')!.textContent = training ? 'ОБУЧЕНИЕ' : 'НАГРАДА ЗА ИСПЫТАНИЕ';
    this.context.element('loot-odds').textContent = lootOdds(
      journey.profile,
      worldState.regionIndex,
      remaining,
    );
    this.context.element('loot-result').textContent = 'Эхо выбирает награду…';
    this.context.element('loot-skip').hidden = false;
    const close = this.context.element<HTMLButtonElement>('loot-close');
    close.textContent = training ? 'Вернуться к уроку' : 'Забрать и вернуться';
    close.hidden = true;
    close.disabled = true;
    const entries = Array.from({ length: UI_CONFIG.lootEntries }, (_, i) =>
      i === UI_CONFIG.lootWinner ? ui.loot! : roll(),
    );
    const track = this.context.element('roll-track');
    track.style.transition = 'none';
    // Указатель остаётся над выигравшей карточкой даже после поворота телефона.
    const width = overlay.querySelector('.roulette')?.clientWidth ?? UI_CONFIG.lootFallbackWidth;
    track.style.left = '50%';
    track.style.transform = `translateX(-${width / 2}px)`;
    track.innerHTML = entries
      .map(
        (item) =>
          `<div class="roll-cell" style="color:${item.color}"><b>${item.item && Object.hasOwn(armorArt, item.item) ? `<img src="${armorArt[item.item as keyof typeof armorArt]}" alt="">` : item.icon}</b><span>${item.name}</span></div>`,
      )
      .join('');
    void track.offsetWidth;
    track.style.transition = UI_CONFIG.lootTransition;
    track.style.transform = `translateX(-${UI_CONFIG.lootWinner * UI_CONFIG.lootCellWidth + UI_CONFIG.lootCellCenter}px)`;
    this.context.audio.play('loot');
  }

  applyLoot(skipped = false): void {
    const { hero, worldState, journey, ui } = this.context;
    const loot = ui.loot;
    if (!loot) {
      return;
    }
    ui.loot = null;
    if (skipped) this.context.element('roll-track').style.transition = 'none';
    this.context.element('loot-skip').hidden = true;
    const close = this.context.element<HTMLButtonElement>('loot-close');
    close.hidden = false;
    // Двойное касание «Пропустить» не должно тут же закрыть результат.
    ui.lootLeft = skipped ? 0.22 : 0;
    close.disabled = skipped;
    const before = stats(journey.profile);
    if (worldState.area === 'tutorial') {
      this.context.element('loot-result').textContent =
        `Учебный розыгрыш · ${loot.name}. Вещи и осколки выдаются в землях.`;
      return;
    }
    if (loot.kind === 'souls') {
      this.context.economy.grantCoins(loot.value || 1, worldState.regionIndex, 'chest');
    } else if (loot.kind === 'heal') {
      hero.hp = stats(journey.profile).maxHP;
      hero.flasks = Math.min(stats(journey.profile).flasks, hero.flasks + 1);
    } else if (loot.kind === 'item' && loot.item) {
      const skin = SKINS.find((s) => s.id === loot.item);
      const weapon = WEAPONS.find((w) => w.id === loot.item);
      const armor = ARMORS.find((a) => a.id === loot.item);
      const upgrade = UPGRADES.find((u) => u.id === loot.item);
      if (skin && !journey.profile.owned.includes(skin.id)) {
        journey.profile.owned.push(skin.id);
      } else if (weapon && !journey.profile.weapons.includes(weapon.id)) {
        journey.profile.weapons.push(weapon.id);
      } else if (armor && !journey.profile.armors.includes(armor.id)) {
        journey.profile.armors.push(armor.id);
      } else if (upgrade && isAttribute(upgrade.id)) {
        if (upgrade.id === 'vitality') {
          journey.profile.healthLevel++;
        } else {
          journey.profile.enduranceLevel++;
        }
      } else if (upgrade) {
        journey.profile.upgrades[upgrade.id] = Math.min(
          upgrade.prices.length,
          journey.profile.upgrades[upgrade.id] + 1,
        );
      }
    }
    this.context.economy.applyEquipment(before);
    this.context.element('loot-result').textContent =
      loot.kind === 'empty'
        ? 'Сундук пуст. Следующее эхо может быть щедрее.'
        : `Получено: ${loot.name}`;
    this.context.element('loot-result').style.color = loot.color;
    this.context.audio.play(loot.kind === 'empty' ? 'empty' : 'loot');
    this.context.hud.updateHUD();
  }

  updateLoot(dt: number): void {
    const { ui } = this.context;
    if (ui.lootLeft <= 0) return;
    ui.lootLeft = Math.max(0, ui.lootLeft - dt);
    if (ui.lootLeft === 0) {
      if (ui.loot) this.applyLoot();
      else this.context.element<HTMLButtonElement>('loot-close').disabled = false;
    }
  }
}
