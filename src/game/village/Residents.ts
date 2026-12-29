import { PEOPLE, RESIDENT_NAMES, VILLAGE_STOCK, VILLAGE_TRADITIONS } from '../Constants';
import { type WeaponId } from '../progression/PlayerProgression';
import { type Role } from '../story/StoryProgress';

export const villageStock = (village: number): WeaponId[] => [
  ...new Set(VILLAGE_STOCK.slice(0, Math.max(1, Math.min(8, village + 2))).flat()),
];
export const VILLAGE_ROLES = PEOPLE.map((person) => person.role);
const villageRow = (village: number) =>
  Math.max(0, Math.min(RESIDENT_NAMES.length - 1, village + 1));

/** Сцене нужны только ремесло и облик. Имя открывается при разговоре. */
export function residentTexture(village: number, role: Role): string {
  const row = villageRow(village);
  const index = VILLAGE_ROLES.indexOf(role);
  const species = row === 0 ? [0, 2, 1, 6][index] : (row + [0, 1, 3, 5][index]) % 8;
  return `resident-${species}-${role}`;
}
export function residentDialogue(village: number, role: Role) {
  const index = VILLAGE_ROLES.indexOf(role);
  return { name: RESIDENT_NAMES[villageRow(village)][index], job: PEOPLE[index].job };
}
export const villageTradition = (village: number): string =>
  VILLAGE_TRADITIONS[Math.max(0, Math.min(7, village + 1))];
