import bridge from '@vkontakte/vk-bridge';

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

async function encode(raw: string) {
  const data = new Blob([raw]);
  if (data.size > MAX_BYTES) throw new Error('Save too large');
  const zip =
    typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
  const bytes = zip
    ? await new Response(data.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
    : await data.arrayBuffer();
  if (bytes.byteLength > PART * MAX_PARTS * 0.75) throw new Error('Local save only');
  return (zip ? 'g' : 'u') + btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

async function decode(encoded: string) {
  if (!/^[gu]/.test(encoded) || encoded.length > PART * MAX_PARTS)
    throw new Error('Invalid encoding');
  const bytes = Uint8Array.from(atob(encoded.slice(1)), (c) => c.charCodeAt(0));
  if (encoded[0] === 'u') return new TextDecoder().decode(bytes);
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))
    .getReader();
  let size = 0;
  const decoder = new TextDecoder();
  let result = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) return result + decoder.decode();
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error('Oversized save');
    }
    result += decoder.decode(value, { stream: true });
  }
}

// One small record, or alternate two banks. Only publish the new pointer
// after reading back every part. Failed writes leave the previous bank live.
export class VkStorage {
  private key: string;
  constructor(owner: string) {
    this.key = 'os2_' + owner;
  }
  async read() {
    const [head] = await get([this.key]);
    if (!head) return { head, raw: '' };
    if (!head.startsWith('@')) return { head, raw: await decode(head) };
    const parts = /^@([ab]):(\d+):([a-z0-9]+)$/.exec(head);
    if (!parts || +parts[2] < 1 || +parts[2] > MAX_PARTS) throw new Error('Unknown manifest');
    const chunks = await get(
      Array.from({ length: +parts[2] }, (_, i) => this.key + '_' + parts[1] + i),
    );
    const prefix = parts[3] + ':';
    if (chunks.some((s) => !s.startsWith(prefix))) throw new Error('Incomplete VK save');
    return { head, raw: await decode(chunks.map((s) => s.slice(prefix.length)).join('')) };
  }
  async write(raw: string, previous: string) {
    const encoded = await encode(raw);
    let head = encoded;
    if (encoded.length > PART) {
      const bank = previous.startsWith('@a') ? 'b' : 'a';
      const revision = crypto.getRandomValues(new Uint32Array(2)).join('');
      const chunks = Array.from({ length: Math.ceil(encoded.length / PART) }, (_, i) =>
        encoded.slice(i * PART, (i + 1) * PART),
      );
      if (chunks.length > MAX_PARTS) throw new Error('Save too large');
      const keys = chunks.map((_, i) => this.key + '_' + bank + i);
      const values = chunks.map((chunk) => revision + ':' + chunk);
      for (const [i, key] of keys.entries()) {
        if (i > 0) await new Promise((resolve) => setTimeout(resolve, 360));
        await put(key, values[i]);
      }
      const stored = await get(keys);
      if (stored.some((v, i) => v !== values[i])) throw new Error('Truncated save');
      head = '@' + bank + ':' + chunks.length + ':' + revision;
    }
    if ((await get([this.key]))[0] !== previous) throw new Error('VK save changed');
    await put(this.key, head);
    if ((await get([this.key]))[0] !== head) throw new Error('VK save not confirmed');
    return head;
  }
}
