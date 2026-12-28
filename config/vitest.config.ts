import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

const projectRoot = resolve(__dirname, '..');

export default defineConfig({
  root: projectRoot,
  plugins: [vue()],
  resolve: {
    alias: {
      '@core': resolve(projectRoot, 'src/core'),
      '@renderer': resolve(projectRoot, 'src/renderer/src')
    }
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30000,
    reporters: ['default', ['json', { outputFile: 'out/test-results/vitest.json' }]]
  }
});
