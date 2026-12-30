import bridge from '@vkontakte/vk-bridge';
import { gzip, Inflate } from 'pako';

const PART = 3400;
const MAX_PARTS = 16;
const MAX_BYTES = 196608;

export async function within<T>(operation: Promise<T>, ms = 2400): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('VK timeout')), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function get(keys: string[]) {
  const response = await within(bridge.send('VKWebAppStorageGet', { keys }));
  const values = new Map(response.keys.map((row) => [row.key, row.value]));
  return keys.map((key) => {
    const value = values.get(key);
    if (typeof value !== 'string') throw new Error('Missing VK storage response');
    return value;
  });
}

async function put(key: string, value: string) {
  const reply = await within(bridge.send('VKWebAppStorageSet', { key, value }));
  if (reply.result !== true) throw new Error('VK rejected save');
}

export class SaveFormatError extends Error {
  constructor() {
    super('Invalid or unsupported VK save');
  }
}

async function encode(raw: string) {
  const plain = new TextEncoder().encode(raw);
  if (plain.byteLength > MAX_BYTES) throw new Error('Save too large');
  let bytes: Uint8Array;
  // Keep the same gzip packet on both modern browsers and older WebViews.
  try {
    const stream = new Blob([plain]).stream().pipeThrough(new CompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    bytes = gzip(plain);
  }
  if (1 + Math.ceil(bytes.byteLength / 3) * 4 > PART * MAX_PARTS)
    throw new Error('Local save only');
  return 'g' + btoa(String.fromCharCode(...bytes));
}

function decode(encoded: string) {
  try {
    if (!/^[gu]/.test(encoded) || encoded.length > PART * MAX_PARTS) throw new SaveFormatError();
    const bytes = Uint8Array.from(atob(encoded.slice(1)), (c) => c.charCodeAt(0));
    const decoder = new TextDecoder('utf-8', { fatal: true });
    // Earlier WebViews wrote uncompressed UTF-8 packets.
    if (encoded[0] === 'u') return decoder.decode(bytes);

    // Decode locally without relying on DecompressionStream or another network
    // request. Stop at the same byte limit even if the packet expands further.
    const stream = new Inflate({ windowBits: 31, chunkSize: 16384 });
    let size = 0;
    let result = '';
    stream.onData = (chunk) => {
      size += chunk.length;
      if (size > MAX_BYTES) throw new SaveFormatError();
      result += decoder.decode(chunk, { stream: true });
    };
    if (!stream.push(bytes, true) || stream.err || !stream.ended || !size)
      throw new SaveFormatError();
    return result + decoder.decode();
  } catch {
    throw new SaveFormatError();
  }
}

// Only this opaque fence remains after erasure. Never store a player ID, date,
// save or equipment in it. An old client cannot republish a pre-erasure save.
export async function resetKey(scope: string) {
  const bytes = new TextEncoder().encode('os2-generation:' + scope);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return 'os2_reset_' + Array.from(new Uint8Array(digest, 0, 16), hex).join('');
}
function hex(n: number) {
  return n.toString(16).padStart(2, '0');
}
const spaceWrites = () => new Promise((resolve) => setTimeout(resolve, 360));

// One small record, or alternate two banks. Only publish the new pointer
// after reading back every part. Failed writes leave the previous bank live.
export class VkStorage {
  private key: string;
  constructor(owner: string) {
    this.key = 'os2_' + owner;
  }
  private async state() {
    const [head, epoch] = await get([this.key, await resetKey(this.key)]);
    if (epoch && !/^!?[a-f0-9]{32}$/.test(epoch)) throw new SaveFormatError();
    return { head, epoch };
  }
  async read() {
    const state = await this.state();
    const { head, epoch } = state;
    const prefix = epoch ? epoch + '.' : '';
    // An interrupted wipe, or a late write from a tab opened before the wipe.
    if (epoch.startsWith('!') || !head || !head.startsWith(prefix)) return { ...state, raw: '' };
    const payload = head.slice(prefix.length);
    if (!payload.startsWith('@')) return { ...state, raw: decode(payload) };
    const parts = /^@([ab]):(\d+):([a-z0-9]+)$/.exec(payload);
    if (!parts || +parts[2] < 1 || +parts[2] > MAX_PARTS) throw new SaveFormatError();
    const chunks = await get(
      Array.from({ length: +parts[2] }, (_, i) => this.key + '_' + parts[1] + i),
    );
    const tag = parts[3] + ':';
    if (chunks.some((s) => !s.startsWith(tag))) throw new SaveFormatError();
    return { ...state, raw: decode(chunks.map((s) => s.slice(tag.length)).join('')) };
  }
  private async check(head: string, epoch: string) {
    const stored = await this.state();
    if (stored.head !== head || stored.epoch !== epoch || epoch.startsWith('!'))
      throw new Error('VK save changed');
  }
  async erase() {
    const marker = await resetKey(this.key);
    const epoch = Array.from(crypto.getRandomValues(new Uint8Array(16)), hex).join('');
    const pending = '!' + epoch;
    await put(marker, pending);
    // Old banks can still contain an entire save even when the head is empty.
    const keys = [
      this.key,
      ...['a', 'b'].flatMap((bank) =>
        Array.from({ length: MAX_PARTS }, (_, i) => this.key + '_' + bank + i),
      ),
    ];
    const previous = await get(keys);
    for (const [i, key] of keys.entries()) {
      if (!previous[i]) continue;
      await spaceWrites();
      if ((await get([marker]))[0] !== pending) throw new Error('Reset interrupted');
      await put(key, '');
    }
    await spaceWrites();
    const [current, ...values] = await get([marker, ...keys]);
    if (current !== pending || values.some(Boolean)) throw new Error('VK data remains');
    await put(marker, epoch);
    await this.check('', epoch);
    return epoch;
  }
  async write(raw: string, previous: string, epoch: string) {
    const prefix = epoch ? epoch + '.' : '';

    const encoded = await encode(raw);
    let head = encoded;
    if (encoded.length > PART) {
      const bank = previous.startsWith(prefix + '@a') ? 'b' : 'a';
      const revision = crypto.getRandomValues(new Uint32Array(2)).join('');
      const chunks = Array.from({ length: Math.ceil(encoded.length / PART) }, (_, i) =>
        encoded.slice(i * PART, (i + 1) * PART),
      );
      if (chunks.length > MAX_PARTS) throw new Error('Save too large');
      const keys = chunks.map((_, i) => this.key + '_' + bank + i);
      const values = chunks.map((chunk) => revision + ':' + chunk);
      for (const [i, key] of keys.entries()) {
        if (i > 0) await spaceWrites();
        await this.check(previous, epoch);
        await put(key, values[i]);
      }
      const stored = await get(keys);
      if (stored.some((v, i) => v !== values[i])) throw new Error('Truncated save');
      head = '@' + bank + ':' + chunks.length + ':' + revision;
    }
    head = prefix + head;
    await this.check(previous, epoch);
    await put(this.key, head);
    await this.check(head, epoch);
    return head;
  }
}
