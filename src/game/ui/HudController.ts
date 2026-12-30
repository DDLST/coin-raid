import {
  BOSS_NAMES,
  GAME_CONFIG,
  HOUSE_NAMES,
  LESSONS,
  REGIONS,
  SKILL_TREE,
  ULTIMATE_MAX,
  VILLAGE_NAMES,
  WEATHER_NAMES,
} from '../Constants';
import { stats } from '../combat/CombatRules';
import { type GameScene } from '../GameScene';
import { weaponFor } from '../progression/PlayerProgression';
import { LEGENDS, legendDuration } from '../enemies/LegendaryPatterns';
import { type EnemyAttack } from '../world/WorldLayout';

/** Жизненные показатели, цель, сведения о боссе и направляющая стрелка. */
export class HudController {
  constructor(private readonly context: GameScene) {}

  announceClear(region: number): void {
    const banner = this.context.element('liberation');
    banner.querySelector('small')!.textContent = REGIONS[region].name;
    banner.querySelector('strong')!.textContent = 'Проклятие снято';
    banner.querySelector('span')!.textContent =
      region === REGIONS.length - 1 ? 'Восемь печатей разрушены' : 'Восточные ворота открыты';
    banner.hidden = false;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const effect of banner.getAnimations()) effect.cancel();
    const animation = banner.animate(
      [
        { opacity: 0, transform: reduced ? 'none' : 'scale(.88)', offset: 0 },
        { opacity: 1, transform: 'scale(1)', offset: 0.17 },
        { opacity: 1, transform: 'scale(1)', offset: 0.72 },
        { opacity: 0, transform: reduced ? 'none' : 'scale(1.04)', offset: 1 },
      ],
      { duration: 2700, easing: 'ease-out' },
    );
    animation.onfinish = () => {
      banner.hidden = true;
    };
  }
  updateHUD(): void {
    const { hero, worldState, journey } = this.context;
    if (!journey.progress.length) {
      return;
    }
    const s = stats(journey.profile);
    const r = REGIONS[worldState.regionIndex];
    const p = journey.progress[worldState.regionIndex];
    const w = weaponFor(journey.profile);
    const lastRegion = worldState.regionIndex === REGIONS.length - 1;

    this.context.element('hp-text').textContent = `${Math.ceil(hero.hp)} / ${s.maxHP}`;
    this.context.element('hp-fill').style.width = `${(Math.max(0, hero.hp) / s.maxHP) * 100}%`;
    this.context.element('stamina-text').textContent = `${Math.floor(hero.stamina)}`;
    this.context.element('stamina-fill').style.width = `${(hero.stamina / s.maxStamina) * 100}%`;
    this.context.element('flask-count').textContent =
      `Q: ${hero.flasks} · V: ${journey.profile.potions}`;
    this.context.element('weapon-label').textContent = hero.armed
      ? w.name
      : `Оружие: сила ${Math.min(p.coins, r.awaken)}/${r.awaken}`;
    this.context.element('region-number').textContent =
      `БИОМ ${worldState.regionIndex + 1} / ${REGIONS.length}`;
    this.context.element('region-name').textContent = r.name;
    this.context.element('coin-goal').textContent =
      `Сила биома: ${Math.min(p.coins, r.coins)} / ${r.coins}`;
    this.context.element('region-lore').textContent = r.lore;
    this.context.element('compact-souls').textContent = !hero.armed
      ? `Оружие ◈ ${Math.min(p.coins, r.awaken)}/${r.awaken}`
      : `Сила биома ◈ ${Math.min(p.coins, r.coins)}/${r.coins}`;

    const boss = worldState.enemies.find(
      (e) => e.kind === 'boss' && e.region === worldState.regionIndex && !e.dead,
    );
    const house = HOUSE_NAMES[worldState.interiorRole ?? 'smith'];
    const coinsLeft = Math.max(0, r.coins - p.coins);

    this.context
      .element('boss-timer')
      .classList.toggle(
        'timer-urgent',
        worldState.area === 'biome' &&
          !p.spawned &&
          !p.bossDead &&
          coinsLeft <= GAME_CONFIG.bossUrgentCoins,
      );

    this.context
      .element('boss-timer')
      .classList.toggle('timer-safe', worldState.area !== 'biome' || p.bossDead);

    this.context.element('boss-timer').textContent = p.cleared
      ? lastRegion
        ? 'Печати разорваны'
        : 'К деревне →'
      : p.bossDead
        ? 'Хозяин повержен'
        : p.spawned
          ? boss?.legend
            ? 'Щит'
            : boss?.phase2
              ? 'Ярость'
              : 'Хранитель'
          : hero.armed
            ? 'Пробуди босса'
            : 'Собери осколки';

    const objective =
      worldState.area === 'interior'
        ? `${house}. ${this.context.touch.enabled ? 'Подойди к торговцу для покупки или к двери для выхода.' : 'Нажми E у торговца для покупки или у двери для выхода.'}`
        : worldState.area === 'village'
          ? 'Деревня безопасна. Войди в дверь дома на E. Tab — вещи и сохранение, K — навыки, T — испытания. Выход в следующий биом справа.'
          : worldState.area === 'tutorial'
            ? LESSONS[Math.min(journey.lessonIndex, LESSONS.length - 1)].hint
            : p.cleared
              ? lastRegion
                ? 'Дракон повержен. Очищенные земли доступны для исследования.'
                : 'Туман рассеялся. Восточная стоянка открыта.'
              : !hero.armed
                ? `Собери ${r.awaken} осколков, чтобы восстановить ${w.name.toLowerCase()}.`
                : p.bossDead
                  ? `Собери силу биома: ${p.coins} / ${r.coins}.`
                  : p.spawned
                    ? boss?.legend
                      ? 'Щит не пробить. Уходи с отмеченных мест до удара.'
                      : boss?.legendUsed
                        ? 'Щит разбит. Добей хранителя!'
                        : boss?.openingUsed
                          ? 'При 10% здоровья щит вернётся на 40 секунд.'
                          : 'Два щита при 80% и 10% здоровья. Уклоняйся и отбивайся от свиты.'
                    : `Накопи ${r.coins} силы биома, чтобы пробудить босса. Собрано: ${Math.min(p.coins, r.coins)}/${r.coins}.`;

    this.context.element('quest-text').textContent = objective;
    this.context.element('guide-objective').textContent = objective;
    this.context.element('guide-objective').hidden = this.context.tutorial.trainingArea();

    this.context.element('boss-hud').hidden = !boss || worldState.area !== 'biome';

    const alert = this.context.element('legend');
    alert.hidden = !boss?.legend;
    if (boss?.legend) {
      const rule = LEGENDS[boss.region];
      const { stage } = boss.legend;
      const { color } = rule;
      const name = stage === 'opening' ? rule.openingName : rule.name;
      const duration = legendDuration[stage];
      const left = Math.max(0, duration - boss.legend.elapsed);
      alert.style.setProperty('--magic', '#' + color.toString(16).padStart(6, '0'));
      alert.style.setProperty('--remaining', String(left / duration));
      const title = this.context.element('legend-title');
      const timer = this.context.element('legend-clock');
      if (title.textContent !== name) title.textContent = name;
      const time = Math.ceil(left) + ' с';
      if (timer.textContent !== time) timer.textContent = time;
    }
    if (boss) {
      this.context.element('boss-hud').classList.toggle('raging', boss.phase2);
      this.context.element('boss-hud').classList.toggle('opening-ready', !boss.openingUsed);
      this.context.element('boss-hud').classList.toggle('ward-ready', !boss.legendUsed);
      const names: Record<EnemyAttack, string> = {
        ...BOSS_NAMES,
        slash: 'удар',
        charge: 'рывок',
        slam: 'волна',
        poison: 'яд',
        summon: 'призыв',
        fan: 'чары',
        blink: 'прыжок',
        meteor: 'печати',
        breath: 'дыхание',
        combo: 'серия',
        nova: 'кольцо чар',
        snipe: 'прицельный выстрел',
        quake: 'волны земли',
        curse: 'проклятие',
      };

      this.context.element('boss-name').textContent =
        `${r.bossName}${boss.phase2 ? ' · Ярость' : ''}${boss.mode === 'windup' ? ` · ${names[boss.move]}` : ''}`;
      this.context.element('boss-hp-text').textContent = `${Math.ceil(boss.hp)} / ${boss.maxHP}`;
      this.context.element('boss-hp-fill').style.width =
        `${(Math.max(0, boss.hp) / boss.maxHP) * 100}%`;
    }

    if (worldState.area !== 'biome') {
      this.context.element('boss-hud').hidden = true;
      this.context.element('boss-timer').textContent =
        worldState.area === 'tutorial'
          ? 'Обучение'
          : worldState.area === 'interior' && this.context.touch.enabled
            ? house
            : 'Безопасная деревня';
      this.context.element('compact-souls').textContent =
        worldState.area === 'tutorial'
          ? `Урок ${journey.lessonIndex + 1}/${LESSONS.length}`
          : worldState.area === 'interior'
            ? 'В помещении'
            : 'Подготовка к пути';
      this.context.element('region-number').textContent =
        worldState.area === 'tutorial' ? 'ПРЕДБИОМ' : 'ПОСЕЛЕНИЕ';
      this.context.element('region-name').textContent =
        worldState.area === 'interior' ? house : VILLAGE_NAMES[worldState.villageIndex + 1];
      this.context.element('quest-text').textContent =
        worldState.area === 'tutorial'
          ? (LESSONS[journey.lessonIndex]?.hint ?? 'Обучение завершено')
          : worldState.area === 'interior'
            ? objective
            : 'Купи снаряжение и иди на восток. Семью держат за восемью печатями.';
      this.context.element('region-lore').textContent =
        'Кузнец · бронница · лекарь · странник. Смерть вернёт тебя к последней посещённой деревне.';
      this.context.element('coin-goal').textContent = 'Цель: спасти семью';
      this.context.element('weapon-label').textContent = weaponFor(journey.profile).name;
    }

    this.context.element('weather-label').textContent =
      hero.slowed > 0
        ? 'Молния · замедление'
        : worldState.weather === 'clear'
          ? 'Ясно'
          : `${WEATHER_NAMES[worldState.weather]} · ${Math.ceil(worldState.weatherLeft)} с`;

    this.context.element('place-title').textContent =
      this.context.element('region-name').textContent;
    const sparks = this.context.element('mastery-count');
    sparks.textContent = String(journey.profile.skillPoints);
    sparks.hidden = journey.profile.skillPoints === 0;
    this.context.menu.syncGuide();
    const counter = this.context.element('counter-ready');
    const canCounter = hero.counterLeft > 0 && this.context.flow.state === 'playing';
    if (canCounter) {
      const key = this.context.element('counter-key');
      const label = this.context.touch.enabled ? 'Атака' : 'ЛКМ';
      if (key.textContent !== label) key.textContent = label;
    }
    counter.hidden = !canCounter;
    this.context.element('guide-skills').textContent =
      SKILL_TREE.filter(
        (s) =>
          s.style === w.style &&
          journey.profile.skills.includes(s.id) &&
          !journey.profile.disabledSkills.includes(s.id),
      )
        .map(
          (s) =>
            `${s.key} · ${s.name}${(hero.skillCooldowns[s.id] ?? 0) > 0 ? ' (' + Math.ceil(hero.skillCooldowns[s.id] ?? 0) + ' с)' : ''}`,
        )
        .join(' · ') || 'Приёмы изучаются в Tab → Навыки после побед над боссами.';
    this.context.element('ultimate-ready').hidden = !hero.armed || hero.ultimate < ULTIMATE_MAX;
  }
}
