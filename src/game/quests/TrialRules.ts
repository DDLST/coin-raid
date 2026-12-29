import { TRIAL_CONFIG } from '../Constants';

export type Quest = {
  id: 'sprint' | 'triple' | 'focus';
  name: string;
  description: string;
  progress: number;
  target: number;
  elapsed: number;
  limit: number;
  complete: boolean;
  sparksEarned: number;
  failed: boolean;
  discovered: boolean;
};
// В каждой области одно испытание. В первой, третьей и четвёртой сохранены условия уникальных наград.
export const BIOME_TRIALS = [
  ['focus', 'Тишина рощи'],
  ['sprint', 'Эхо руин'],
  ['triple', 'Серебряная луна'],
  ['focus', 'Сквозь пепел'],
  ['sprint', 'Белый вихрь'],
  ['triple', 'Гул катакомб'],
  ['sprint', 'Вслед за грозой'],
  ['focus', 'Сердце леса'],
] as const satisfies readonly (readonly [Quest['id'], string])[];

export const TRIAL_SPARKS = 2;

export function newQuests(region: number): Quest[] {
  const [id, name] = BIOME_TRIALS[region];
  const t = TRIAL_CONFIG;
  const target =
    id === 'focus'
      ? t.focusHits
      : id === 'triple'
        ? t.tripleKills
        : t.sprintTarget + region * t.sprintTargetPerRegion;
  const limit =
    id === 'focus'
      ? t.focusSeconds
      : id === 'triple'
        ? t.tripleSeconds
        : t.sprintSeconds + region * t.sprintSecondsPerRegion;
  const description = {
    focus: `Попади по врагам ${target} раз подряд за ${limit} с. Полученный урон прерывает серию.`,
    triple: `Одолей ${target} противников за ${limit} с. Отсчёт начинается с первой победы.`,
    sprint: `Собери осколки за ${limit} с. Нужно подобрать ${target} шт. с земли.`,
  }[id];
  return [
    {
      id,
      name,
      description,
      target,
      limit,
      progress: 0,
      elapsed: 0,
      complete: false,
      sparksEarned: 0,
      failed: false,
      discovered: false,
    },
  ];
}

export function advanceQuests(quests: Quest[], dt: number): void {
  for (const quest of quests) {
    if (quest.complete || quest.failed || (quest.id === 'triple' && !quest.progress)) continue;
    quest.elapsed = Math.min(quest.limit, quest.elapsed + dt);
    quest.failed = quest.elapsed >= quest.limit;
  }
}
export function questEvent(quests: Quest[], event: 'pickup' | 'kill' | 'hit' | 'hurt'): Quest[] {
  const completed: Quest[] = [];
  for (const quest of quests) {
    if (quest.complete || quest.failed) {
      continue;
    }
    if (quest.id === 'sprint' && event === 'pickup') {
      quest.progress++;
    }
    if (quest.id === 'triple' && event === 'kill') {
      quest.progress++;
    }
    if (quest.id === 'focus' && event === 'hit') {
      quest.progress++;
    }
    if (quest.id === 'focus' && event === 'hurt') {
      quest.progress = 0;
    }
    if (quest.progress >= quest.target) {
      quest.complete = true;
      completed.push(quest);
    }
  }
  return completed;
}
