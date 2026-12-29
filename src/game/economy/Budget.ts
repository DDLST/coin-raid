import {
  ARMORS,
  ATTRIBUTE_FIRST_PRICE,
  ATTRIBUTE_PRICE_STEP,
  ATTRIBUTE_SEALS,
  BOSS_SPARKS,
  FIELD_INCOME,
  REGION_INCOME,
  SKILL_TREE,
  SKINS,
  SUPPLY_BUDGET,
  UPGRADES,
  WEAPONS,
} from '../Constants';
import type { RegionProgress } from '../persistence/SaveSchema';
import { attributeLevel, isAttribute, type Profile } from '../progression/PlayerProgression';
import { TRIAL_SPARKS, type Quest } from '../quests/TrialRules';

export type IncomeSource = 'pickup' | 'enemy' | 'chest' | 'boss';

export function remainingField(p: RegionProgress, region: number): number {
  return p.bossDead || p.rewarded ? 0 : Math.max(0, FIELD_INCOME[region] - p.income);
}

// До победы все источники делят одну сумму. Оставшаяся часть казны, в том
// числе не подобранные осколки, выдаётся ровно при первой победе.
export function credit(
  p: RegionProgress,
  region: number,
  source: IncomeSource,
  value: number,
): number {
  if (p.rewarded || (source === 'boss' && !p.bossDead) || !Number.isFinite(value) || value <= 0)
    return 0;
  const amount =
    source === 'boss'
      ? Math.max(0, REGION_INCOME[region] - p.income)
      : Math.min(remainingField(p, region), Math.floor(value));
  if (source === 'boss') p.rewarded = true;
  p.income += amount;
  return amount;
}

// Полная цена коллекции или цена уже полученных вещей (включая подарки).
export function permanentValue(p?: Profile): number {
  let cost = 0;
  for (const w of WEAPONS) if (!w.quest && (!p || p.weapons.includes(w.id))) cost += w.price;
  for (const a of ARMORS) if (!p || p.armors.includes(a.id)) cost += a.price;
  for (const s of SKINS) if (!p || p.owned.includes(s.id)) cost += s.price;
  for (const u of UPGRADES) {
    if (isAttribute(u.id)) {
      const n = p
        ? Math.min(attributeLevel(p, u.id), ATTRIBUTE_SEALS.length)
        : ATTRIBUTE_SEALS.length;
      cost += n * ATTRIBUTE_FIRST_PRICE + (n * (n - 1) * ATTRIBUTE_PRICE_STEP) / 2;
    } else {
      const n = p ? p.upgrades[u.id] : u.prices.length;
      for (let i = 0; i < n; i++) cost += u.prices[i];
    }
  }
  return cost;
}

export function supplyRemaining(p: Profile, seals: number): number {
  if (seals >= REGION_INCOME.length)
    return Math.max(0, p.coins - (permanentValue() - permanentValue(p)));
  return Math.max(0, SUPPLY_BUDGET * (seals + 1) - p.supplySpent);
}

// В старом формате учитывали только лежащие на земле осколки. Точный доход
// по каждому врагу восстановить нельзя. Сохраняем вещи и кошелёк, засчитываем
// оплаченные покупки, доплачиваем недостающую награду за пройденные земли.
export function migrateEconomy(
  p: Profile,
  progress: RegionProgress[],
  quests: Quest[][],
  training: boolean,
) {
  const invested = permanentValue(p);
  const settled = progress.reduce((sum, l, i) => sum + (l.rewarded ? REGION_INCOME[i] : 0), 0);
  const current = progress.findIndex((l) => !l.rewarded);
  let earned = settled;
  if (current !== -1 && !training) {
    const l = progress[current];
    l.income = Math.min(
      FIELD_INCOME[current],
      Math.max(l.income, l.coins, p.coins + invested - settled),
    );
    earned += l.income;
  }
  p.coins = Math.max(p.coins, earned - invested);
  const spent =
    Object.values(p.mastery).reduce((sum, rank) => sum + (rank * (rank + 1)) / 2, 0) +
    SKILL_TREE.reduce((sum, s) => sum + (p.skills.includes(s.id) ? s.points : 0), 0);
  const sparks =
    progress.filter((l) => l.rewarded).length * BOSS_SPARKS +
    quests.filter((row) => row.some((q) => q.complete)).length * TRIAL_SPARKS;
  p.skillPoints = Math.max(p.skillPoints, sparks - spent);
}
