import { account, localKey } from '../core/Platform';
import type { WeaponId } from '../progression/PlayerProgression';
import { PROFILE_KEY } from '../Constants';
import { parseSave, type Snapshot } from './SaveSchema';
import { VkStorage, within } from './VkStorage';

export type Slot = 'manual' | 'auto';
type Entry = { time: number; raw: string | null; hasSave: boolean };
const slots = ['manual', 'auto'] as const;
function entry(raw: string | null): Entry {
  if (!raw) return { time: 0, raw: null, hasSave: false };
  const data = JSON.parse(raw);
  if (!Number.isFinite(Date.parse(data?.savedAt))) throw new Error('Invalid timestamp');
  if (data.deleted !== true && !parseSave(raw)) throw new Error('Invalid save');
  return { time: Date.parse(data.savedAt), raw, hasSave: data.deleted !== true };
}
const clean = () => ({ manual: entry(null), auto: entry(null) });

export class SaveSlots {
  private records = clean();
  private readonly unique: WeaponId[] = ['dawnblade', 'runicstaff'];
  private unlocked = new Set<WeaponId>();
  private get unlockKey() {
    return 'vk:' + this.owner + ':raid-coin-challenge-weapons-v1';
  }
  private recordWeapons(items: unknown) {
    if (Array.isArray(items))
      for (const id of this.unique) if (items.includes(id)) this.unlocked.add(id);
  }
  private persistWeapons() {
    if (!this.cloud) return;
    try {
      localStorage.setItem(this.unlockKey, JSON.stringify([...this.unlocked]));
    } catch {
      /* The VK packet also contains the permanent rewards. */
    }
  }
  restoreWeapons(owned: WeaponId[]) {
    const count = this.unlocked.size;
    this.recordWeapons(owned);
    for (const id of this.unlocked) if (!owned.includes(id)) owned.push(id);
    if (count !== this.unlocked.size) {
      this.persistWeapons();
      if (this.cloud) this.schedule();
    }
  }
  private keys: Record<Slot, string>;
  private cloud?: VkStorage;
  private queue = Promise.resolve();
  private cloudSaved = 0;
  private revision = 0;
  private latestTime = 0;
  private lastHead?: string;
  private failed = new Set<Slot>();
  notice = '';
  changed = () => {};
  constructor(
    private readonly owner: string,
    manualKey: string,
    autoKey: string,
  ) {
    this.keys = { manual: manualKey, auto: autoKey };
    if (owner) this.cloud = new VkStorage(owner);
  }
  read(slot?: Slot): Snapshot | null {
    return parseSave(this.records[slot ?? this.latest].raw);
  }
  get latest(): Slot {
    return this.records.auto.hasSave &&
      (!this.records.manual.hasSave || this.records.auto.time > this.records.manual.time)
      ? 'auto'
      : 'manual';
  }
  date(slot: Slot) {
    const item = this.records[slot];
    return item.hasSave
      ? new Date(item.time).toLocaleString('ru-RU', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  }
  private retain(slot: Slot, item: Entry) {
    this.records[slot] = item;
    this.latestTime = Math.max(this.latestTime, item.time);
    try {
      if (item.raw) localStorage.setItem(this.keys[slot], item.raw);
      this.failed.delete(slot);
    } catch {
      this.failed.add(slot);
    }
  }
  private merge(raw: string, initial: boolean) {
    const remote = clean();
    let unlocks: unknown[] = [];
    if (raw) {
      const packet = JSON.parse(raw);
      if (packet.owner !== this.owner || packet.version !== 1)
        throw new Error('Wrong user or format');
      if (Array.isArray(packet.weapons)) unlocks = packet.weapons;
      for (const slot of slots) {
        if (!(slot in packet)) throw new Error('Missing slot');
        remote[slot] = entry(packet[slot] === null ? null : JSON.stringify(packet[slot]));
      }
    }
    for (const slot of slots) {
      const other = remote[slot],
        here = this.records[slot];
      if (other.time > here.time || (other.time === here.time && other.raw !== here.raw)) {
        if (!initial) throw new Error('Newer save in VK');
        this.retain(slot, other);
      }
    }
    if (initial) {
      this.recordWeapons(unlocks);
      for (const slot of slots) this.recordWeapons(this.read(slot)?.profile.weapons);
      this.persistWeapons();
    }
    return (
      [...this.unlocked].some((id) => !unlocks.includes(id)) ||
      slots.some((slot) => this.records[slot].time > remote[slot].time)
    );
  }
  async start() {
    if (!this.cloud) {
      this.notice = 'Нет ID VK. Прогресс доступен только до закрытия игры.';
      return;
    }
    try {
      this.recordWeapons(JSON.parse(localStorage.getItem(this.unlockKey) ?? '[]'));
    } catch {
      /* No previous unlocks. */
    }
    for (const slot of slots) {
      try {
        this.records[slot] = entry(localStorage.getItem(this.keys[slot]));
        this.latestTime = Math.max(this.latestTime, this.records[slot].time);
      } catch {
        this.failed.add(slot);
      }
    }
    try {
      const { head, raw } = await within(this.cloud.read(), 3500);
      const upload = this.merge(raw, true);
      this.lastHead = head;
      if (upload) this.schedule();
      else this.notice = head ? 'Сохранения загружены из VK.' : '';
    } catch {
      this.notice = 'Нет синхронизации с VK. Проверь сеть и перезапусти игру.';
    }
  }
  save(slot: Slot, snapshot: Snapshot | null) {
    this.latestTime = Math.max(Date.now(), this.latestTime + 1);
    const savedAt = new Date(this.latestTime).toISOString();
    const raw = JSON.stringify(snapshot ? { ...snapshot, savedAt } : { deleted: true, savedAt });
    const item = entry(raw);
    this.recordWeapons(snapshot?.profile.weapons);
    if (this.cloud) {
      this.retain(slot, item);
      this.schedule();
    } else this.records[slot] = item;
    return !!this.cloud && !this.failed.has(slot);
  }
  private schedule() {
    const revision = ++this.revision;
    this.notice = 'Синхронизация с VK…';
    this.changed();
    this.queue = this.queue.then(async () => {
      if (revision !== this.revision || !this.cloud) return;
      let message = '';
      try {
        const { head, raw } = await this.cloud.read();
        if (this.lastHead !== undefined && this.lastHead !== head) {
          message = 'Запись в VK изменилась. Перезапусти игру для сверки.';
          return;
        }
        if (this.lastHead === undefined && head) {
          message = 'Сначала перезапусти игру для сверки с VK.';
          return;
        }
        const upload = this.merge(raw, false);
        if (revision !== this.revision) return;
        const packet = JSON.stringify({
          version: 1,
          owner: this.owner,
          weapons: [...this.unlocked],
          manual: JSON.parse(this.records.manual.raw ?? 'null'),
          auto: JSON.parse(this.records.auto.raw ?? 'null'),
        });
        this.lastHead = upload ? await this.cloud.write(packet, head) : head;
        this.cloudSaved = revision;
        message = 'Сохранено в VK.';
      } catch {
        message = this.failed.size
          ? 'Запись не подтверждена. Повтори сохранение.'
          : 'Только на устройстве. Синхронизация при следующем запуске.';
      } finally {
        if (revision === this.revision) {
          this.notice = message;
          this.changed();
        }
      }
    });
  }
  async confirmed() {
    const revision = this.revision;
    await this.queue;
    return revision === this.cloudSaved && revision > 0;
  }
  settled() {
    return this.queue;
  }
}
export const saves = new SaveSlots(account, PROFILE_KEY, localKey('raid-coin-auto-v1'));
