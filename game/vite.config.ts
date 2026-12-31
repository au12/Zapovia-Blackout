import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const version = readFileSync(new URL('../VERSION', import.meta.url), 'utf8').trim();

export default defineConfig({
  // relative URLs, so the build runs from any folder on GitHub Pages
  base: './',
  define: { __VERSION__: JSON.stringify(version) },
  build: { outDir: '../docs/play', emptyOutDir: true, target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 6000 },
  test: { include: ['tests/**/*.test.ts', 'src/**/*.test.ts'], testTimeout: 60000, maxWorkers: 1 },
});
