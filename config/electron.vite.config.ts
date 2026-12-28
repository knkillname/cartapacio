/** Electron main/preload/renderer build config; main bundles runtime npm dependencies. */
import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'electron-vite';

const projectRoot = resolve(__dirname, '..');

export default defineConfig({
  main: {
    build: {
      externalizeDeps: false,
      rollupOptions: {
        input: {
          index: resolve(projectRoot, 'src/electron/main/index.ts'),
          worker: resolve(projectRoot, 'src/electron/main/jobs/worker-entry.ts'),
          mcp: resolve(projectRoot, 'src/mcp/index.ts')
        },
        external: ['electron', /^electron\//, /^node:/]
      }
    },
    resolve: {
      alias: { '@core': resolve(projectRoot, 'src/core') }
    }
  },
  preload: {
    build: {
      rollupOptions: {
        input: resolve(projectRoot, 'src/electron/preload/index.ts'),
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    root: resolve(projectRoot, 'src/renderer'),
    build: {
      rollupOptions: {
        input: resolve(projectRoot, 'src/renderer/index.html')
      }
    },
    resolve: {
      alias: {
        '@core': resolve(projectRoot, 'src/core'),
        '@renderer': resolve(projectRoot, 'src/renderer/src')
      }
    },
    plugins: [vue()]
  }
});
