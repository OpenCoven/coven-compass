import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.env.COMPASS_UI_OUT_DIR ?? path.resolve(here, '../dist/ui');
const target = process.env.COMPASS_UI_TARGET ?? 'kit';
const names = { entryFileNames: '[name].js', chunkFileNames: '[name].js', assetFileNames: '[name][extname]' };

// The build is committed under dist/ui/ (AGENTS.md, "UI stack"); build.mjs runs both targets.
// Stable file names keep diffs readable and let check-generated.mjs compare a fresh build byte for byte.
// - kit: the ui/kit.html preview page, as ES modules.
// - islands: one classic script (IIFE) and one stylesheet for dist/index.html, so the islands mount
//   before the vanilla scripts that follow them run.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(here, 'src') } },
  define: target === 'islands' ? { 'process.env.NODE_ENV': JSON.stringify('production') } : {},
  build: target === 'islands' ? {
    outDir,
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: path.resolve(here, 'src/islands/main.tsx'),
      formats: ['iife'],
      name: 'CompassIslands',
      fileName: () => 'islands.js',
      cssFileName: 'islands',
    },
    rollupOptions: { output: { entryFileNames: 'islands.js', assetFileNames: '[name][extname]' } },
  } : {
    outDir,
    emptyOutDir: true,
    sourcemap: false,
    modulePreload: { polyfill: false },
    rollupOptions: { input: { kit: path.resolve(here, 'kit.html') }, output: names },
  },
});
