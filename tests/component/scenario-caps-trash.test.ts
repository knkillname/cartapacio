// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TrashDialog from '../../src/renderer/src/components/TrashDialog.vue';
import { formatLocaleDateTime, parsePoCatalog } from '../../src/core/i18n/index.js';
import { setLocaleCatalog, t } from '../../src/renderer/src/i18n/index';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';
import { useResourcesStore } from '../../src/renderer/src/stores/resources';
import { useTrashStore } from '../../src/renderer/src/stores/trash';
import type {
  NotebookSnapshotDto,
  PageReadResult,
  TrashEntryDto
} from '../../src/core/model/app.js';

function makeSnapshot(): NotebookSnapshotDto {
  return {
    workspaceId: 'ws-trash-caps' as never,
    rootDisplayPath: '/notebook',
    rootName: 'Notebook',
    generation: 1,
    pageCount: 1,
    config: {
      initialPage: null,
      ignoredFolders: [],
      journalFolder: 'Journal',
      pageTemplate: null,
      productivityLayout: {
        inbox: null,
        actions: null,
        waiting: null,
        someday: null,
        projectsFolder: null
      },
      capabilityOverrides: {},
      pluginOverrides: {},
      diagnostics: [],
      activeFeatures: ['tables'],
      activePlugins: ['tasks-explorer', 'journal'],
      capabilityOverrideIds: [],
      pluginOverrideIds: []
    },
    pages: [
      {
        basePath: 'Current' as never,
        contentPath: 'Current.md' as never,
        name: 'Current',
        title: 'Current',
        pending: false,
        hasContentFile: true,
        subpages: []
      }
    ]
  };
}

function trashEntries(): TrashEntryDto[] {
  return [
    {
      id: 'old-page',
      kind: 'page',
      notebookRoot: '/notebook',
      pageBase: 'Old Page',
      resourcePath: null,
      label: 'Old Page',
      deletedAt: '2026-12-20T10:00:00Z'
    },
    {
      id: 'new-resource',
      kind: 'resource',
      notebookRoot: '/notebook',
      pageBase: 'Current',
      resourcePath: 'Current/diagram.png',
      label: 'diagram.png',
      deletedAt: '2026-12-22T12:30:00Z'
    }
  ];
}

function installBridge(options: { failDelete?: boolean } = {}) {
  const request = vi.fn(async (channel: string) => {
    if (channel === 'app:get-appearance') return { dark: false, highContrast: false, textScale: 1 };
    if (channel === 'app:get-platform-capabilities') return {};
    if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
    if (channel === 'notebook:get-snapshot') {
      return {
        snapshot: makeSnapshot(),
        opened: { basePath: 'Current' as never, contentPath: 'Current.md' as never, draft: false },
        notices: []
      };
    }
    if (channel === 'notebook:list-recent') return { entries: [] };
    if (channel === 'recovery:list') return { snapshots: [] };
    if (channel === 'links:classify') return {};
    if (channel === 'pages:read') {
      return {
        kind: 'content',
        contentPath: 'Current.md' as never,
        basePath: 'Current' as never,
        title: 'Current',
        displayTitle: 'Current',
        body: '# Current\n',
        created: '2026-01-01T00:00:00Z',
        updated: '2026-01-01T00:00:00Z',
        baseline: { hash: 'h', size: 10, mtimeMs: 1, exists: true }
      } satisfies PageReadResult;
    }
    if (channel === 'resources:list') return [];
    if (channel === 'pages:delete' || channel === 'resources:delete') {
      if (options.failDelete) {
        throw new Error('Could not persist deleted item to Trash: EACCES');
      }
    }
    if (channel === 'trash:list') return { entries: trashEntries() };
    return {};
  });
  window.cartapacio = {
    platform: 'linux',
    appReady: vi.fn(),
    request: request as never,
    cancel: vi.fn(async () => true),
    onEvent: vi.fn(() => () => undefined),
    resolveClose: vi.fn(),
    onBeforeClose: vi.fn(() => () => undefined),
    onOpenPath: vi.fn(() => () => undefined),
    onOpenPathError: vi.fn(() => () => undefined)
  };
  return request;
}

async function settle(): Promise<void> {
  await flushPromises();
  await nextTick();
  await nextTick();
}

beforeEach(() => {
  setActivePinia(createPinia());
  setLocaleCatalog(null);
  document.body.innerHTML = '';
  document.documentElement.lang = 'en';
});
afterEach(() => {
  setLocaleCatalog(null);
});

describe('trash dialog localization and accessibility scenarios', () => {
  it('exposes complete translated labels, accessible names, focus order, and confirm prompts in every shipped locale', async () => {
    const locales = ['en', 'es', 'fr', 'de', 'pt_BR', 'it'] as const;
    for (const locale of locales) {
      if (locale === 'en') setLocaleCatalog(null);
      else {
        const catalog = parsePoCatalog(
          readFileSync(`po/${locale}/LC_MESSAGES/cartapacio.po`, 'utf8'),
          locale
        );
        setLocaleCatalog(catalog);
      }
      setActivePinia(createPinia());
      document.body.innerHTML = '';
      const entries = trashEntries();
      const trash = useTrashStore();
      trash.entries = [entries[1]!, entries[0]!];
      trash.dialogOpen = true;
      const wrapper = mount(TrashDialog, { attachTo: document.body });
      await settle();
      const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement;
      expect(dialog, locale).toBeTruthy();
      expect(dialog.getAttribute('aria-label')).toBe(t('Trash'));
      if (locale !== 'en') expect(t('Trash')).not.toBe('Trash');
      const rows = Array.from(document.body.querySelectorAll('.cp-trash-row'));
      expect(rows, locale).toHaveLength(2);
      const resourceTime = formatLocaleDateTime(entries[1]!.deletedAt, locale);
      const pageTime = formatLocaleDateTime(entries[0]!.deletedAt, locale);
      const firstLabel = rows[0]!.getAttribute('aria-label') ?? '';
      expect(firstLabel).toContain(`${t('Resource')}: diagram.png`);
      expect(firstLabel).toContain('/notebook');
      expect(firstLabel).toContain('Current/diagram.png');
      expect(firstLabel).toContain(resourceTime);
      expect(rows[0]!.textContent).toContain(t('Resource'));
      expect(rows[0]!.textContent).toContain('diagram.png');
      expect(rows[0]!.textContent).toContain('Current/diagram.png');
      expect(rows[0]!.textContent).toContain(resourceTime);
      const secondLabel = rows[1]!.getAttribute('aria-label') ?? '';
      expect(secondLabel).toContain(`${t('Page')}: Old Page`);
      expect(secondLabel).toContain(pageTime);
      expect(rows[1]!.textContent).toContain(t('Page'));
      expect(rows[1]!.textContent).toContain('Old Page');
      expect(rows[1]!.textContent).toContain(pageTime);
      const restoreButtons = rows.map((row) => row.querySelector('button') as HTMLButtonElement);
      expect(restoreButtons[0]!.textContent?.trim()).toBe(t('Restore'));
      expect(restoreButtons[0]!.textContent?.trim()).not.toBe('');
      const footerButtons = Array.from(
        dialog.querySelectorAll('.cp-modal-footer button')
      ) as HTMLButtonElement[];
      expect(footerButtons.map((button) => button.textContent?.trim())).toEqual([
        t('Close'),
        t('Empty Trash')
      ]);
      expect(document.activeElement).toBe(restoreButtons[0]);

      const deleteButton = rows[0]!.querySelectorAll('button')[1] as HTMLButtonElement;
      expect(deleteButton.textContent?.trim()).toBe(t('Delete'));
      deleteButton.click();
      await settle();
      const confirm = Array.from(document.body.querySelectorAll('[role="dialog"]')).find(
        (candidate) => candidate.getAttribute('aria-label') === t('Delete Permanently?')
      ) as HTMLElement;
      expect(confirm, locale).toBeTruthy();
      const confirmButtons = Array.from(confirm.querySelectorAll('.cp-modal-footer button')).map(
        (button) => button.textContent?.trim()
      );
      expect(confirmButtons).toEqual([t('Cancel'), t('Delete Permanently')]);
      expect(confirm.querySelector('.cp-button--destructive')).toBeTruthy();
      expect(document.activeElement?.textContent?.trim()).toBe(t('Cancel'));
      confirm.parentElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
      await settle();
      expect(
        Array.from(document.body.querySelectorAll('[role="dialog"]')).some(
          (candidate) => candidate.getAttribute('aria-label') === t('Delete Permanently?')
        )
      ).toBe(false);
      wrapper.unmount();
    }
  });
});

describe('trash persistence failure feedback scenarios', () => {
  it('shows an error toast and keeps the page and resource state when Trash persistence fails', async () => {
    installBridge({ failDelete: true });
    const notebook = useNotebookStore();
    await notebook.initialize();
    const app = useAppStore();
    const activePath = notebook.activeContentPath;
    const pageResult = await notebook.deletePage('Current');
    expect(pageResult).toBeNull();
    expect(notebook.activeContentPath).toBe(activePath);
    expect(notebook.activePage).not.toBeNull();
    expect(app.toasts.at(-1)).toMatchObject({
      kind: 'error',
      message: 'Could not persist deleted item to Trash: EACCES'
    });

    const resources = useResourcesStore();
    await resources.open();
    await resources.remove('diagram.png');
    expect(app.toasts.at(-1)).toMatchObject({
      kind: 'error',
      message: 'Could not persist deleted item to Trash: EACCES'
    });
    expect(notebook.contentView).toBe('resources');
  });
});
