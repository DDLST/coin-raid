import { type Role } from '../story/StoryProgress';
import {
  ARMORS,
  ATTRIBUTE_SHOP_HINT,
  ATTRIBUTE_SEALS,
  COMBAT_CONFIG,
  HOUSE_NAMES,
  PICKUP_RADIUS,
  PLAYER_CONFIG,
  PLAYER_RADIUS,
  REGION_INCOME,
  REGIONS,
  SKINS,
  SUPPLIES,
  SUPPLY_CONFIG,
  TUTORIAL_CONFIG,
  ULTIMATE_MAX,
  UPGRADES,
  WEAPONS,
  WORLD_HEIGHT,
} from '../Constants';
import { stats } from '../combat/CombatRules';
import { type GameScene } from '../GameScene';
import {
  attributeLevel,
  attributePrice,
  isAttribute,
  itemUnlock,
  purchase,
  weaponFor,
} from '../progression/PlayerProgression';
import { armorArt } from '../rendering/GroveArt';
import { weaponTexture } from '../rendering/WeaponAnimation';
import { credit, remainingField, supplyRemaining, type IncomeSource } from './Budget';
import { type ShopTab } from '../ui/InterfaceState';
import { pageCount, pageRange } from '../ui/Pagination';
import { residentDialogue, villageStock, villageTradition } from '../village/Residents';
import { freePoint, type Point } from '../world/Navigation';
import { regionStart } from '../world/WorldLayout';

function armorDescription(item: { speed: number; regen: number }): string {
  const percent = (n: number) => (n > 1 ? '+' : '−') + Math.round(Math.abs(n - 1) * 100) + '%';
  if (item.speed === 1 && item.regen === 1) return 'Лёгкий плащ без штрафов';
  if (item.speed === item.regen) return 'Бег и восстановление ' + percent(item.speed);
  return [
    item.speed !== 1 ? 'Бег ' + percent(item.speed) : '',
    item.regen !== 1 ? 'Восстановление ' + percent(item.regen) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Сбор осколков, кошелёк, ассортимент, покупки и экипировка. */
export class EconomySystem {
  constructor(private readonly context: GameScene) {}
  spawnCoin(index: number, near = false, point?: Point): void {
    const { worldState } = this.context;
    let pos = point ?? this.context.world.freePosition(index, PLAYER_RADIUS, 50);
    if (near) {
      const at = { x: regionStart(index) + 260, y: WORLD_HEIGHT / 2 };
      if (
        freePoint(at, 30, worldState.terrainByRegion[index], this.context.world.regionBounds(index))
      ) {
        pos = at;
      }
    }
    worldState.coins.push({
      region: index,
      sprite: this.context.add.image(pos.x, pos.y, 'soul').setDisplaySize(45, 45).setDepth(9),
      value: 1,
      phase: Math.random() * 6.28,
    });
  }
  grantCoins(
    value: number,
    index: number,
    source: IncomeSource = 'pickup',
    credited = true,
  ): number {
    const { hero, worldState, journey, visuals } = this.context;
    const p = journey.progress[index];
    const countsForGoal = source === 'pickup' || source === 'enemy';
    const paid = worldState.area === 'biome' ? credit(p, index, source, value) : 0;
    if (paid && source !== 'boss' && !remainingField(p, index)) {
      this.context.menu.toast(
        `Сбор завершён. На земле осталась сила для оружия. Победи хранителя и получи ещё ${REGION_INCOME[index] - p.income} ◈.`,
      );
    }
    journey.profile.coins += paid;
    // Выплаты из сундука и за противников, побеждённых одной стихией, не дают очков.
    if (credited && worldState.area === 'biome' && source !== 'chest')
      journey.score += value * COMBAT_CONFIG.pickupScoreMultiplier;
    hero.ultimate = Math.min(
      ULTIMATE_MAX,
      hero.ultimate + Math.min(COMBAT_CONFIG.maxPickupCharge, value * COMBAT_CONFIG.pickupCharge),
    );
    if (
      countsForGoal &&
      index === worldState.regionIndex &&
      (worldState.area === 'biome' || worldState.area === 'tutorial')
    ) {
      p.coins += value;
    }
    if (
      !hero.armed &&
      p.coins >=
        (worldState.area === 'tutorial'
          ? TUTORIAL_CONFIG.weaponCoins
          : REGIONS[worldState.regionIndex].awaken)
    ) {
      hero.armed = true;
      journey.profile.blade = true;
      this.context.telemetry.record('weapon_restored', { weapon_id: journey.profile.weapon });
      this.context.effects.particles(
        visuals.player.x,
        visuals.player.y,
        24,
        weaponFor(journey.profile).color,
      );
      this.context.audio.play('checkpoint');
      this.context.menu.toast(`СИЛА ВОССТАНОВЛЕНА · ${weaponFor(journey.profile).name}. Сражайся!`);
    }
    // Проверяем печать после всех наград в конце боя или кадра.
    this.context.hud.updateHUD();
    return paid;
  }
  collectCoins(): void {
    const { worldState, journey, visuals } = this.context;
    for (const c of [...worldState.coins]) {
      if (
        c.region !== worldState.regionIndex ||
        Math.hypot(c.sprite.x - visuals.player.x, c.sprite.y - visuals.player.y) >
          PICKUP_RADIUS + journey.profile.upgrades.magnet * PLAYER_CONFIG.magnetUpgradeRadius
      ) {
        continue;
      }
      const x = c.sprite.x;
      const y = c.sprite.y;
      c.sprite.destroy();
      worldState.coins.splice(worldState.coins.indexOf(c), 1);
      this.grantCoins(c.value, c.region);
      this.context.quests.onQuestEvent('pickup');
      this.context.audio.play('pickup');
      this.context.effects.particles(x, y, 6, 0xbef5ee);
      this.context.tutorial.lessonEvent('pickup');
      if (
        worldState.area === 'biome' &&
        this.context.flow.state === 'playing' &&
        !journey.progress[c.region].cleared &&
        (journey.progress[c.region].coins < REGIONS[c.region].coins ||
          remainingField(journey.progress[c.region], c.region) > 0 ||
          journey.quests[c.region].some((q) => q.id === 'sprint' && !q.complete))
      ) {
        this.spawnCoin(c.region);
      }
    }
  }
  budgetText(detail = false): string {
    const { worldState, journey } = this.context;
    const index = worldState.regionIndex;
    const p = journey.progress[index];
    if (this.context.tutorial.trainingArea()) return 'Учебные осколки не попадают в кошелёк';
    if (p.rewarded) return 'Казна этой земли собрана. Повторный вход её не пополняет.';
    return (
      `Земля ${index + 1} · осталось ${REGION_INCOME[index] - p.income} ◈, из них до победы ${remainingField(p, index)} ◈` +
      (detail ? '. Хранитель отдаст весь остаток. Повторный вход не пополняет казну.' : '')
    );
  }
  openShop(role: Role): void {
    const { worldState, ui } = this.context;
    if (!this.context.flow.playing) {
      return;
    }
    ui.shopTab =
      role === 'smith'
        ? 'weapons'
        : role === 'armorer'
          ? 'armors'
          : role === 'healer'
            ? 'supplies'
            : 'upgrades';
    this.context.flow.transitionTo('shop');
    this.context.controls.resetInput();
    this.context.element('interaction').hidden = true;
    this.context.menu.syncGuide();
    this.context.element('shop-overlay').hidden = false;
    ui.shopPage = 0;
    const npc = residentDialogue(worldState.villageIndex, role);
    this.context.element('shop-eyebrow').textContent = HOUSE_NAMES[role];
    this.context.element('shop-title').textContent = `${npc.job} ${npc.name}`;
    for (const tab of ['weapons', 'armors', 'supplies', 'upgrades', 'skins', 'growth']) {
      this.context.element(`tab-${tab}`).hidden =
        role === 'smith'
          ? tab !== 'weapons'
          : role === 'armorer'
            ? tab !== 'armors'
            : role === 'healer'
              ? !['supplies', 'growth'].includes(tab)
              : !['upgrades', 'skins'].includes(tab);
    }
    this.context.element('shop-message').textContent =
      role === 'healer' || role === 'trader'
        ? ATTRIBUTE_SHOP_HINT
        : 'Покупки сохраняются после смерти. У лекаря и странника можно постоянно повышать HP и выносливость.';
    if (role === 'armorer')
      this.context.element('shop-message').textContent =
        'Сравни защиту от ударов и магии. Купленный доспех можно сменить во «Вещах».';
    if (role === 'smith') {
      this.context.element('shop-message').textContent = villageTradition(worldState.villageIndex);
    }
    this.renderShop();
  }
  renderShop(): void {
    const { worldState, journey, ui } = this.context;
    const items =
      ui.shopTab === 'skins'
        ? SKINS
        : ui.shopTab === 'weapons'
          ? WEAPONS.filter((w) => !w.quest && villageStock(worldState.villageIndex).includes(w.id))
          : ui.shopTab === 'armors'
            ? ARMORS
            : ui.shopTab === 'supplies'
              ? SUPPLIES
              : ui.shopTab === 'growth'
                ? UPGRADES.filter((u) => isAttribute(u.id))
                : UPGRADES;
    const pages = pageCount(items.length);
    ui.shopPage = Math.min(pages - 1, Math.max(0, ui.shopPage));
    this.context.element('shop-wallet').textContent = `◈ ${journey.profile.coins}`;
    const seals = this.context.seals();
    const supplies = supplyRemaining(journey.profile, seals);
    this.context.element('shop-budget').textContent =
      ui.shopTab === 'supplies'
        ? `Лимит на лечение и зелья · осталось ${supplies} ◈${seals < REGIONS.length - 1 ? ' · растёт за печати' : ''}`
        : `Печати ${seals}/${REGIONS.length} · ${this.budgetText()}`;
    this.context.element('shop-page').parentElement!.hidden = pages === 1;
    this.context.element('shop-page').textContent = `${ui.shopPage + 1} / ${pages}`;
    this.context.element<HTMLButtonElement>('shop-prev').disabled = ui.shopPage === 0;
    this.context.element<HTMLButtonElement>('shop-next').disabled = ui.shopPage === pages - 1;
    for (const tab of ['skins', 'weapons', 'armors', 'upgrades', 'supplies', 'growth']) {
      this.context.element(`tab-${tab}`).classList.toggle('selected', tab === ui.shopTab);
    }
    this.context.element('storage-status').textContent = !this.context.saves.canPersist
      ? this.context.saves.notice
      : journey.storageAvailable
        ? 'Покупки сохранятся, когда закроешь магазин.'
        : 'Проверь статус записи в меню.';
    this.context.element('shop-items').classList.toggle('growth-items', ui.shopTab === 'growth');
    this.context.element('shop-items').innerHTML = this.itemCards(ui.shopTab, ui.shopPage, true);
  }
  itemCards(tab: ShopTab, page: number, shop: boolean): string {
    const { worldState, journey } = this.context;
    const cards: string[] = [];
    const p = journey.profile;
    if (tab === 'supplies') {
      const left = supplyRemaining(p, this.context.seals());
      const fullHP = this.context.hero.hp >= stats(p).maxHP;
      const fullFlasks = this.context.hero.flasks >= stats(p).flasks;
      return SUPPLIES.slice(...pageRange(page))
        .map((i) => {
          const full =
            i.id === 'field-potion'
              ? p.potions >= SUPPLY_CONFIG.potionLimit
              : i.id === 'heal-service'
                ? fullHP
                : i.id === 'refill'
                  ? fullFlasks
                  : fullHP && fullFlasks;
          const label = full
            ? 'Полный запас'
            : left < i.price
              ? 'Лимит'
              : p.coins < i.price
                ? 'Нужно'
                : 'Купить';
          return `<article class="shop-card"><span class="upgrade-icon">${i.icon}</span><h3>${i.name}</h3><p>${i.description}</p><button data-item="${i.id}" ${full || left < i.price || p.coins < i.price ? 'disabled' : ''}>${label} · ${i.price} ◈</button></article>`;
        })
        .join('');
    }
    if (tab === 'upgrades' || tab === 'growth') {
      for (const u of (tab === 'growth'
        ? UPGRADES.filter((u) => isAttribute(u.id))
        : UPGRADES
      ).slice(...pageRange(page))) {
        const repeat = isAttribute(u.id);
        const rank = repeat ? attributeLevel(p, u.id) : p.upgrades[u.id];
        const limit = repeat ? ATTRIBUTE_SEALS.length : u.prices.length;
        const max = rank >= limit;
        const price = repeat ? attributePrice(p, u.id) : u.prices[rank];
        const gate = itemUnlock(u.id, rank);
        const locked = this.context.seals() < gate;
        cards.push(
          `<article class="shop-card"><span class="upgrade-icon">${u.icon}</span><h3>${u.name}</h3><p>${u.description}<br>${rank} / ${limit}</p><button data-item="${u.id}" ${max || locked || p.coins < price ? 'disabled' : ''}>${max ? 'Максимум' : locked ? `Печати ${this.context.seals()}/${gate} · ${price} ◈` : `${p.coins < price ? 'Нужно' : 'Купить'} ${price} ◈`}</button></article>`,
        );
      }
    } else {
      const items =
        tab === 'skins'
          ? SKINS
          : tab === 'weapons'
            ? shop
              ? WEAPONS.filter(
                  (w) => !w.quest && villageStock(worldState.villageIndex).includes(w.id),
                )
              : WEAPONS
            : ARMORS;
      for (const item of items.slice(...pageRange(page))) {
        const owned =
          tab === 'skins'
            ? p.owned.includes(item.id)
            : tab === 'weapons'
              ? p.weapons.some((id) => id === item.id)
              : p.armors.some((id) => id === item.id);
        const gate = itemUnlock(item.id);
        const locked = shop && !owned && this.context.seals() < gate;
        const selected =
          (tab === 'skins' ? p.skin : tab === 'weapons' ? p.weapon : p.armor) === item.id;
        const info =
          'reduction' in item
            ? armorDescription(item)
            : 'description' in item
              ? item.description
              : 'Облик героя';
        const itemStats =
          'reach' in item
            ? `<div class="item-stats"><span><b>${Math.round(stats({ ...p, weapon: item.id }).damage)}</b>Урон</span><span><b>${item.reach}</b>Дальность</span><span><b>${item.cost}</b>Расход</span></div>`
            : 'reduction' in item
              ? `<div class="item-stats"><span><b>${Math.round(item.reduction * 100)}%</b>Удары</span><span><b>${Math.round(item.ward * 100)}%</b>Магия</span><span><b>+${item.stamina}</b>Силы</span></div>`
              : '';
        const status = selected
          ? 'Надето'
          : owned
            ? 'В коллекции'
            : locked
              ? 'Закрыто печатью'
              : 'quest' in item && item.quest
                ? 'Испытание'
                : 'В продаже';
        const picture =
          'reduction' in item
            ? `<img src="${armorArt[item.id]}" alt="">`
            : tab === 'skins'
              ? `<img src="${this.context.textures.getBase64(item.id)}" alt="">`
              : tab === 'weapons'
                ? `<img src="${this.context.textures.getBase64(`held-${item.id}`)}" alt="">`
                : `<span class="upgrade-icon">${'icon' in item ? item.icon : '◇'}</span>`;
        cards.push(
          `<article data-stock="${tab}" data-gear="${item.id}" class="shop-card item-card ${selected ? 'equipped' : ''}"><div class="item-preview">${picture}<small>${status}</small></div><h3>${item.name}</h3><p>${info}</p>${itemStats}<button ${shop ? 'data-item' : 'data-equip'}="${item.id}" ${selected || (!shop && !owned) || locked || (shop && !owned && p.coins < item.price) ? 'disabled' : ''}>${selected ? 'Выбрано' : owned ? 'Надеть' : locked ? `Печати ${this.context.seals()}/${gate} · ${item.price} ◈` : shop ? `${p.coins < item.price ? 'Нужно' : 'Купить'} · ${item.price} ◈` : 'quest' in item && item.quest ? 'За испытание' : 'В деревне'}</button></article>`,
        );
      }
    }
    return cards.join('');
  }
  applyEquipment(before: ReturnType<typeof stats>): void {
    const { hero, journey, visuals } = this.context;
    const after = stats(journey.profile);
    hero.hp = Math.min(after.maxHP, hero.hp + Math.max(0, after.maxHP - before.maxHP));
    hero.stamina = Math.min(
      after.maxStamina,
      hero.stamina + Math.max(0, after.maxStamina - before.maxStamina),
    );
    hero.flasks = Math.min(after.flasks, hero.flasks + Math.max(0, after.flasks - before.flasks));
    visuals.player.setTexture(journey.profile.skin);
    hero.attackTime = -1;
    visuals.sword.setTexture(weaponTexture(journey.profile.weapon));
    this.context.actors.drawActors();
  }
  equip(id: string): void {
    const { journey } = this.context;
    const p = journey.profile;
    const before = stats(p);
    const weapon = WEAPONS.find((w) => w.id === id);
    const armor = ARMORS.find((a) => a.id === id);
    if (weapon && p.weapons.includes(weapon.id)) {
      p.weapon = weapon.id;
    } else if (armor && p.armors.includes(armor.id)) {
      p.armor = armor.id;
    } else if (p.owned.includes(id)) {
      p.skin = id;
    } else {
      return;
    }
    journey.dirty = true;
    this.applyEquipment(before);
    this.context.menu.renderEquipment();
    this.context.hud.updateHUD();
  }
  buyItem(id: string): string {
    const { hero, worldState, journey } = this.context;
    const item = SUPPLIES.find((i) => i.id === id);
    if (!item) {
      const weapon = WEAPONS.find((w) => w.id === id);
      if (
        weapon &&
        !journey.profile.weapons.includes(weapon.id) &&
        !villageStock(worldState.villageIndex).includes(weapon.id)
      ) {
        return 'В этой деревне такое оружие не куют. Оружие появится по мере продвижения.';
      }
      const wallet = journey.profile.coins;
      const result = purchase(journey.profile, id, this.context.seals());
      if (journey.profile.coins < wallet) {
        this.context.telemetry.record('upgrade_selected', { item_id: id, source: 'shop' });
      }
      return result;
    }
    if (id === 'field-potion' && journey.profile.potions >= SUPPLY_CONFIG.potionLimit) {
      return `В сумке уже ${SUPPLY_CONFIG.potionLimit} зелий.`;
    }
    if (id === 'heal-service' && hero.hp >= stats(journey.profile).maxHP) {
      return 'Здоровье уже полное.';
    }
    if (id === 'refill' && hero.flasks >= stats(journey.profile).flasks) {
      return 'Все фляги наполнены.';
    }
    if (
      id === 'rest-service' &&
      hero.hp >= stats(journey.profile).maxHP &&
      hero.flasks >= stats(journey.profile).flasks
    ) {
      return 'Ты уже готов к пути.';
    }
    if (supplyRemaining(journey.profile, this.context.seals()) < item.price) {
      return this.context.seals() < REGIONS.length - 1
        ? 'Лимит на лечение исчерпан. Победи следующего хранителя.'
        : 'Оставшиеся осколки отложены на снаряжение и улучшения.';
    }
    if (journey.profile.coins < item.price) {
      return 'Не хватает осколков.';
    }
    journey.profile.coins -= item.price;
    journey.profile.supplySpent += item.price;
    if (id === 'field-potion') {
      journey.profile.potions++;
      return `Зелье в сумке: ${journey.profile.potions}. V - выпить в бою.`;
    }
    if (id === 'heal-service') {
      hero.hp = Math.min(stats(journey.profile).maxHP, hero.hp + SUPPLY_CONFIG.bandageHeal);
    } else if (id === 'refill') {
      hero.flasks++;
    } else {
      hero.hp = stats(journey.profile).maxHP;
      hero.flasks = stats(journey.profile).flasks;
    }
    this.context.audio.play('heal');
    return `${item.name}: готово.`;
  }
}
