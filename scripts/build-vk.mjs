import { build } from 'vite';
import { readFile, appendFile } from 'node:fs/promises';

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
