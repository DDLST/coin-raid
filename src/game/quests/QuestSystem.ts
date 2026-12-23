import { REGIONS, WEAPONS } from '../Constants';
import { stats } from '../combat/CombatRules';
import { type GameScene } from '../GameScene';
import { type WeaponId } from '../progression/PlayerProgression';
import { questEvent, type Quest } from './TrialRules';

const LEGACY_KEY = 'raid-coin-challenge-weapons-v1';
const UNIQUE = ['dawnblade', 'runicstaff'] as const;
function uniqueReward(region: number, id: Quest['id']): (typeof UNIQUE)[number] | undefined {
  if (region === 0 && id === 'focus') return 'dawnblade';
  if (region === 2 && id === 'triple') return 'runicstaff';
}

function rewardText(region: number, id: Quest['id']): string {
  const buff = { sprint: '+2% скорости', triple: '+3% урона', focus: '+4 HP' }[id];
  const weapon = WEAPONS.find((w) => w.id === uniqueReward(region, id));
  const relic =
    region === 3 && id === 'focus' ? ' · Пепельная печать (−18% магического урона)' : '';
  return `${buff} до конца путешествия · 1 искра · сундук${weapon ? ' · навсегда: ' + weapon.name : ''}${relic}`;
}

/** Испытания запускаются при входе в биом; награда начисляется один раз за путешествие. */
export class QuestSystem {
  private notices: { title: string; description: string; reward: boolean }[] = [];
  private left = 0;

  constructor(private readonly context: GameScene) {}

  restoreLegacyWeapons(): void {
    const owned = this.context.journey.profile.weapons;
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? '[]');
      if (Array.isArray(saved)) {
        for (const id of UNIQUE) if (saved.includes(id) && !owned.includes(id)) owned.push(id);
      }
      localStorage.setItem(LEGACY_KEY, JSON.stringify(UNIQUE.filter((id) => owned.includes(id))));
    } catch {
      // Без доступа к хранилищу награда остаётся в текущем профиле.
    }
  }

  private awardWeapon(id: WeaponId): void {
    const owned = this.context.journey.profile.weapons;
    if (!owned.includes(id)) owned.push(id);
    this.restoreLegacyWeapons();
  }

  onQuestEvent(event: 'pickup' | 'kill' | 'hit' | 'hurt'): void {
    const { worldState, journey, visuals } = this.context;
    const region = worldState.regionIndex;
    if (worldState.area !== 'biome' || journey.progress[region].cleared) return;
    for (const q of questEvent(journey.quests[region], event)) {
      const before = stats(journey.profile);
      journey.profile.challengeRanks[q.id] = Math.min(8, journey.profile.challengeRanks[q.id] + 1);
      journey.profile.skillPoints++;
      const weapon = uniqueReward(region, q.id);
      if (weapon) this.awardWeapon(weapon);
      if (region === 3 && q.id === 'focus' && !journey.profile.relics.includes('emberseal'))
        journey.profile.relics.push('emberseal');
      this.context.economy.applyEquipment(before);
      const pos = this.context.world.freeNear({
        x: visuals.player.x + 110,
        y: visuals.player.y + 14,
      });
      this.context.loot.spawnChest({ ...pos, region, quest: q.id, opened: false });
      this.context.audio.play('loot');
      this.notices.unshift({ title: q.name, description: rewardText(region, q.id), reward: true });
      this.left = 0;
      journey.dirty = true;
      this.context.achievements.syncAchievements();
    }
  }

  announceRegion(): void {
    this.clearNotice();
    const { journey, worldState } = this.context;
    if (journey.progress[worldState.regionIndex].cleared) return;
    for (const q of journey.quests[worldState.regionIndex].filter(
      (q) => !q.complete && !q.failed,
    )) {
      this.notices.push({
        title: q.name,
        description: q.description + ' Награда: ' + rewardText(worldState.regionIndex, q.id),
        reward: false,
      });
    }
  }

  clearNotice(): void {
    this.notices = [];
    this.left = 0;
    this.context.element('challenge-notice').hidden = true;
  }

  updateNotice(dt: number): void {
    const notice = this.context.element('challenge-notice');
    if (
      !this.context.flow.playing ||
      this.context.worldState.area !== 'biome' ||
      this.context.ui.checkpointBannerLeft > 0
    ) {
      notice.hidden = true;
      return;
    }
    this.left = Math.max(0, this.left - dt);
    if (this.left === 0 && this.notices.length) {
      const next = this.notices.shift()!;
      this.context.element('challenge-kicker').textContent = next.reward
        ? '✦ ИСПЫТАНИЕ ПРОЙДЕНО'
        : '◆ НОВОЕ ИСПЫТАНИЕ';
      this.context.element('challenge-title').textContent = next.title;
      this.context.element('challenge-description').textContent = next.description;
      notice.classList.toggle('reward', next.reward);
      this.left = next.reward ? 5 : 4;
    }
    notice.hidden = this.left <= 0;
  }

  renderQuests(): void {
    const { worldState, journey } = this.context;
    const region = worldState.regionIndex;
    this.context.element('quest-items').innerHTML =
      `<h3>${REGIONS[region].name}</h3><div class="challenge-grid">${journey.quests[region]
        .map((q) => {
          const chest = worldState.chests.find((c) => c.region === region && c.quest === q.id);
          const status = q.complete
            ? chest && !chest.opened
              ? 'Сундук ждёт'
              : 'Выполнено'
            : q.failed
              ? 'Время вышло'
              : q.id === 'sprint'
                ? `${Math.max(0, Math.ceil(q.limit - q.elapsed))} с`
                : 'В процессе';
          return `<article class="challenge-card ${q.complete ? 'complete' : ''}"><header><b>${{ sprint: '➶', triple: '⚔', focus: '◈' }[q.id]}</b><span>${status}</span></header><h3>${q.name}</h3><p>${q.description}</p><progress value="${q.progress}" max="${q.target}"></progress><small>${q.progress} / ${q.target}</small><footer><strong>Награда</strong><p>${rewardText(region, q.id)}</p></footer></article>`;
        })
        .join('')}</div>`;
    this.context.element('quest-retry').hidden =
      worldState.area !== 'biome' ||
      journey.progress[region].cleared ||
      !journey.quests[region].some((q) => q.id === 'sprint' && q.failed);
  }
}
