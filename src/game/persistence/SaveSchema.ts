import {
  type Legend,
  LEGENDS,
  castTime,
  lastImpact,
  legendDuration,
  openingHealthRatio,
} from '../enemies/LegendaryPatterns';
import {
  DEFAULT_AUDIO,
  FIELD_INCOME,
  REGION_INCOME,
  ENEMY_KINDS,
  LESSONS,
  PEOPLE,
  PROLOGUE_WIDTH,
  REGIONS,
  ROAD_WIDTH,
  TUTORIAL_CONFIG,
  ULTIMATE_MAX,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../Constants';
import { migrateEconomy } from '../economy/Budget';
import { type AudioSettings } from '../audio/GameAudio';
import { stats } from '../combat/CombatRules';
import { parseProfile, type Profile } from '../progression/PlayerProgression';
import { newQuests, type Quest } from '../quests/TrialRules';
import { type Area, type Role } from '../story/StoryProgress';
import { type Point } from '../world/Navigation';
import { type EnemyKind, villagePosition } from '../world/WorldLayout';

export type RegionProgress = {
  revivalUsed?: boolean;
  coins: number;
  elapsed: number;
  spawned: boolean;
  bossDead: boolean;
  cleared: boolean;
  income: number;
  rewarded: boolean;
};
export type SavedEnemy = Point & {
  kind: EnemyKind;
  region: number;
  hp: number;
  hitByPlayer?: boolean;
  phase2: boolean;
  openingUsed: boolean;
  legendUsed: boolean;
  legend?: Legend;
  variant: number;
  training: boolean;
};
export type SavedChest = Point & {
  region: number;
  quest: string;
  opened: boolean;
};
export type Snapshot = {
  version: 7;
  manual: true;
  savedAt: string;
  profile: Profile;
  region: number;
  progress: RegionProgress[];
  player: Point;
  checkpoint: Point;
  hp: number;
  stamina: number;
  flasks: number;
  armed: boolean;
  ultimate: number;
  elapsed: number;
  score: number;
  kills: number;
  deaths: number;
  enemies: SavedEnemy[];
  coins: (Point & { region: number })[];
  quests: Quest[][];
  chests: SavedChest[];
  audio: AudioSettings;
  area: Area;
  villageIndex: number;
  lastVillage: number;
  lesson: number;
  lessonProgress: number;
  practiceElapsed: number;
  tutorialCompleted: boolean;
  villages: number[];
  interiorRole: Role | null;
  interiorReturn: 'village' | 'tutorial';
  migrated: boolean;
};
const number = (v: unknown, max = 1e7, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : fallback;
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const point = (v: unknown): Point => {
  const p = obj(v);
  return { x: number(p.x, WORLD_WIDTH), y: number(p.y, WORLD_HEIGHT) };
};
const validRegion = (v: unknown, max = REGIONS.length): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < max;
const villageNumber = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.max(-1, Math.min(REGIONS.length - 2, Math.floor(v)))
    : -1;
export function parseSave(raw: string | null): Snapshot | null {
  try {
    const d = obj(JSON.parse(raw ?? 'null'));
    const legacy = d.version === 5 || d.version === 6;
    if (
      (!legacy && d.version !== 7) ||
      d.manual !== true ||
      !Array.isArray(d.progress) ||
      d.progress.length !== (legacy ? 5 : REGIONS.length) ||
      !validRegion(d.region, legacy ? 5 : REGIONS.length) ||
      !d.profile
    ) {
      return null;
    }
    const rows = d.progress;
    const finished =
      legacy && rows.every((v) => obj(v).cleared === true && obj(v).bossDead === true);
    const region = finished ? REGIONS.length - 1 : d.region;
    const progress: RegionProgress[] = REGIONS.map((r, i) => {
      const a = obj(rows[i]);
      const bossDead = finished || a.bossDead === true;
      const rewarded = bossDead || a.rewarded === true;
      const coins = Math.max(
        Math.floor(number(a.coins)),
        finished || (legacy && a.cleared === true) ? r.coins : 0,
      );
      return {
        coins,
        elapsed: number(a.elapsed),
        revivalUsed: a.revivalUsed === true,
        spawned: finished || a.spawned === true,
        bossDead,
        cleared: bossDead && coins >= r.coins && (finished || a.cleared === true),
        income: rewarded ? REGION_INCOME[i] : Math.floor(number(a.income, FIELD_INCOME[i])),
        rewarded,
      };
    });
    let area: Area =
      !legacy || d.version === 6
        ? d.area === 'village' || d.area === 'tutorial' || d.area === 'interior'
          ? d.area
          : 'biome'
        : 'biome';
    let villageIndex = legacy && d.version === 5 ? region - 1 : villageNumber(d.villageIndex);
    let lastVillage = legacy && d.version === 5 ? region - 1 : villageNumber(d.lastVillage);
    const restartLast = legacy && !finished && region === 4;
    if (restartLast) {
      area = 'village';
      villageIndex = 3;
      lastVillage = 3;
      progress[4] = {
        coins: 0,
        elapsed: 0,
        spawned: false,
        bossDead: false,
        cleared: false,
        income: 0,
        rewarded: false,
      };
    }
    if (progress.slice(0, region).some((p) => !p.cleared)) {
      return null;
    }
    const positioned = (v: unknown, i: number, isVillage = false) => {
      const p = point(v);
      if (legacy) {
        const oldRoad = d.version === 5 ? 280 : 620;
        const oldPrologue = d.version === 5 ? 0 : 880;
        p.x += PROLOGUE_WIDTH - oldPrologue + i * (ROAD_WIDTH - oldRoad);
        if (isVillage) {
          p.x += (ROAD_WIDTH - oldRoad) / 2;
        }
        if (isVillage && i < 0) {
          p.x = point(v).x + (PROLOGUE_WIDTH - oldPrologue) / 2;
        }
      }
      return p;
    };
    const enemies: SavedEnemy[] = [];
    if (Array.isArray(d.enemies)) {
      for (const v of d.enemies.slice(0, 180)) {
        const e = obj(v);
        if (
          !ENEMY_KINDS.includes(e.kind as EnemyKind) ||
          !validRegion(e.region, legacy ? 5 : REGIONS.length) ||
          (restartLast && e.region === 4)
        ) {
          continue;
        }
        const hp = number(e.hp, 6000);
        if (hp <= 0) {
          continue;
        }
        let legend: Legend | undefined;
        if (e.kind === 'boss' && !legacy && e.legend) {
          const data = obj(e.legend);
          // Saves before 10.12.4 only carried the final legend; keep its elapsed time.
          const stage = data.stage === 'opening' && !e.phase2 ? 'opening' : 'final';
          const elapsed = number(data.elapsed, legendDuration[stage]);
          let wave = 0;
          while (
            castTime(e.region, wave) <= elapsed &&
            castTime(e.region, wave) + LEGENDS[e.region].warning <= lastImpact(stage)
          )
            wave++;
          const casts: Legend['casts'] = [];
          if (Array.isArray(data.casts))
            for (const raw of data.casts.slice(-2)) {
              const c = obj(raw);
              if (
                typeof c.wave === 'number' &&
                Number.isInteger(c.wave) &&
                c.wave >= Math.max(0, wave - 2) &&
                c.wave < wave &&
                !casts.some((v) => v.wave === c.wave)
              )
                casts.push({ ...point(raw), wave: c.wave });
            }
          legend = { stage, elapsed, wave, casts, tookDamage: data.tookDamage !== false };
        }
        enemies.push({
          ...(e.training === true ? point(e) : positioned(e, e.region)),
          kind: e.kind as EnemyKind,
          region: e.region,
          hp,
          // Older saves have no damage source. Missing HP alone can be weather damage.
          hitByPlayer: e.hitByPlayer === true ? true : undefined,
          phase2: e.phase2 === true || legend?.stage === 'final',
          // Do not move a pre-update battle back to 80% or add a retroactive shield.
          openingUsed:
            e.kind === 'boss' &&
            (!!legend ||
              e.phase2 === true ||
              e.openingUsed === true ||
              (e.openingUsed === undefined && hp <= REGIONS[e.region].bossHP * openingHealthRatio)),
          legendUsed:
            e.kind === 'boss' && (legend ? legend.stage === 'final' : e.legendUsed === true),
          legend,
          variant: Math.floor(number(e.variant, 20)),
          training: e.training === true,
        });
      }
    }
    const coins: Snapshot['coins'] = [];
    if (Array.isArray(d.coins)) {
      for (const v of d.coins.slice(0, 100)) {
        const c = obj(v);
        if (
          validRegion(c.region, legacy ? 5 : REGIONS.length) &&
          !(restartLast && c.region === 4)
        ) {
          coins.push({
            ...(area === 'tutorial' ? point(c) : positioned(c, c.region)),
            region: c.region,
          });
        }
      }
    }
    const quests = REGIONS.map((_, i) => newQuests(i));
    if (Array.isArray(d.quests)) {
      for (let i = 0; i < REGIONS.length; i++) {
        const row = d.quests[i];
        if (!Array.isArray(row)) {
          continue;
        }
        for (const q of quests[i]) {
          const a = obj(row.find((v) => obj(v).id === q.id));
          q.progress = Math.floor(number(a.progress, q.target));
          q.elapsed = number(a.elapsed);
          q.complete = a.complete === true && q.progress >= q.target;
          // В журнале сохраняем фактическую награду, включая старые записи на 1 и 3 искры.
          q.sparksEarned = q.complete
            ? a.sparksEarned === 3 || a.sparksEarned === 2
              ? a.sparksEarned
              : 1
            : 0;
          q.discovered =
            a.discovered === true ||
            progress[i].cleared ||
            progress[i].elapsed > 0 ||
            q.complete ||
            (area === 'biome' && region === i);
          // Старый формат хранил время каждой победы от входа в биом.
          if (!q.complete && Array.isArray(a.kills)) {
            if (q.id === 'triple')
              q.elapsed = q.progress ? Math.max(0, q.elapsed - number(a.kills[0])) : 0;
            if (q.id === 'focus') q.elapsed = 0;
          }
          q.failed = !q.complete && (a.failed === true || q.elapsed >= q.limit);
        }
      }
    }
    const chests: SavedChest[] = [];
    if (Array.isArray(d.chests)) {
      for (const v of d.chests.slice(0, 24)) {
        const c = obj(v);
        if (
          !validRegion(c.region) ||
          typeof c.quest !== 'string' ||
          // Сундуки прежних испытаний остаются доступными при переходе с 10.4.
          (!quests[c.region].some((q) => q.id === c.quest && q.complete) &&
            !(
              c.quest !== quests[c.region][0].id && ['sprint', 'focus', 'triple'].includes(c.quest)
            )) ||
          chests.some((x) => x.region === c.region && x.quest === c.quest)
        ) {
          continue;
        }
        chests.push({
          ...positioned(c, c.region),
          region: c.region,
          quest: c.quest,
          opened: c.opened === true,
        });
      }
    }
    const a = obj(d.audio);
    const audio = {
      master: number(a.master, 1, DEFAULT_AUDIO.master),
      music: number(a.music, 1, DEFAULT_AUDIO.music),
      effects: number(a.effects, 1, DEFAULT_AUDIO.effects),
      muted: a.muted === true,
    };
    const villages = Array.isArray(d.villages)
      ? ([
          ...new Set(
            d.villages.filter(
              (v) =>
                typeof v === 'number' &&
                Number.isInteger(v) &&
                v >= -1 &&
                v < REGIONS.length - 1 &&
                (v < 0 || progress[v].cleared),
            ),
          ),
        ] as number[])
      : Array.from({ length: lastVillage + 2 }, (_, i) => i - 1);
    if (!villages.includes(-1)) {
      villages.push(-1);
    }
    if (!villages.includes(lastVillage)) {
      lastVillage = -1;
    }
    if (
      (area === 'village' || area === 'interior') &&
      villageIndex >= 0 &&
      !progress[villageIndex].cleared
    ) {
      villageIndex = -1;
      lastVillage = -1;
    }
    const profile = parseProfile(JSON.stringify(d.profile));
    if (legacy || !Object.hasOwn(obj(d.profile), 'supplySpent')) {
      migrateEconomy(
        profile,
        progress,
        quests,
        area === 'tutorial' || (area === 'interior' && d.interiorReturn === 'tutorial'),
      );
    }
    const player = restartLast
      ? { x: villagePosition(3).x + 15, y: 645 }
      : area === 'tutorial'
        ? point(d.player)
        : positioned(d.player, area === 'village' ? villageIndex : region, area === 'village');
    if (finished) {
      player.x = Math.min(
        WORLD_WIDTH - 80,
        PROLOGUE_WIDTH + (REGIONS.length - 1) * (1280 + ROAD_WIDTH) + 200,
      );
    }
    // A blessing is tied to the first uncleared land, including a save in its village.
    const blessing = obj(obj(d.profile).blessing);
    if (
      !legacy &&
      area !== 'tutorial' &&
      !(area === 'interior' && d.interiorReturn === 'tutorial') &&
      validRegion(blessing.region) &&
      blessing.region === progress.findIndex((p) => !p.cleared) &&
      (blessing.kind === 'health' || blessing.kind === 'stamina')
    ) {
      profile.blessing = { region: blessing.region, kind: blessing.kind };
    }
    const limits = stats(profile);
    return {
      version: 7,
      manual: true,
      savedAt: typeof d.savedAt === 'string' ? d.savedAt : '',
      profile,
      region,
      progress,
      player,
      checkpoint: { x: villagePosition(lastVillage).x + 15, y: 645 },
      hp: number(d.hp, limits.maxHP, limits.maxHP),
      stamina: number(d.stamina, limits.maxStamina, limits.maxStamina),
      flasks: Math.floor(number(d.flasks, limits.flasks, 2)),
      armed: restartLast || d.armed === true,
      ultimate: number(d.ultimate, ULTIMATE_MAX),
      elapsed: number(d.elapsed),
      score: Math.floor(number(d.score)),
      kills: Math.floor(number(d.kills)),
      deaths: Math.floor(number(d.deaths)),
      enemies,
      coins,
      quests,
      chests,
      audio,
      area,
      villageIndex,
      lastVillage,
      lesson:
        d.tutorialCompleted === true
          ? LESSONS.length
          : Math.floor(number(d.lesson, LESSONS.length)),
      practiceElapsed: number(d.practiceElapsed, TUTORIAL_CONFIG.practiceTime),
      lessonProgress: Math.floor(number(d.lessonProgress, 10)),
      tutorialCompleted: d.tutorialCompleted === true,
      villages,
      interiorRole: PEOPLE.some((p) => p.role === d.interiorRole) ? (d.interiorRole as Role) : null,
      interiorReturn: d.interiorReturn === 'tutorial' ? 'tutorial' : 'village',
      migrated: legacy,
    };
  } catch {
    return null;
  }
}
