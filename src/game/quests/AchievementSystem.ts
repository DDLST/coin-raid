import { ACHIEVEMENTS, REGIONS, UI_CONFIG, FAST_CLEAR_SECONDS, BOSS_SPARKS } from '../Constants';
import { type GameScene } from '../GameScene';
import { earnedAchievements, type AchievementId } from '../progression/Achievements';
import { pageCount, pageRange } from '../ui/Pagination';

/** Проверка достижений, один баннер и вкладка со всеми наградами. */
export class AchievementSystem {
  constructor(private readonly context: GameScene) {}

  syncAchievements(notify = true): void {
    const { worldState, journey } = this.context;
    const eligible = earnedAchievements({
      bosses: journey.progress.map((p) => p.bossDead),
      counters: journey.profile.counterWins,
      skills: journey.profile.unlockedSkills.length,
      challenges: journey.quests.flat().filter((q) => q.complete).length >= 3,
      allTrials: REGIONS.every((_, i) => journey.quests[i]?.some((q) => q.complete)),
      promise:
        journey.profile.weapons.includes('dawnblade') ||
        journey.profile.weapons.includes('runicstaff'),
      kills: journey.kills,
      returned: journey.deaths > 0 && worldState.area === 'village',
      trained: journey.tutorialCompleted,
    });
    for (const id of eligible) this.award(id, notify);
  }

  private award(id: AchievementId, notify = true) {
    const { journey, ui } = this.context;
    if (journey.profile.achievements.includes(id)) return;
    journey.profile.achievements.push(id);
    if (notify) {
      ui.pendingAchievements.push(id);
      journey.dirty = true;
    }
  }

  survived(tookDamage: boolean) {
    this.award('survivor');
    if (!tookDamage) this.award('unscathed');
  }

  cleared(index: number) {
    const p = this.context.journey.progress[index];
    if (p.cleared && p.bossDead && p.elapsed > 0 && p.elapsed <= FAST_CLEAR_SECONDS[index])
      this.award(`swift_${index}`);
  }

  updateAchievementNotice(dt: number): void {
    const { ui } = this.context;
    const notice = this.context.element('achievement-banner');
    const visible =
      (this.context.flow.state === 'playing' || this.context.flow.state === 'won') &&
      ui.checkpointBannerLeft <= 0 &&
      ui.bossDigitLeft <= 0 &&
      this.context.hero.counterLeft <= 0 &&
      this.context.element('legend').hidden &&
      this.context.element('interaction').hidden &&
      !this.context.element('toast').classList.contains('visible');
    notice.hidden = !visible || ui.achievementLeft <= 0;
    if (!visible) {
      return;
    }
    ui.achievementLeft = Math.max(0, ui.achievementLeft - dt);
    notice.classList.toggle(
      'leaving',
      ui.achievementLeft > 0 && ui.achievementLeft < UI_CONFIG.achievementFade,
    );
    if (ui.achievementLeft <= 0 && ui.pendingAchievements.length) {
      const id = ui.pendingAchievements.shift()!;
      const a = ACHIEVEMENTS.find((a) => a.id === id)!;
      ui.achievementLeft = UI_CONFIG.achievementDuration;
      notice.classList.remove('leaving');
      notice.hidden = true;
      void notice.offsetWidth;
      this.context.element('achievement-name').textContent = a.name;
      this.context.element('achievement-detail').textContent =
        a.boss >= 0
          ? `Печать разорвана · +${BOSS_SPARKS} искры`
          : id.startsWith('swift_')
            ? 'Быстрая зачистка'
            : id === 'unscathed'
              ? 'Легендарная атака без урона'
              : 'Достижение получено';
      this.context.audio.play('achievement');
      notice.hidden = false;
    }
  }

  renderAchievements(): void {
    const { journey, ui } = this.context;
    const pages = pageCount(ACHIEVEMENTS.length);
    ui.achievementPage = Math.max(0, Math.min(pages - 1, ui.achievementPage));
    const index = this.context.worldState.regionIndex;
    const clock = (n: number) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
    const time =
      this.context.worldState.area === 'biome'
        ? ` · Время ${clock(Math.ceil(journey.progress[index].elapsed))} / ${clock(FAST_CLEAR_SECONDS[index])}`
        : '';
    this.context.element('achievement-progress').textContent =
      `Достижения ${journey.profile.achievements.length}/${ACHIEVEMENTS.length}${time}`;
    this.context.element<HTMLProgressElement>('achievement-meter').max = ACHIEVEMENTS.length;
    this.context.element<HTMLProgressElement>('achievement-meter').value =
      journey.profile.achievements.length;
    this.context.element('achievement-items').innerHTML = ACHIEVEMENTS.slice(
      ...pageRange(ui.achievementPage),
    )
      .map((a) => {
        const earned = journey.profile.achievements.includes(a.id);
        return `<article class="achievement-card ${earned ? 'earned' : ''}"><b>${earned ? a.icon : '◇'}</b><div><strong>${a.name}</strong><small>${earned ? 'Получено' : ''}</small><p>${a.description}</p></div></article>`;
      })
      .join('');
    this.context.element('achievement-page').textContent = `${ui.achievementPage + 1} / ${pages}`;
    this.context.element<HTMLButtonElement>('achievement-prev').disabled = ui.achievementPage === 0;
    this.context.element<HTMLButtonElement>('achievement-next').disabled =
      ui.achievementPage === pages - 1;
  }
}
