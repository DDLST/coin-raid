import type { ArmorId, MasteryId } from '../progression/PlayerProgression';
import travel from '../../assets/grove/travel.webp';
import ranger from '../../assets/grove/ranger.webp';
import iron from '../../assets/grove/iron.webp';
import robe from '../../assets/grove/robe.webp';
import power from '../../assets/grove/power.webp';
import speed from '../../assets/grove/speed.webp';
import defense from '../../assets/grove/defense.webp';
import stamina from '../../assets/grove/stamina.webp';

export const armorArt = { travel, ranger, iron, robe } satisfies Record<ArmorId, string>;
export const branchArt = { power, speed, defense, stamina } satisfies Record<MasteryId, string>;
