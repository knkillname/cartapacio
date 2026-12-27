// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/src/App.vue';
import MainMenu from '../../src/renderer/src/components/MainMenu.vue';
import SearchView from '../../src/renderer/src/components/SearchView.vue';
import TasksView from '../../src/renderer/src/components/TasksView.vue';
import MonthCalendar from '../../src/renderer/src/components/MonthCalendar.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import {
  BUNDLED_CATALOG_LOCALES,
  i18nState,
  initializeRendererI18n,
  setLocaleCatalog,
  t,
  tf,
  tn
} from '../../src/renderer/src/i18n';
import { formatLocaleFileSize } from '../../src/core/i18n/index';
import type { IpcEvent } from '../../src/core/model/ipc.js';
import type { SystemAppearance } from '../../src/core/model/types.js';

function installAppBridge(options: { appearance?: SystemAppearance; localeResponse?: unknown }) {
  let listener: ((event: IpcEvent) => void) | null = null;
  const request = vi.fn(async (channel: string) => {
    if (channel === 'app:get-appearance') {
      return options.appearance ?? { dark: false, highContrast: false, textScale: 1 };
    }
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale')
      return options.localeResponse ?? { preferred: [], catalog: null };
    if (channel === 'notebook:get-snapshot') return null;
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    return {};
  });
  window.cartapacio = {
    platform: 'linux',
    appReady: vi.fn(),
    request: request as never,
    cancel: vi.fn(async () => true),
    onEvent: vi.fn((callback: (event: IpcEvent) => void) => {
      listener = callback;
      return () => undefined;
    }),
    resolveClose: vi.fn(),
    onBeforeClose: vi.fn(() => () => undefined),
    onOpenPath: vi.fn(() => () => undefined),
    onOpenPathError: vi.fn(() => () => undefined)
  };
  return {
    request,
    emit: (event: IpcEvent) => listener?.(event)
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
  setLocaleCatalog(null);
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-polarity');
  document.documentElement.removeAttribute('data-high-contrast');
});

afterEach(() => {
  setLocaleCatalog(null);
});

describe('appearance state and preload event wiring', () => {
  it('consumes initial appearance and appearance:changed events, applies tokens, and follows named theme polarity', async () => {
    const bridge = installAppBridge({
      appearance: {
        dark: true,
        highContrast: false,
        textScale: 1.25,
        accent: '#ff6600',
        foreground: '#eeeeee',
        background: '#101010'
      }
    });
    const wrapper = mount(App, { attachTo: document.body });
    await flushPromises();
    await flushPromises();
    const app = useAppStore();
    expect(bridge.request).toHaveBeenCalledWith('app:get-appearance');
    expect(app.appearance.dark).toBe(true);
    expect(app.appearance.textScale).toBe(1.25);
    const root = document.documentElement;
    expect(root.dataset.theme).toBe('automatic');
    expect(root.dataset.polarity).toBe('dark');
    expect(root.dataset.highContrast).toBe('false');
    expect(root.style.getPropertyValue('--cp-page-bg')).toBe('#101010');
    expect(root.style.getPropertyValue('--cp-body-size')).toBe('20px');

    bridge.emit({
      type: 'appearance:changed',
      data: { dark: false, highContrast: true, textScale: 1, accent: '#ff6600' }
    });
    await flushPromises();
    expect(app.appearance.highContrast).toBe(true);
    expect(root.dataset.polarity).toBe('light');
    expect(root.dataset.highContrast).toBe('true');
    expect(root.style.getPropertyValue('--cp-high-contrast')).toBe('1');
    expect(root.style.getPropertyValue('--cp-body-size')).toBe('16px');

    // Named dark theme switches chrome polarity even while system is light.
    app.handleAppearanceChanged({ dark: false, highContrast: false, textScale: 1 });
    app.setColorTheme('monokai');
    expect(root.dataset.theme).toBe('monokai');
    expect(root.dataset.polarity).toBe('dark');
    expect(root.style.getPropertyValue('--cp-page-bg')).toBe('#272822');
    // Named light theme switches chrome polarity even while system is dark.
    app.handleAppearanceChanged({ dark: true, highContrast: false, textScale: 1 });
    app.setColorTheme('github-light');
    expect(root.dataset.polarity).toBe('light');
    wrapper.unmount();
  });
});

describe('renderer i18n catalog loading and components', () => {
  it('loads bundled source catalogs for preferred locales and falls back safely to English', async () => {
    expect(BUNDLED_CATALOG_LOCALES.sort()).toEqual(['de', 'es', 'fr', 'it', 'pt_BR']);
    installAppBridge({
      localeResponse: { locale: 'en', catalog: null, preferred: ['es'] }
    });
    await initializeRendererI18n({ bridge: window.cartapacio });
    expect(i18nState.value.locale).toBe('es');
    expect(document.documentElement.lang).toBe('es');
    expect(t('Search Pages')).toBe('Buscar páginas');
    expect(t('Tasks')).toBe('Tareas');
    expect(t('Untranslated test message')).toBe('Untranslated test message');
    expect(tn('%1$s (and 1 more)', '%1$s (and %2$d more)', 2)).toBe('%1$s (y %2$d más)');

    const unknown = installAppBridge({
      localeResponse: { locale: 'en', catalog: null, preferred: ['xx'] }
    });
    await initializeRendererI18n({ bridge: window.cartapacio });
    expect(unknown.request).toHaveBeenCalledWith('app:get-locale');
    expect(i18nState.value.locale).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(t('Search Pages')).toBe('Search Pages');

    // Host-provided compiled catalog overrides the bundled source catalog.
    const override = installAppBridge({
      localeResponse: {
        locale: 'es',
        preferred: ['es'],
        catalog: {
          locale: 'es',
          headers: { 'Plural-Forms': 'nplurals=2; plural=(n != 1);' },
          entries: [
            { msgid: 'Search Pages', msgstr: ['Buscar desde catálogo'] },
            { msgid: 'One page', msgidPlural: '%d pages', msgstr: ['Una página', '%d páginas'] }
          ]
        }
      }
    });
    await initializeRendererI18n({ bridge: window.cartapacio });
    expect(override.request).toHaveBeenCalledWith('app:get-locale');
    expect(t('Search Pages')).toBe('Buscar desde catálogo');
    expect(t('Tasks')).toBe('Tasks');
  });

  it('translates shell menu and search/tasks placeholders after locale initialization', async () => {
    installAppBridge({
      localeResponse: { locale: 'es', catalog: null, preferred: ['es'] }
    });
    await initializeRendererI18n({ bridge: window.cartapacio });
    const menu = mount(MainMenu, { props: { hasNotebook: true, journalActive: false } });
    await menu.find('button[aria-haspopup="menu"]').trigger('click');
    const labels = menu.findAll('[role="menuitem"]').map((item) => item.text());
    expect(labels).toContain('Abrir cuaderno…');
    expect(labels).toContain('Configuración del cuaderno');
    expect(labels).toContain('Preferencias');

    const search = mount(SearchView);
    expect(search.find('h2').text()).toBe('Buscar páginas');
    expect(search.text()).toContain('Escribe para buscar títulos y contenido en este cuaderno');

    const tasks = mount(TasksView);
    expect(tasks.find('h2').text()).toBe('No hay tareas pendientes');
    expect(tasks.text()).toContain('Añade tareas a las páginas con - [ ]');

    // Newly added complete messages and accessible labels translate in the active catalog.
    expect(t('Page actions')).toBe('Acciones de la página');
    expect(tf('Rename %1$s', ['foto.png'])).toBe('Cambiar nombre de foto.png');
    expect(tf('Complete task: %1$s', ['Comprar leche'])).toBe('Completar tarea: Comprar leche');
    expect(t('Diagram could not be rendered')).toBe('No se pudo renderizar el diagrama');
    expect(t('Could not save page')).toBe('No se pudo guardar la página');
    expect(t('Delete %1$s')).toBe('Eliminar %1$s');

    const calendar = mount(MonthCalendar, {
      props: { year: 2026, month: 12, entries: ['2026-12-14'], selectedDate: null }
    });
    expect(calendar.find('.cp-calendar-title').text()).toContain('diciembre');
    expect(calendar.find('.cp-calendar-weekday').text()).not.toBe('Mon');
    const markedDay = calendar.find('[data-calendar-day="2026-12-14"]');
    expect(markedDay.attributes('aria-label')).toContain('2026-12-14');
    expect(markedDay.attributes('aria-label')).not.toContain('has entry');
    expect(markedDay.classes()).toContain('cp-calendar-day--entry');
    expect(formatLocaleFileSize(1536, 'es')).toBe('1,5 kB');
  });
});
