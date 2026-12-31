import path from 'node:path';
import { defineConfig } from 'vitest/config';
import { starfallVite } from 'starfallcss/vite';

export default defineConfig({
  root: 'demo',
  base: './',
  publicDir: 'public',
  resolve: {
    preserveSymlinks: true,
    alias: {
      scionjs: path.resolve(import.meta.dirname, 'src/index.js'),
    },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(import.meta.dirname, 'demo/index.html'),
        atelier: path.resolve(import.meta.dirname, 'demo/apps/atelier/index.html'),
        dispatch: path.resolve(import.meta.dirname, 'demo/apps/dispatch/index.html'),
        apothecary: path.resolve(import.meta.dirname, 'demo/apps/apothecary/index.html'),
        loom: path.resolve(import.meta.dirname, 'demo/apps/loom/index.html'),
        exchange: path.resolve(import.meta.dirname, 'demo/apps/exchange/index.html'),
        darkroom: path.resolve(import.meta.dirname, 'demo/apps/darkroom/index.html'),
        harbor: path.resolve(import.meta.dirname, 'demo/apps/harbor/index.html'),
        folio: path.resolve(import.meta.dirname, 'demo/apps/folio/index.html'),
        foundry: path.resolve(import.meta.dirname, 'demo/apps/foundry/index.html'),
        terra: path.resolve(import.meta.dirname, 'demo/apps/terra/index.html'),
      },
    },
  },
  plugins: [
    starfallVite({
      dts: true,
      augmentHelper: false,
    }),
  ],
  test: {
    root: '.',
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
  },
});
