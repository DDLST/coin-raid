import { localKey } from '../core/Platform';
import { REGIONS, WEAPONS, TUTORIAL_CONFIG } from '../Constants';
import { stats } from '../combat/CombatRules';
import { type GameScene } from '../GameScene';
import { type WeaponId } from '../progression/PlayerProgression';
import { branchArt } from '../rendering/GroveArt';
import { questEvent, TRIAL_SPARKS, type Quest } from './TrialRules';

const LEGACY_KEY = localKey('raid-coin-challenge-weapons-v1');
const UNIQUE = ['dawnblade', 'runicstaff'] as const;
function uniqueReward(region: number, id: Quest['id']): (typeof UNIQUE)[number] | undefined {
  if (region === 0 && id === 'focus') return 'dawnblade';
  if (region === 2 && id === 'triple') return 'runicstaff';
}

function rewardText(region: number, q: Quest): string {
  const id = q.id;
  const sparks = q.complete ? q.sparksEarned : TRIAL_SPARKS;
  const buff = { sprint: '+2% скорости', triple: '+3% урона', focus: '+4 HP' }[id];
  const weapon = WEAPONS.find((w) => w.id === uniqueReward(region, id));
  const relic =
    region === 3 && id === 'focus' ? ' · Пепельная печать (−18% магического урона)' : '';
  return `${buff} до конца путешествия · ${sparks} ${sparks === 1 ? 'искра' : 'искры'}${weapon ? ' · навсегда: ' + weapon.name : ''}${relic}`;
}

/** Испытания запускаются при входе в биом; награда начисляется один раз за путешествие. */
export class QuestSystem {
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
      q.sparksEarned = TRIAL_SPARKS;
      journey.profile.skillPoints += q.sparksEarned;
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
      this.updateTracker();
      journey.dirty = true;
      this.context.achievements.syncAchievements();
    }
  }

  private previous: Quest | 'practice' | undefined;
  private lastState = '';
  private lastText = '';

  updateTracker(): void {
    const { worldState: w, journey, flow, tutorial } = this.context;
    const q = journey.quests[w.regionIndex]?.[0];
    const practice = tutorial.practicing && w.area === 'tutorial';
    const chip = this.context.element('trial-track');
    const chestWaiting =
      q?.complete &&
      w.chests.some((c) => c.region === w.regionIndex && !c.opened && c.quest === q.id);
    const visible =
      flow.playing &&
      (practice ||
        (w.area === 'biome' &&
          q &&
          (!q.complete || chestWaiting) &&
          !journey.progress[w.regionIndex].cleared));
    if (chip.hidden === visible) chip.hidden = !visible;
    if (!visible) return;
    const limit = practice ? TUTORIAL_CONFIG.practiceTime : q.limit;
    const left = Math.max(0, Math.ceil(limit - (practice ? tutorial.practiceElapsed : q.elapsed)));
    const done = !practice && q.complete;
    const failed = practice ? left === 0 : q.failed;
    const waiting = !practice && q.id === 'triple' && !q.progress;
    const state = done ? 'earned' : failed ? 'expired' : left <= 5 ? 'urgent' : 'active';
    const key = practice ? 'practice' : q;
    if (key !== this.previous || this.lastState !== state) {
      chip.className = state;
      if (failed && key === this.previous && this.lastState !== 'expired') {
        chip.classList.add('shatter');
      }
      this.previous = key;
      this.lastState = state;
    }
    const title = practice ? 'Пробный забег' : q.name;
    const task = failed
      ? 'Время вышло · Повторить'
      : practice
        ? 'Дойди до круга'
        : done
          ? 'Забери сундук'
          : waiting
            ? '3 победы · старт с первой'
            : `${{ focus: 'Без урона · удары', sprint: 'Осколки', triple: 'Победы' }[q.id]} ${q.progress}/${q.target}`;
    const clock = done
      ? '✓'
      : `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    const text = title + task + clock;
    if (text === this.lastText) return;
    this.lastText = text;
    this.context.element('trial-label').textContent = title;
    this.context.element('trial-task').textContent = task;
    this.context.element('trial-clock').textContent = clock;
    this.context.element('trial-sand').style.transform = `scaleX(${done ? 1 : left / limit})`;
    chip.title = practice ? 'Учебное испытание' : q.description;
    chip.setAttribute('aria-label', `${title}. ${task}. ${clock}. Открыть журнал`);
  }

  retry(): boolean {
    const { tutorial, journey, worldState: w } = this.context;
    if (tutorial.practicing && tutorial.practiceElapsed >= TUTORIAL_CONFIG.practiceTime)
      tutorial.practiceElapsed = 0;
    else {
      const q = journey.quests[w.regionIndex][0];
      if (w.area !== 'biome' || !q.failed || q.complete || journey.progress[w.regionIndex].cleared)
        return false;
      q.elapsed = q.progress = 0;
      q.failed = false;
      journey.dirty = true;
    }
    return true;
  }

  renderQuests(): void {
    const { worldState: w, journey, tutorial } = this.context;
    const current = w.area === 'biome' ? w.regionIndex : -1;
    const rows = journey.quests.flatMap(([q], i) => (q.discovered ? [i] : [])).reverse();
    const active = journey.quests[current]?.[0];
    const missed = tutorial.practicing && tutorial.practiceElapsed >= TUTORIAL_CONFIG.practiceTime;
    this.context.element('quest-retry').hidden = !(
      missed ||
      (active?.failed && !journey.progress[current].cleared)
    );
    const count = rows.filter((i) => journey.quests[i][0].complete).length;
    const intro = `<p class="journal-summary">Открыто ${rows.length} из ${REGIONS.length} · Выполнено ${count}</p>`;
    this.context.element('quest-items').innerHTML =
      intro +
      (rows.length
        ? rows
            .map((i) => {
              const q = journey.quests[i][0];
              const chest = w.chests.find((c) => c.region === i && c.quest === q.id);
              const status = q.complete
                ? 'Выполнено'
                : journey.progress[i].cleared
                  ? 'Упущено'
                  : q.failed
                    ? 'Время вышло'
                    : current !== i
                      ? 'Вне биома'
                      : `Осталось ${Math.max(0, Math.ceil(q.limit - q.elapsed))} с`;
              const image =
                branchArt[({ focus: 'defense', sprint: 'speed', triple: 'power' } as const)[q.id]];
              const loot = chest
                ? chest.opened
                  ? 'Сундук открыт'
                  : 'Сундук ждёт в биоме'
                : q.complete
                  ? ''
                  : 'Сундук со случайной добычей';
              return `<article class="trial-detail ${q.complete ? 'claimed' : ''}">
        <img src="${image}" alt="">
        <div><span class="eyebrow">${REGIONS[i].name} · ${status}</span>
        <h3>${q.name}</h3><p>${q.description}</p>
        <div class="trial-progress"><progress aria-label="Прогресс испытания" value="${q.progress}" max="${q.target}"></progress><b>${q.progress} / ${q.target}</b></div>
        <p class="trial-reward"><strong>${q.complete ? '✓ Получено' : 'Награда'}</strong>${rewardText(i, q)}<br>${loot}</p></div></article>`;
            })
            .join('')
        : `<article class="trial-detail"><img src="${branchArt.speed}" alt=""><div>
      <span class="eyebrow">Правила испытаний</span><h3>${missed ? 'Время вышло' : tutorial.practicing ? 'Пробный забег' : 'Один биом — одно испытание'}</h3>
      <p>В новом биоме справа появится красная карточка. За пять секунд до конца часы начнут мигать. Если время вышло, открой карточку и нажми «Повторить испытание».</p>
      <p class="trial-reward"><strong>Как забрать награду</strong>Бонус и искры начисляются сразу. За случайной добычей иди по золотым стрелкам к сундуку. Учебный забег наград не даёт.</p></div></article>`);
  }
}
