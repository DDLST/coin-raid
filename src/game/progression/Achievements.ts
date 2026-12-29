import { ACHIEVEMENTS } from '../Constants';

// Награды за отдельные события выдаются в момент события, остальные можно восстановить по профилю.

export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];
export type AchievementFacts = {
  bosses: boolean[];
  counters: number;
  skills: number;
  challenges: boolean;
  allTrials: boolean;
  promise: boolean;
  kills: number;
  returned: boolean;
  trained: boolean;
};
export function earnedAchievements(f: AchievementFacts): AchievementId[] {
  const facts: Partial<Record<AchievementId, boolean>> = {
    counter: f.counters > 0,
    skill: f.skills > 0,
    delivery: f.challenges,
    trials: f.allTrials,
    promise: f.promise,
    kills: f.kills >= 30,
    return: f.returned,
    training: f.trained,
  };
  return ACHIEVEMENTS.filter((a) => (a.boss >= 0 ? f.bosses[a.boss] : facts[a.id] === true)).map(
    (a) => a.id,
  );
}
