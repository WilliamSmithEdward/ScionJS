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
