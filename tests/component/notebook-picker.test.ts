// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import NotebookPickerDialog from '../../src/renderer/src/components/NotebookPickerDialog.vue';
import RecentNotebooksDialog from '../../src/renderer/src/components/RecentNotebooksDialog.vue';
import { useNotebookStore } from '../../src/renderer/src/stores/notebook';

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('HIG notebook picker dialog', () => {
  it('offers localized Folder and ZIP choices for open and chooses ZIP', async () => {
    const wrapper = mount(NotebookPickerDialog, {
      props: { open: true, mode: 'open' },
      attachTo: document.body
    });
    await flushPromises();
    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.getAttribute('aria-label')).toBe('Open Notebook');
    const buttons = Array.from(dialog.querySelectorAll('button'));
    expect(buttons.map((button) => button.textContent?.replace('→', '').trim())).toEqual([
      'Folder…',
      'ZIP Notebook…',
      'Cancel'
    ]);
    expect(document.activeElement?.textContent).toContain('Folder…');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPromises();
    expect(wrapper.emitted('close')).toBeTruthy();
    const closes = wrapper.emitted('close')!.length;
    buttons[1]!.click();
    await flushPromises();
    expect(wrapper.emitted('choose')).toEqual([['zip']]);
    buttons[2]!.click();
    await flushPromises();
    expect(wrapper.emitted('close')!.length).toBe(closes + 1);
    wrapper.unmount();

    const create = mount(NotebookPickerDialog, {
      props: { open: true, mode: 'new' },
      attachTo: document.body
    });
    await flushPromises();
    const newDialog = document.body.querySelector('[role="dialog"]') as HTMLElement;
    expect(newDialog.getAttribute('aria-label')).toBe('New Notebook');
    expect(newDialog.textContent).toContain('New Folder Notebook…');
    expect(newDialog.textContent).toContain('New ZIP Notebook…');
    create.unmount();
  });

  it('shows folder and ZIP archives in the recent notebook picker with paths', async () => {
    const wrapper = mount(RecentNotebooksDialog, {
      props: {
        open: true,
        entries: [
          { root: '/notes/Travel.zip', name: 'Travel' },
          { root: '/notes/Work', name: 'Work' }
        ]
      },
      attachTo: document.body
    });
    await flushPromises();
    const rows = Array.from(document.body.querySelectorAll<HTMLButtonElement>('.cp-recent-row'));
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('Travel');
    expect(rows[0]?.textContent).toContain('/notes/Travel.zip');
    expect(rows[1]?.textContent).toContain('Work');
    expect(rows[1]?.textContent).toContain('/notes/Work');
    rows[0]!.click();
    await flushPromises();
    expect(wrapper.emitted('select')).toEqual([['/notes/Travel.zip']]);
    wrapper.unmount();
  });

  it('requests the host ZIP dialog only after the user chooses ZIP', async () => {
    const request = vi.fn(async (channel: string) => {
      if (channel === 'notebook:open-dialog') return null;
      if (channel === 'app:get-locale') return { locale: 'en', catalog: null, preferred: [] };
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
    const notebook = useNotebookStore();
    notebook.requestNotebookDialog('open');
    expect(notebook.notebookChooserMode).toBe('open');
    expect(request).not.toHaveBeenCalledWith('notebook:open-dialog', expect.anything(), undefined);
    await notebook.chooseNotebookKind('zip');
    expect(notebook.notebookChooserMode).toBeNull();
    expect(request).toHaveBeenCalledWith('notebook:open-dialog', { kind: 'zip' }, undefined);
  });
});
