import { stats } from '../combat/CombatRules';
import { PLAYER_CONFIG } from '../Constants';
import type { GameScene } from '../GameScene';
import type { BlessingKind } from '../progression/PlayerProgression';

export function grantBlessing(game: GameScene, kind: BlessingKind) {
  const { journey, worldState, hero } = game;
  const region = worldState.regionIndex;
  const area = journey.progress[region];
  if (journey.profile.blessing || !area || area.cleared || area.bossDead) return;
  journey.profile.blessing = { region, kind };
  const limits = stats(journey.profile);
  if (kind === 'health') hero.hp = Math.min(limits.maxHP, hero.hp + PLAYER_CONFIG.blessingGain);
  else hero.stamina = Math.min(limits.maxStamina, hero.stamina + PLAYER_CONFIG.blessingGain);
  journey.dirty = true;
}

export function expireBlessing(game: GameScene, region: number) {
  const { journey, hero } = game;
  if (journey.profile.blessing?.region !== region) return;
  delete journey.profile.blessing;
  const limits = stats(journey.profile);
  hero.hp = Math.min(hero.hp, limits.maxHP);
  hero.stamina = Math.min(hero.stamina, limits.maxStamina);
}
