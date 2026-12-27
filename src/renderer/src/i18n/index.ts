/** Renderer i18n runtime: bundled source catalogs plus optional compiled override. */

import { shallowRef } from 'vue';
import {
  catalogForLocales,
  createI18n,
  parseCatalogJson,
  parsePoCatalog,
  type I18n,
  type LocaleCatalog
} from '@core/i18n/index';
import type { CartapacioBridge } from '@core/model/ipc';
import esRaw from '../../../../po/es/LC_MESSAGES/cartapacio.po?raw';
import frRaw from '../../../../po/fr/LC_MESSAGES/cartapacio.po?raw';
import deRaw from '../../../../po/de/LC_MESSAGES/cartapacio.po?raw';
import ptBrRaw from '../../../../po/pt_BR/LC_MESSAGES/cartapacio.po?raw';
import itRaw from '../../../../po/it/LC_MESSAGES/cartapacio.po?raw';

const bundledCatalogs: Readonly<Record<string, LocaleCatalog>> = {
  es: parsePoCatalog(esRaw, 'es'),
  fr: parsePoCatalog(frRaw, 'fr'),
  de: parsePoCatalog(deRaw, 'de'),
  pt_BR: parsePoCatalog(ptBrRaw, 'pt_BR'),
  it: parsePoCatalog(itRaw, 'it')
};

/** Reactive active runtime; changes re-render components calling t/tn helpers. */
export const i18nState = shallowRef<I18n>(createI18n(null));

/** Install one catalog (or null for English fallback) and update document language. */
export function setLocaleCatalog(catalog: LocaleCatalog | null): void {
  i18nState.value = createI18n(catalog);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = (catalog?.locale ?? 'en').replace(/_/gu, '-');
  }
}

/** Translate a complete message using the active renderer catalog. */
export function t(msgid: string, vars?: Record<string, string | number>): string {
  return i18nState.value.t(msgid, vars);
}

/** Translate a plural message using the active renderer catalog plural rules. */
export function tn(singular: string, plural: string, count: number): string {
  return i18nState.value.tn(singular, plural, count);
}

/** Format a positional placeholder message using the active catalog. */
export function tf(msgid: string, args: readonly (string | number)[]): string {
  return i18nState.value.tf(msgid, args);
}

/** Format a count-dependent positional message using the active catalog. */
export function tnf(singular: string, plural: string, count: number): string {
  return i18nState.value.tnf(singular, plural, count);
}

function browserLocales(): string[] {
  if (typeof navigator === 'undefined') return [];
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return [...navigator.languages];
  }
  return navigator.language ? [navigator.language] : [];
}

/** Initialize renderer localization before mounting the Vue interface. */
export async function initializeRendererI18n(
  options: {
    bridge?: CartapacioBridge | null | undefined;
    fallbackLocales?: readonly string[];
  } = {}
): Promise<I18n> {
  const bridge =
    options.bridge ?? (typeof window !== 'undefined' ? (window.cartapacio ?? null) : null);
  let preferred = options.fallbackLocales ? [...options.fallbackLocales] : browserLocales();
  let catalog: LocaleCatalog | null = null;
  if (bridge) {
    try {
      const response = await bridge.request<{
        locale?: string;
        catalog?: LocaleCatalog | null;
        preferred?: string[];
      }>('app:get-locale');
      if (response && Array.isArray(response.preferred) && response.preferred.length > 0) {
        preferred = response.preferred;
      }
      if (response?.catalog) catalog = parseCatalogJson(response.catalog) ?? response.catalog;
    } catch {
      // host locale is optional; bundled source catalogs and English fallback remain
    }
  }
  if (!catalog) catalog = catalogForLocales(bundledCatalogs, preferred);
  setLocaleCatalog(catalog);
  return i18nState.value;
}

/** Exposed for tests and diagnostics: bundled catalog ids loaded from source PO files. */
export const BUNDLED_CATALOG_LOCALES = Object.keys(bundledCatalogs);
