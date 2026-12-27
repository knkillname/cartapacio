import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('cartapacio', {
  platform: process.platform
});
