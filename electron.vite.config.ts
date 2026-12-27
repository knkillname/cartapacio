/** Electron main/preload/renderer build config; main bundles runtime npm dependencies. */
import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {
    build: {
      externalizeDeps: false,
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/electron/main/index.ts'),
          worker: resolve(__dirname, 'src/electron/main/jobs/worker-entry.ts'),
          mcp: resolve(__dirname, 'src/mcp/index.ts')
        },
        external: ['electron', /^electron\//, /^node:/]
      }
    },
    resolve: {
      alias: { '@core': resolve(__dirname, 'src/core') }
    }
  },
  preload: {
    build: {
      rollupOptions: {
        input: resolve(__dirname, 'src/electron/preload/index.ts'),
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    build: {
      rollupOptions: {
        input: resolve(__dirname, 'src/renderer/index.html')
      }
    },
    resolve: {
      alias: {
        '@core': resolve(__dirname, 'src/core'),
        '@renderer': resolve(__dirname, 'src/renderer/src')
      }
    },
    plugins: [vue()]
  }
});
