/** Direct renderer i18n runtime imports (no IPC round-trips). */

import { createI18n } from '@core/i18n/index';

let runtime = createI18n(null);

/** Replace the active compiled catalog runtime. */
export function setCatalog(catalog: Parameters<typeof createI18n>[0]): void {
  runtime = createI18n(catalog);
}

/** Translate a complete message via the shared core runtime. */
export function t(msgid: string, vars?: Record<string, string | number>): string {
  return runtime.t(msgid, vars);
}

/** Translate singular/plural message via the shared core runtime. */
export function tn(singular: string, plural: string, count: number): string {
  return runtime.tn(singular, plural, count);
}

export { runtime };
