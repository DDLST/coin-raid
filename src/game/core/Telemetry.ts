import { GAME_VERSION } from '../Constants';
import { type GameScene } from '../GameScene';

const RECORDING_KEY = 'raid-coin-record-events';
const PLAYER_KEY = 'raid-coin-event-player';
const LOG_KEY = 'raid-coin-events-v1';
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
  player_died: { cause: string };
  upgrade_selected: { item_id: string; source: 'shop' | 'skill_tree' };
  biome_cleared: Record<string, never>;
  game_over: { outcome: RunOutcome };
};

type GameEvent = {
  event: keyof EventData;
  sequence: number;
  timestamp: number;
  game_version: string;
  player_id: string;
  session_id: string;
  run_id: string | null;
  area: GameScene['worldState']['area'];
  region_id: number;
  run_time_sec: number | null;
  biome_time_sec: number | null;
  score: number;
  biome_souls: number | null;
  stage: 'gathering' | 'boss_awakened' | 'boss_enraged' | 'cleared' | null;
  data: EventData[keyof EventData];
};

function id(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

/** Локальный журнал в текущей вкладке. Включается в настройках игры. */
export class Telemetry {
  private events: GameEvent[] = [];
  private sequence = 0;
  private playerId: string | null = null;
  private sessionId: string | null = null;
  private runId: string | null = null;
  private previousRunId: string | null = null;
  private startedAt = 0;
  private recording = false;

  constructor(private readonly context: GameScene) {
    try {
      this.recording = localStorage.getItem(RECORDING_KEY) === '1';
    } catch {
      // Даже при запрете хранилища журнал можно включить для текущей вкладки.
    }
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(LOG_KEY) ?? '[]');
      if (Array.isArray(saved)) {
        this.events = saved.slice(-LOG_LIMIT);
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
      localStorage.setItem(RECORDING_KEY, enabled ? '1' : '0');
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
    if (!this.recording) {
      return;
    }
    if (!this.sessionId) {
      this.playerId ??= this.readPlayerId();
      this.sessionId = id();
      this.sequence = 0;
      this.append('session_start', {});
    }
    this.runId = id();
    this.startedAt = this.context.journey.elapsed;
    if (source === 'new' && this.previousRunId) {
      this.record('restart', { previous_run_id: this.previousRunId });
    }
    this.previousRunId = this.runId;
    this.record('game_start', { source, training });
  }

  finishJourney(outcome: RunOutcome): void {
    this.record('game_over', { outcome });
    this.runId = null;
  }

  record<Name extends keyof EventData>(name: Name, data: EventData[Name]): void {
    if (this.recording && this.runId) {
      this.append(name, data);
    }
  }

  download(): void {
    const blob = new Blob([JSON.stringify({ schema_version: 1, events: this.events }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'raid-coin-events.json';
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

  private append(event: keyof EventData, data: GameEvent['data']): void {
    const { journey, worldState } = this.context;
    const progress = worldState.area === 'biome' ? journey.progress[worldState.regionIndex] : null;
    const boss = progress?.spawned
      ? worldState.enemies.find(
          (enemy) =>
            enemy.region === worldState.regionIndex && enemy.kind === 'boss' && !enemy.dead,
        )
      : null;
    const stage = progress
      ? progress.cleared
        ? 'cleared'
        : boss?.phase2
          ? 'boss_enraged'
          : progress.spawned
            ? 'boss_awakened'
            : 'gathering'
      : null;
    this.events.push({
      event,
      sequence: ++this.sequence,
      timestamp: Date.now(),
      game_version: GAME_VERSION,
      player_id: this.playerId!,
      session_id: this.sessionId!,
      run_id: this.runId,
      area: worldState.area,
      region_id: worldState.regionIndex + 1,
      run_time_sec: this.runId ? Math.floor(journey.elapsed - this.startedAt) : null,
      biome_time_sec: progress ? Math.floor(progress.elapsed) : null,
      score: journey.score,
      biome_souls: progress?.coins ?? null,
      stage,
      data,
    });
    if (this.events.length > LOG_LIMIT) {
      this.events.shift();
    }
    this.saveLog();
  }

  private saveLog(): void {
    try {
      sessionStorage.setItem(LOG_KEY, JSON.stringify(this.events));
    } catch {
      // При недоступном хранилище события остаются в памяти.
    }
  }
}
