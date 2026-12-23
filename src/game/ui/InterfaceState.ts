import Phaser from 'phaser';
import { type GameState } from '../core/GameStateSystem';
import { type AchievementId } from '../progression/Achievements';
import { type Loot } from '../quests/LootRollRules';
import type { MasteryId } from '../progression/PlayerProgression';
import { type Point } from '../world/Navigation';

/** Режим игры, выбор окон, ввод, магазины и уведомления. */
export type ShopTab = 'weapons' | 'armors' | 'upgrades' | 'skins' | 'supplies' | 'growth';
export type MenuTab = 'overview' | 'equipment' | 'skills' | 'quests' | 'achievements' | 'settings';
export class InterfaceState {
  keys!: Record<string, Phaser.Input.Keyboard.Key>;
  listeners!: AbortController;
  nearestNPC = -1;
  nearestHouse = -1;
  confirmReturn: GameState = 'playing';
  pendingAchievement: AchievementId | null = null;
  achievementLeft = 0;
  achievementPage = 0;
  mouse: Point | null = null;
  mouseHeld = false;
  hudLeft = 0;
  toastTimeout = 0;
  checkpointBannerLeft = 0;
  nearestChest = -1;
  shopTab: ShopTab = 'weapons';
  shopPage = 0;
  branch: MasteryId = 'power';
  skillView: 'tree' | 'moves' = 'tree';
  menuTab: MenuTab = 'overview';
  menuReturn: GameState = 'playing';
  equipmentTab: 'weapons' | 'armors' | 'skins' = 'weapons';
  equipmentPage = 0;
  guideWanted = false;
  briefingPage = 0;
  loot: Loot | null = null;
  lootLeft = 0;
  bossDigit = -1;
  bossDigitLeft = 0;

  resetSession(): void {
    const { keys, listeners, guideWanted } = this;
    Object.assign(this, new InterfaceState());
    this.keys = keys;
    this.listeners = listeners;
    this.guideWanted = guideWanted;
  }
}
