/// <reference types="vite/client" />

import type { CartapacioBridge } from '../../core/model/ipc.js';

declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<Record<string, never>, Record<string, never>, unknown>;
  export default component;
}

declare module '*.po?raw' {
  const content: string;
  export default content;
}

declare global {
  interface Window {
    cartapacio?: CartapacioBridge;
  }
}
