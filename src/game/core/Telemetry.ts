import { GAME_VERSION, REGIONS } from '../Constants';
import { type GameScene } from '../GameScene';
import { track, trackingActive } from './Metrika';

import { account, distribution, isVK, localKey } from './Platform';
const RECORDING_KEY = localKey('raid-coin-record-events');
const PLAYER_KEY = localKey('raid-coin-event-player');
const LOG_KEY = localKey(isVK ? 'raid-coin-stats-v2' : 'raid-coin-events-v1');
const LOG_LIMIT = 500;

type StartSource = 'new' | 'continue' | 'recording_enabled';
type RunOutcome = 'victory' | 'exit_to_title' | 'loaded_save';
type EventData = {
  session_start: Record<string, never>;
  game_start: { source: StartSource; training: boolean };
  restart: { previous_run_id: string };
  tutorial_finished: { skipped: boolean };
  weapon_restored: { weapon_id: string };
  phase_changed: { stage: 'boss_awakened' | 'boss_enraged' };
  trial_completed: Record<string, never>;
  legend_started: Record<string, never>;
  legend_survived: { flawless: boolean };
  player_died: { cause: string };
  blessing: { kind: 'health' | 'stamina'; result: 'granted' | 'unconfirmed' | 'skipped' };
  revival: { result: 'revived' | 'camp' | 'unavailable' | 'unconfirmed' };
  upgrade_selected: { item_id: string; source: 'shop' | 'skill_tree' };
  biome_cleared: Record<string, never>;
  game_over: { outcome: RunOutcome };
};

type EventArguments = {
  [Name in keyof EventData]: [name: Name, data: EventData[Name]];
}[keyof EventData];

type Attempt = {
  id: string;
  startedAt: number;
  trackedStart: boolean;
  groveWeaponRestored: boolean;
  groveBossAwakened: boolean;
};

type GameEvent = {
  event: keyof EventData;
  sequence: number;
  timestamp?: number;
  game_version: string;
  distribution: typeof distribution;
  player_id?: string;
  session_id?: string;
  run_id?: string | null;
  area: GameScene['worldState']['area'];
  region_id: number;
  run_time_sec: number | null;
  biome_time_sec: number | null;
  score: number;
  biome_souls: number | null;
  stage: 'legend' | 'gathering' | 'boss_awakened' | 'boss_enraged' | 'cleared' | null;
  data: EventData[keyof EventData];
};

function id(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

/** Локальный журнал и отправка выбранных событий с учётом настройки Метрики. */
export class Telemetry {
  private events: GameEvent[] = [];
  private sequence = 0;
  private playerId: string | null = null;
  private sessionId: string | null = null;
  private runId: string | null = null;
  private previousRunId: string | null = null;
  private startedAt = 0;
  private recording = false;
  private attempt: Attempt | null = null;

  constructor(private readonly context: GameScene) {
    if (isVK && !account) return;
    try {
      this.recording = localStorage.getItem(RECORDING_KEY) === '1';
    } catch {
      // Даже при запрете хранилища журнал можно включить для текущей вкладки.
    }
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(LOG_KEY) ?? '[]');
      if (Array.isArray(saved)) {
        this.events = saved
          .slice(-LOG_LIMIT)
          .filter(
            (e) =>
              e &&
              typeof e.event === 'string' &&
              e.data &&
              typeof e.data === 'object' &&
              (!isVK || e.game_version === GAME_VERSION),
          );
      }
    } catch {
      // При ошибке записи доступна выгрузка событий из памяти.
    }
  }

  get enabled(): boolean {
    return this.recording;
  }

  get count(): number {
    return this.events.length;
  }

  setEnabled(enabled: boolean): void {
    this.recording = enabled;
    try {
      if (!isVK || account) localStorage.setItem(RECORDING_KEY, enabled ? '1' : '0');
    } catch {
      // Настройка действует до закрытия вкладки.
    }
    if (!enabled) {
      this.sessionId = null;
      this.runId = null;
      this.previousRunId = null;
    }
  }

  startJourney(source: StartSource, training: boolean): void {
    if (source !== 'recording_enabled' && trackingActive()) {
      this.attempt = {
        id: id(),
        startedAt: this.context.journey.elapsed,
        trackedStart: false,
        groveWeaponRestored: false,
        groveBossAwakened: false,
      };
    }
    if (this.recording) {
      if (!this.sessionId) {
        if (!isVK) this.playerId ??= this.readPlayerId();
        this.sessionId = id();
        this.sequence = 0;
        this.append('session_start', {});
      }
      this.runId = this.attempt?.id ?? id();
      this.startedAt = this.context.journey.elapsed;
      if (!isVK && source === 'new' && this.previousRunId) {
        this.record('restart', { previous_run_id: this.previousRunId });
      }
      this.previousRunId = this.runId;
    }
    this.record('game_start', { source, training });
  }

  finishJourney(outcome: RunOutcome): void {
    this.record('game_over', { outcome });
    this.runId = null;
    this.attempt = null;
  }

  record(...event: EventArguments): void {
    const [name, data] = event;
    if (this.recording && this.runId) {
      this.append(name, data);
    }
    if (this.attempt && trackingActive()) {
      this.trackEvent(this.attempt, event);
    }
  }

  private trackEvent(attempt: Attempt, [name, data]: EventArguments): void {
    const { worldState, journey } = this.context;
    const inGrove = worldState.area === 'biome' && worldState.regionIndex === 0;
    const common = { run_id: attempt.id };
    switch (name) {
      case 'game_start':
        if (data.source === 'new') {
          attempt.trackedStart = true;
          track(name, { ...common, training: data.training ? 'yes' : 'no' });
        }
        break;
      case 'tutorial_finished':
        if (attempt.trackedStart && !data.skipped) {
          track(name, common);
        }
        break;
      case 'weapon_restored':
        if (attempt.trackedStart && inGrove && !attempt.groveWeaponRestored) {
          attempt.groveWeaponRestored = true;
          track(name, {
            ...common,
            region_id: 1,
            weapon_id: data.weapon_id,
            biome_time_sec: Math.floor(journey.progress[0].elapsed),
          });
        }
        break;
      case 'phase_changed':
        if (
          attempt.trackedStart &&
          inGrove &&
          data.stage === 'boss_awakened' &&
          !attempt.groveBossAwakened
        ) {
          attempt.groveBossAwakened = true;
          track(name, {
            ...common,
            region_id: 1,
            stage: data.stage,
            score: journey.score,
            elapsed_sec: Math.floor(journey.elapsed - attempt.startedAt),
          });
        }
        break;
      case 'player_died':
        if (inGrove) {
          track(name, {
            ...common,
            region_id: 1,
            stage: this.currentStage() ?? 'gathering',
            cause: data.cause,
          });
        }
        break;
      case 'upgrade_selected':
        track(name, {
          ...common,
          region_id: worldState.regionIndex + 1,
          stage: this.currentStage() ?? 'outside_biome',
          item_id: data.item_id,
          source: data.source,
        });
        break;
      case 'game_over':
        if (attempt.trackedStart) {
          track(name, {
            ...common,
            score: journey.score,
            stage: this.currentStage() ?? 'outside_biome',
            duration_sec: Math.floor(journey.elapsed - attempt.startedAt),
            outcome: data.outcome,
          });
        }
        break;
    }
  }

  // The VK export uses only a fixed set of counters. No raw event, launch
  // parameter, account, time of day or free text is copied from storage.
  summary() {
    const events = this.events.filter((e) => e?.game_version === GAME_VERSION);
    const count = (name: GameEvent['event']) => events.filter((e) => e.event === name).length;
    const regions = REGIONS.map((_, index) => {
      const group = events.filter((e) => e.region_id === index + 1 && e.area === 'biome');
      const times = group
        .filter((e) => e.event === 'biome_cleared')
        .map((e) => e.biome_time_sec)
        .filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && t >= 0);
      return {
        region: index + 1,
        trials: group.filter((e) => e.event === 'trial_completed').length,
        rages: group.filter(
          (e) =>
            e.event === 'phase_changed' && 'stage' in e.data && e.data.stage === 'boss_enraged',
        ).length,
        shields: group.filter((e) => e.event === 'legend_started').length,
        survived: group.filter((e) => e.event === 'legend_survived').length,
        deaths: group.filter((e) => e.event === 'player_died').length,
        deaths_under_shield: group.filter((e) => e.event === 'player_died' && e.stage === 'legend')
          .length,
        clears: times.length,
        fastest_sec: times.length ? Math.min(...times) : null,
      };
    });
    return {
      schema_version: 2,
      game_version: GAME_VERSION,
      events_count: events.length,
      new_games: events.filter(
        (e) => e.event === 'game_start' && 'source' in e.data && e.data.source === 'new',
      ).length,
      tutorials: events.filter(
        (e) => e.event === 'tutorial_finished' && 'skipped' in e.data && e.data.skipped === false,
      ).length,
      purchases: count('upgrade_selected'),
      regions,
    };
  }

  download(): void {
    const payload = isVK ? this.summary() : { schema_version: 1, events: this.events };
    if (isVK && this.context.element('telemetry-export').dataset.inline === 'true') {
      const output = this.context.element<HTMLTextAreaElement>('stats-copy');
      output.hidden = false;
      output.value = JSON.stringify(payload, null, 2);
      output.focus();
      output.select();
      return;
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = isVK ? 'oskolki-stats.json' : 'raid-coin-events.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  clear(): void {
    this.events = [];
    this.saveLog();
  }

  private readPlayerId(): string {
    const generated = id();
    try {
      const saved = localStorage.getItem(PLAYER_KEY);
      if (saved && /^[0-9a-f]{32}$/.test(saved)) {
        return saved;
      }
      localStorage.setItem(PLAYER_KEY, generated);
    } catch {
      // При недоступном хранилище идентификатор живёт в памяти.
    }
    return generated;
  }

  private currentStage(): GameEvent['stage'] {
    const { journey, worldState } = this.context;
    const progress = worldState.area === 'biome' ? journey.progress[worldState.regionIndex] : null;
    const boss = progress?.spawned
      ? worldState.enemies.find(
          (enemy) =>
            enemy.region === worldState.regionIndex && enemy.kind === 'boss' && !enemy.dead,
        )
      : null;
    return progress
      ? progress.cleared
        ? 'cleared'
        : boss?.legend
          ? 'legend'
          : boss?.phase2
            ? 'boss_enraged'
            : progress.spawned
              ? 'boss_awakened'
              : 'gathering'
      : null;
  }

  private append(event: keyof EventData, data: GameEvent['data']): void {
    const { journey, worldState } = this.context;
    const progress = worldState.area === 'biome' ? journey.progress[worldState.regionIndex] : null;
    this.events.push({
      event,
      sequence: ++this.sequence,
      ...(!isVK && {
        timestamp: Date.now(),
        player_id: this.playerId!,
        session_id: this.sessionId!,
        run_id: this.runId,
      }),
      game_version: GAME_VERSION,
      distribution,
      area: worldState.area,
      region_id: worldState.regionIndex + 1,
      run_time_sec: this.runId ? Math.floor(journey.elapsed - this.startedAt) : null,
      biome_time_sec: progress ? Math.floor(progress.elapsed) : null,
      score: journey.score,
      biome_souls: progress?.coins ?? null,
      stage: this.currentStage(),
      data,
    });
    if (this.events.length > LOG_LIMIT) {
      this.events.shift();
    }
    this.saveLog();
  }

  private saveLog(): void {
    if (isVK && !account) return;
    try {
      sessionStorage.setItem(LOG_KEY, JSON.stringify(this.events));
    } catch {
      // При недоступном хранилище события остаются в памяти.
    }
  }
}
