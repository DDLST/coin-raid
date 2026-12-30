import { build } from 'vite';
import { readFile, appendFile, readdir } from 'node:fs/promises';

await build({
  mode: 'vk',
  build: { outDir: 'docs/vk', emptyOutDir: true, assetsInlineLimit: 0 },
});
for (const file of [
  'LICENSE',
  'node_modules/phaser/LICENSE.md',
  'node_modules/pako/LICENSE',
  'node_modules/@vkontakte/vk-bridge/LICENSE',
]) {
  const license = await readFile(file, 'utf8');
  await appendFile('docs/vk/index.html', '\n<!-- ' + license + ' -->\n');
}

// Check the shipped modules too. Lazy chunks are loaded only after game start.
const assets = await readdir('docs/vk/assets');
const entries = [
  'index.html',
  ...assets.filter((f) => /\.(js|css|svg)$/.test(f)).map((f) => 'assets/' + f),
];
const forbidden =
  /metrika|reachGoal|webvisor|sendBeacon|google-analytics|googletagmanager|ymaps\.|appmetrica|mc\.yandex|top-fwz1|sentry\.io|posthog|telemetry-|stats-copy|recording_enabled/i;
const literals = new Set([
  'http://www.w3.org/1999/xhtml',
  'http://www.w3.org/2000/svg',
  'https://phaser.io',
  'https://phaser.io/',
]);
for (const file of entries) {
  const text = await readFile('docs/vk/' + file, 'utf8');
  if (forbidden.test(text)) throw new Error('Unexpected analytics marker in ' + file);
  // The bundled engine includes a banner and DOM namespace identifiers.
  for (const [url] of text.matchAll(/(?:https?|wss?):\/\/[^\s>"'`)]*/gi)) {
    if (!literals.has(url)) throw new Error('Review external address in ' + file);
  }
}
console.log('VK: checked ' + entries.length + ' files for analytics markers and external URLs');
