import { defineConfig } from 'vite';

export default defineConfig({
  // Keep Phaser on the same transform path in development and production.
  optimizeDeps: { exclude: ['phaser'] },
  plugins: [
    {
      name: 'phaser-webgl-texture-index',
      enforce: 'pre',
      transform(code, id) {
        if (!id.split('?')[0].endsWith('/phaser/dist/phaser.esm.js')) return;
        // Phaser 4.2.1 compares an interpolated float to exact integer sampler IDs.
        // Rounding errors on rotated quads can select no sampler, leaving holes
        // in the warning. Keep batching and select the nearest texture slot.
        const patched = code
          .replace('outTexDatum == 0.0', 'outTexDatum < 0.5')
          .replace('outTexDatum == float(INDEX)', 'abs(outTexDatum - float(INDEX)) < 0.5');
        if (patched !== code) return { code: patched, map: null };
      },
    },
  ],
  // Relative asset paths make the build work both at a custom domain
  // and at https://username.github.io/repository-name/.
  base: './',
  server: {
    host: true,
  },
});
