import assert from 'node:assert/strict';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createServer } from 'vite';

const values = new Map();
const head = 'os2_287';
const nativeZip = globalThis.CompressionStream;
const nativeUnzip = globalThis.DecompressionStream;
const bytes = (buf) => 'g' + buf.toString('base64');
const plain = (text) => 'u' + Buffer.from(text).toString('base64');
const vite = await createServer({
  configFile: false,
  mode: 'vk',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
  ssr: { noExternal: ['@vkontakte/vk-bridge'] },
  plugins: [
    {
      name: 'test-vk-codec',
      enforce: 'pre',
      resolveId(id) {
        if (id === '@vkontakte/vk-bridge') return '\0memory-storage';
      },
      load(id) {
        if (id === '\0memory-storage') return 'export default {send:globalThis.mockVK}';
      },
    },
  ],
});
globalThis.mockVK = async (method, args) => {
  if (method === 'VKWebAppStorageGet') {
    return { keys: args.keys.map((key) => ({ key, value: values.get(key) ?? '' })) };
  }
  assert.equal(method, 'VKWebAppStorageSet');
  assert.ok(args.value.length < 4096);
  values.set(args.key, args.value);
  return { result: true };
};

try {
  const { VkStorage, SaveFormatError } = await vite.ssrLoadModule(
    '/src/game/persistence/VkStorage.ts',
  );
  const storage = new VkStorage('287');
  const old = JSON.stringify({ owner: '287', manual: 'Печать № 7', auto: 'Последний костёр' });
  const large = 'а'.repeat(8191) + '🐾' + 'Путь домой'.repeat(6900);
  const read = async (packet, expected) => {
    values.set(head, packet);
    assert.equal((await storage.read()).raw, expected);
  };

  // A save made on a modern desktop must work on a WebView with no stream APIs.
  const compressed = await storage.write(old, '', '');
  assert.equal(gunzipSync(Buffer.from(compressed.slice(1), 'base64')).toString(), old);
  globalThis.DecompressionStream = undefined;
  await read(compressed, old);
  globalThis.CompressionStream = undefined;
  await read(plain(old), old);
  const incoming = gzipSync(large);
  await read(bytes(incoming), large);
  const packet = await storage.write(large + '!', values.get(head), '');
  assert.equal(packet[0], 'g');
  assert.equal(gunzipSync(Buffer.from(packet.slice(1), 'base64')).toString(), large + '!');
  globalThis.CompressionStream = class {
    constructor() {
      throw new Error('gzip unavailable');
    }
  };
  assert.ok((await storage.write(old, packet, '')).startsWith('g'));
  globalThis.CompressionStream = nativeZip;
  globalThis.DecompressionStream = nativeUnzip;
  assert.equal((await storage.read()).raw, old);

  // Check existing uncompressed multipart records as well as the byte boundary.
  const historic = plain('руны'.repeat(500));
  values.set(head + '_a0', 'v7:' + historic.slice(0, 3400));
  values.set(head + '_a1', 'v7:' + historic.slice(3400));
  await read('@a:2:v7', 'руны'.repeat(500));
  const limit = 196608;
  await read(bytes(gzipSync('x'.repeat(limit))), 'x'.repeat(limit));
  const damaged = Buffer.from(incoming);
  damaged[damaged.length - 8] ^= 1;
  for (const invalid of [
    'g%',
    'g',
    'zAAA',
    'u/w==',
    '@a:3:v7',
    '@x:1:v7',
    bytes(damaged),
    bytes(incoming.subarray(0, incoming.length - 7)),
    bytes(gzipSync('x'.repeat(limit + 1))),
    bytes(Buffer.concat([gzipSync('x'.repeat(limit)), gzipSync('y')])),
  ]) {
    values.set(head, invalid);
    await assert.rejects(storage.read(), SaveFormatError);
    assert.equal(values.get(head), invalid);
  }
  await assert.rejects(storage.write('я'.repeat(limit / 2 + 1), values.get(head), ''), /too large/);
  console.log(
    'VK saves: native gzip, WebView fallback, UTF-8, plain and multipart, size and integrity OK',
  );
} finally {
  globalThis.CompressionStream = nativeZip;
  globalThis.DecompressionStream = nativeUnzip;
  delete globalThis.mockVK;
  await vite.close();
}
