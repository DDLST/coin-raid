import { account, localKey } from '../core/Platform';
import type { WeaponId } from '../progression/PlayerProgression';
import { PROFILE_KEY } from '../Constants';
import { parseSave, type Snapshot } from './SaveSchema';
import { resetKey, SaveFormatError, VkStorage, within } from './VkStorage';

export type Slot = 'manual' | 'auto';
const unreadable =
  'Не удалось прочитать сохранение VK. Открой игру на прежнем устройстве или обнови браузер.';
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

type Records = ReturnType<typeof clean>;
type Base = Partial<Record<Slot, { digest: string; generation: number }>>;
type Comparison = {
  generations: Record<Slot, number>;
  head: string;
  remote: Records;
  next: Records;
  conflicts: Slot[];
};
export type SaveChoice = Partial<Record<Slot, 'device' | 'vk'>>;

// Remember the exact common ancestor of each slot, not the clock of either device.
// Only fingerprints are persisted alongside the existing local snapshots.
async function fingerprint(item: Entry) {
  if (!item.raw) return '-';
  const bytes = new TextEncoder().encode(item.raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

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
    if (!this.cloud || !this.useCache || !this.unlocked.size || !this.writable()) return;
    try {
      localStorage.setItem(this.unlockKey, JSON.stringify([...this.unlocked]));
    } catch {
      /* The VK packet also contains the permanent rewards. */
    }
  }
  restoreWeapons(owned: WeaponId[]) {
    if (this.pending || this.resolving || !this.writable()) return;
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
  private epoch = '';
  private deviceKey = '';
  private erasing?: Promise<void>;
  private locked = false;
  private useCache = true;
  private erasedEpoch?: string;
  private latestTime = 0;
  private lastHead?: string;
  private failed = new Set<Slot>();
  private base: Base = {};
  private cached: Record<Slot, string | null> = { manual: null, auto: null };
  private pending?: Comparison;
  private resolving = false;
  reviewAtTitle = () => {};
  inJourney = () => false;
  reviewOutdated = false;
  get conflicts(): readonly Slot[] {
    return this.pending?.conflicts ?? [];
  }
  comparison(slot: Slot, side: 'device' | 'vk') {
    const item = side === 'device' ? this.records[slot] : this.pending?.remote[slot];
    return { time: item?.time ?? 0, save: parseSave(item?.raw ?? null) };
  }
  private get syncKey() {
    return this.keys.manual + ':sync-v1';
  }
  private cacheUnchanged() {
    if (!this.useCache) return true;
    try {
      for (const slot of slots) {
        if (!this.failed.has(slot) && localStorage.getItem(this.keys[slot]) !== this.cached[slot]) {
          this.locked = true;
          this.notice = 'Запись изменилась в другой вкладке. Перезапусти игру для сверки.';
          return false;
        }
      }
    } catch {
      // A private browser may only allow cloud saves.
    }
    return true;
  }
  private remember(base: Base) {
    this.base = base;
    if (!this.useCache || !this.writable() || !this.cacheUnchanged()) return;
    try {
      // Storage may have room for this small marker but not for a snapshot.
      // Never mark an old on-disk record as synchronized with a newer VK copy.
      const disk = { ...base };
      for (const slot of this.failed) delete disk[slot];
      localStorage.setItem(this.syncKey, JSON.stringify(disk));
    } catch {
      // Without a known ancestor we ask before replacing two different copies.
      try {
        localStorage.removeItem(this.syncKey);
      } catch {
        /* Blocked storage. */
      }
    }
  }
  notice = '';
  changed = () => {};
  get deletionInterrupted() {
    return this.epoch.startsWith('!');
  }
  get canPersist() {
    return !!this.cloud && (!this.pending || this.inJourney()) && this.writable();
  }
  private writable() {
    if (this.locked) return false;
    try {
      if (
        this.useCache &&
        this.deviceKey &&
        (localStorage.getItem(this.deviceKey) ?? '') !== this.epoch
      ) {
        this.notice = 'Данные игры изменились на другой вкладке. Перезапусти игру.';
        return false;
      }
    } catch {
      // A browser without local storage may still have a working VK connection.
    }
    return true;
  }
  private alignDevice(force = false) {
    if (!this.epoch) return true;
    const prefix = 'vk:' + this.owner + ':';
    let ok = true;
    for (const kind of ['localStorage', 'sessionStorage'] as const) {
      try {
        const storage = globalThis[kind];
        if (!force && storage.getItem(this.deviceKey) === this.epoch) continue;
        const keys = new Set([
          this.syncKey,
          this.keys.manual,
          this.keys.auto,
          this.unlockKey,
          prefix + 'revival-off',
        ]);
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          if (key?.startsWith(prefix + 'raid-coin-')) keys.add(key);
        }
        for (const key of keys) {
          storage.removeItem(key);
          if (storage.getItem(key) !== null) throw new Error('Local data remains');
        }
        storage.setItem(this.deviceKey, this.epoch);
        if (storage.getItem(this.deviceKey) !== this.epoch) throw new Error('No reset marker');
      } catch {
        ok = false;
      }
    }
    return ok;
  }
  eraseAll() {
    if (!this.cloud) return Promise.reject(new Error('No VK account'));
    if (this.erasing) return this.erasing;
    this.locked = true;
    this.revision++;
    // Stop queued writes and drain any in-flight write before touching the remote banks.
    const cloud = this.cloud;
    this.erasing = this.queue
      .then(async () => {
        // If only local cleanup failed, retry it without wiping a new game started elsewhere.
        this.erasedEpoch ??= await cloud.erase();
        this.epoch = this.erasedEpoch;
        this.records = clean();
        this.pending = undefined;
        this.base = {};
        this.cached = { manual: null, auto: null };
        this.unlocked.clear();
        this.failed.clear();
        this.latestTime = 0;
        this.cloudSaved = 0;
        this.lastHead = '';
        if (!this.alignDevice(true)) throw new Error('Local reset failed');
        this.notice = 'Данные игры удалены.';
        this.changed();
      })
      .finally(() => {
        this.erasing = undefined;
      });
    return this.erasing;
  }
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
    if (!this.useCache) {
      this.failed.add(slot);
      return;
    }
    try {
      if (item.raw) localStorage.setItem(this.keys[slot], item.raw);
      else localStorage.removeItem(this.keys[slot]);
      this.cached[slot] = item.raw;
      this.failed.delete(slot);
    } catch {
      this.failed.add(slot);
    }
  }
  private unpack(raw: string) {
    const remote = clean();
    let unlocks: unknown[] = [];
    const generations = { manual: 0, auto: 0 };
    if (raw) {
      const packet = JSON.parse(raw);
      if (packet.owner !== this.owner || packet.version !== 1)
        throw new Error('Wrong user or format');
      if (Array.isArray(packet.weapons)) unlocks = packet.weapons;
      for (const slot of slots) {
        if (!(slot in packet)) throw new Error('Missing slot');
        const value = packet.generations?.[slot];
        if (Number.isSafeInteger(value) && value > 0) generations[slot] = value;
        remote[slot] = entry(packet[slot] === null ? null : JSON.stringify(packet[slot]));
      }
    }
    return { remote, unlocks, generations };
  }
  private async compare(
    head: string,
    { remote, generations }: ReturnType<SaveSlots['unpack']>,
  ): Promise<Comparison> {
    const next = { ...this.records };
    const conflicts: Slot[] = [];
    for (const slot of slots) {
      const here = this.records[slot],
        other = remote[slot];
      if (here.raw === other.raw) continue;
      const base = this.base[slot];
      if (!other.raw) {
        // Deletion is represented by a dated tombstone or a new reset epoch.
        // An unexpectedly empty VK response is not a request to erase this device.
        if (base && base.digest !== '-') conflicts.push(slot);
      } else if (!here.raw) next[slot] = other;
      else if (base?.digest === (await fingerprint(here))) {
        // Two concurrent uploads may both pass VK's pre-write check. If both
        // produced the same generation with different contents, preserve both.
        if (generations[slot] && generations[slot] <= base.generation) conflicts.push(slot);
        else next[slot] = other;
      } else if (base?.digest !== (await fingerprint(other))) conflicts.push(slot);
    }
    return { head, remote, next, conflicts, generations };
  }
  private async fingerprints(plan: Comparison, records = plan.next) {
    const result: Base = {};
    for (const slot of slots) {
      const changed = records[slot].raw !== plan.remote[slot].raw;
      result[slot] = {
        digest: await fingerprint(records[slot]),
        generation: plan.generations[slot] + Number(changed),
      };
    }
    return result;
  }
  private accept(plan: Comparison, head: string, base: Base) {
    for (const slot of slots) {
      if (
        this.records[slot].raw !== plan.next[slot].raw ||
        (this.failed.has(slot) && plan.next[slot].raw)
      )
        this.retain(slot, plan.next[slot]);
      this.latestTime = Math.max(this.latestTime, plan.remote[slot].time);
    }
    this.lastHead = head;
    this.pending = undefined;
    this.remember(base);
  }
  private packet(records: Records, base: Base) {
    return JSON.stringify({
      version: 1,
      owner: this.owner,
      weapons: [...this.unlocked],
      generations: { manual: base.manual?.generation, auto: base.auto?.generation },
      manual: JSON.parse(records.manual.raw ?? 'null'),
      auto: JSON.parse(records.auto.raw ?? 'null'),
    });
  }
  private needsUpload(plan: Comparison, unlocks: unknown[]) {
    return (
      [...this.unlocked].some((id) => !unlocks.includes(id)) ||
      slots.some((slot) => plan.next[slot].raw !== plan.remote[slot].raw)
    );
  }
  // Until all choices are confirmed keep the device and VK copies untouched.
  // Re-read the pointer before applying a decision made in an open dialog.
  async resolveConflicts(choices: SaveChoice) {
    const plan = this.pending;
    if (
      !this.cloud ||
      !plan ||
      this.resolving ||
      !this.writable() ||
      plan.conflicts.some((slot) => choices[slot] !== 'device' && choices[slot] !== 'vk')
    )
      return false;
    this.resolving = true;
    try {
      await this.queue;
      const { head, raw, epoch } = await this.cloud.read();
      if (
        !this.writable() ||
        epoch !== this.epoch ||
        !this.cacheUnchanged() ||
        head !== plan.head ||
        plan !== this.pending
      ) {
        this.reviewOutdated = true;
        this.notice = 'Запись снова изменилась. Перезапусти игру и сравни версии заново.';
        return false;
      }
      const { unlocks } = this.unpack(raw);
      this.recordWeapons(unlocks);
      const selected = { ...plan, next: { ...plan.next } };
      for (const slot of plan.conflicts)
        if (choices[slot] === 'vk') selected.next[slot] = plan.remote[slot];
      const base = await this.fingerprints(selected);
      if (!this.writable() || !this.cacheUnchanged()) {
        this.reviewOutdated = true;
        return false;
      }
      const pointer = this.needsUpload(selected, unlocks)
        ? await this.cloud.write(this.packet(selected.next, base), head, epoch)
        : head;
      if (!this.writable() || !this.cacheUnchanged()) {
        this.reviewOutdated = true;
        return false;
      }
      this.accept(selected, pointer, base);
      this.notice = this.failed.size
        ? 'Выбор сохранён в VK. Нет места для копии на устройстве.'
        : 'Выбранные записи сохранены в VK.';
      this.changed();
      return true;
    } catch {
      this.notice = 'VK не подтвердил запись. Проверь связь и повтори выбор.';
      return false;
    } finally {
      this.resolving = false;
    }
  }
  async start() {
    if (!this.cloud) {
      this.notice = 'Нет ID VK. Прогресс доступен только до закрытия игры.';
      return;
    }
    // Retire the old opt-in journal without reading it or touching other profiles.
    const prefix = 'vk:' + this.owner + ':raid-coin-';
    try {
      localStorage.removeItem(prefix + 'record-events');
      localStorage.removeItem(prefix + 'event-player');
    } catch {
      // Local storage can be blocked independently of session storage.
    }
    try {
      sessionStorage.removeItem(prefix + 'stats-v2');
      sessionStorage.removeItem(prefix + 'events-v1');
    } catch {
      // The browser will discard the tab's journal when the session ends.
    }
    // Consult the reset fence *before* importing any permanent weapons or saves.
    let remote;
    try {
      this.deviceKey = await resetKey('device:' + this.keys.manual);
      remote = await within(this.cloud.read(), 3500);
      this.epoch = remote.epoch;
      // If browser privacy settings prohibit clearing the old cache, use VK alone.
      this.useCache = this.alignDevice();
    } catch (error) {
      this.notice =
        error instanceof SaveFormatError
          ? unreadable
          : 'Нет синхронизации с VK. Проверь сеть и перезапусти игру.';
      try {
        this.epoch = localStorage.getItem(this.deviceKey) ?? '';
      } catch {
        // No local storage.
      }
    }
    if (this.deletionInterrupted) {
      this.locked = true;
      this.notice = 'Удаление прервано. Повтори его в настройках главного меню.';
      return;
    }
    if (this.useCache) {
      try {
        this.recordWeapons(JSON.parse(localStorage.getItem(this.unlockKey) ?? '[]'));
      } catch {
        /* No previous unlocks. */
      }
      for (const slot of slots) {
        try {
          this.cached[slot] = localStorage.getItem(this.keys[slot]);
          this.records[slot] = entry(this.cached[slot]);
          this.latestTime = Math.max(this.latestTime, this.records[slot].time);
        } catch {
          this.failed.add(slot);
        }
      }
      try {
        const base = JSON.parse(localStorage.getItem(this.syncKey) ?? '{}');
        for (const slot of slots)
          if (
            typeof base?.[slot]?.digest === 'string' &&
            Number.isSafeInteger(base[slot].generation)
          )
            this.base[slot] = base[slot];
      } catch {
        /* Legacy or unavailable sync metadata. */
      }
    }
    if (!remote) return;
    try {
      const { head, raw } = remote;
      const packet = this.unpack(raw);
      const plan = await this.compare(head, packet);
      const base = await this.fingerprints(plan, packet.remote);
      if (!this.cacheUnchanged() || !this.writable()) return;
      this.recordWeapons(packet.unlocks);
      for (const slot of slots) this.recordWeapons(this.read(slot)?.profile.weapons);
      this.persistWeapons();
      if (plan.conflicts.length) {
        this.pending = plan;
        this.notice = 'Записи отличаются. Выбери версию перед началом игры.';
        return;
      }
      this.accept(plan, head, base);
      if (this.needsUpload(plan, packet.unlocks)) this.schedule();
      else if (!this.useCache)
        this.notice = 'Доступны только сохранения VK. Проверь доступ к хранилищу браузера.';
      else this.notice = head ? 'Сохранения загружены из VK.' : '';
    } catch {
      this.notice = unreadable;
    }
  }
  save(slot: Slot, snapshot: Snapshot | null) {
    if (
      (this.pending && !this.inJourney()) ||
      this.resolving ||
      !this.writable() ||
      !this.cacheUnchanged()
    )
      return false;
    // A conflict detected during combat must not disable subsequent local
    // checkpoints. Compare the new snapshot again and defer the picker to home.
    this.pending = undefined;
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
        const { head, raw, epoch } = await this.cloud.read();
        if (epoch !== this.epoch || !this.writable()) {
          message = 'Данные игры изменились. Перезапусти игру для сверки.';
          return;
        }
        if (!this.cacheUnchanged()) {
          message = this.notice;
          return;
        }
        const packet = this.unpack(raw);
        const plan = await this.compare(head, packet);
        if (revision !== this.revision) return;
        if (plan.conflicts.length) {
          this.pending = plan;
          message = 'Запись в VK изменилась. Вернись в главное меню и сравни версии.';
          return;
        }
        if (
          this.lastHead !== head &&
          slots.some((slot) => plan.next[slot].raw !== this.records[slot].raw)
        ) {
          message = 'Запись в VK изменилась. Перезапусти игру для сверки.';
          return;
        }
        this.recordWeapons(packet.unlocks);
        const base = await this.fingerprints(plan);
        if (revision !== this.revision || !this.writable() || !this.cacheUnchanged()) {
          message = this.notice;
          return;
        }
        this.lastHead = this.needsUpload(plan, packet.unlocks)
          ? await this.cloud.write(this.packet(plan.next, base), head, this.epoch)
          : head;
        // A later queued save is based on this successful upload, even when its
        // local snapshot has already replaced the one that just reached VK.
        if (this.writable()) this.remember(base);
        this.cloudSaved = revision;
        message = 'Сохранено в VK.';
      } catch (error) {
        message =
          error instanceof SaveFormatError
            ? unreadable
            : this.failed.size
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
    return (
      revision === this.revision && revision === this.cloudSaved && revision > 0 && this.canPersist
    );
  }
  settled() {
    return this.queue;
  }
}
export const saves = new SaveSlots(account, PROFILE_KEY, localKey('raid-coin-auto-v1'));
