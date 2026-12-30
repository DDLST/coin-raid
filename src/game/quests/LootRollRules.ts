import { ARMORS, ATTRIBUTE_SEALS, LOOT_CONFIG, SKINS, UPGRADES, WEAPONS } from '../Constants';
import {
  attributeLevel,
  isAttribute,
  itemUnlock,
  type Profile,
} from '../progression/PlayerProgression';

export type Loot = {
  kind: 'empty' | 'souls' | 'heal' | 'item';
  name: string;
  icon: string;
  value: number;
  item?: string;
  color: string;
};

function upgradePool(p: Profile, region: number) {
  return [
    ...SKINS.filter((s) => !p.owned.includes(s.id) && region >= itemUnlock(s.id)).map((s) => ({
      id: s.id,
      name: s.name,
      icon: '♧',
      group: 'Облик',
    })),
    ...UPGRADES.filter((u) => {
      const attr = isAttribute(u.id);
      const rank = attr ? attributeLevel(p, u.id) : p.upgrades[u.id];
      return (
        rank < (attr ? ATTRIBUTE_SEALS.length : u.prices.length) && region >= itemUnlock(u.id, rank)
      );
    }).map((u) => ({ id: u.id, name: u.name, icon: u.icon, group: 'Улучшение' })),
  ];
}

function equipmentPool(p: Profile, region: number) {
  return [
    ...WEAPONS.filter(
      (w) => !w.quest && !p.weapons.includes(w.id) && region >= itemUnlock(w.id),
    ).map((w) => ({ id: w.id, name: w.name, icon: w.icon, group: 'Оружие' })),
    ...ARMORS.filter((a) => !p.armors.includes(a.id) && region >= itemUnlock(a.id)).map((a) => ({
      id: a.id,
      name: a.name,
      icon: a.icon,
      group: 'Броня',
    })),
  ];
}

// Пустая категория даёт осколки по тем же правилам, что и при самом розыгрыше.
export function lootOdds(p: Profile, region: number, remaining: number | null): string {
  if (remaining === null) return 'Учебный сундук. Награды не выдаются.';
  const weights = LOOT_CONFIG.weights;
  const label = (pool: { group: string }[]) =>
    [...new Set(pool.map((item) => item.group))].join('/');
  const upgrade = label(upgradePool(p, region));
  const equipment = label(equipmentPool(p, region));
  const souls =
    weights.souls + (upgrade ? 0 : weights.upgrade) + (equipment ? 0 : weights.equipment);
  const rows: [string, number][] = [
    ['Пусто', weights.empty],
    [remaining > 0 ? 'Осколки' : 'Заряд силы', souls],
    ['Лечение', weights.heal],
    [upgrade, weights.upgrade],
    [equipment, weights.equipment],
  ];
  return rows
    .filter(([name, weight]) => name && weight > 0)
    .map(([name, weight]) => `${name}\u00a0${Math.round((weight / total) * 10000) / 100}%`)
    .join(' · ');
}

const total = Object.values(LOOT_CONFIG.weights).reduce((sum, weight) => sum + weight, 0);

export function rollLoot(p: Profile, region: number, random = Math.random): Loot {
  const weights = LOOT_CONFIG.weights;
  const n = random() * total;
  const emptyEnd = weights.empty;
  const soulsEnd = emptyEnd + weights.souls;
  const healEnd = soulsEnd + weights.heal;
  const upgradeEnd = healEnd + weights.upgrade;
  if (n < emptyEnd) {
    return {
      kind: 'empty',
      name: 'Только древняя пыль',
      icon: '∅',
      value: 0,
      color: '#acb9b7',
    };
  }
  if (n < soulsEnd) {
    return {
      kind: 'souls',
      name: `${LOOT_CONFIG.soulsBase + region * LOOT_CONFIG.soulsPerRegion} осколков души`,
      icon: '◈',
      value: LOOT_CONFIG.soulsBase + region * LOOT_CONFIG.soulsPerRegion,
      color: '#a7eef2',
    };
  }
  if (n < healEnd) {
    return {
      kind: 'heal',
      name: 'Полное лечение и заряд фляги',
      icon: '✚',
      value: 1,
      color: '#b3d99c',
    };
  }
  const candidates = n < upgradeEnd ? upgradePool(p, region) : equipmentPool(p, region);
  if (!candidates.length) {
    return {
      kind: 'souls',
      name: `${LOOT_CONFIG.fallbackSouls} осколков души`,
      icon: '◈',
      value: LOOT_CONFIG.fallbackSouls,
      color: '#e4c88c',
    };
  }
  const item =
    candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
  return {
    kind: 'item',
    name: item.name,
    item: item.id,
    icon: item.icon,
    value: 0,
    color: n < upgradeEnd ? '#bac8f4' : '#e8c18f',
  };
}
