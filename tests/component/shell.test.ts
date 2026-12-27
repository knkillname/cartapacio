// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it } from 'vitest';
import ModalDialog from '../../src/renderer/src/components/ModalDialog.vue';
import Banner from '../../src/renderer/src/components/Banner.vue';
import ToastHost from '../../src/renderer/src/components/ToastHost.vue';
import SwitchRow from '../../src/renderer/src/components/SwitchRow.vue';
import TextField from '../../src/renderer/src/components/TextField.vue';
import AppShell from '../../src/renderer/src/components/AppShell.vue';
import PopoverMenu from '../../src/renderer/src/components/PopoverMenu.vue';
import { useAppStore } from '../../src/renderer/src/stores/app';
import { applyThemeToDocument } from '../../src/renderer/src/theme/applyTheme';
import {
  actionForKeyboardEvent,
  shortcutCombo
} from '../../src/renderer/src/composables/useShortcuts';
import { useSurfaceAccessKeys } from '../../src/renderer/src/composables/useAccessKeys';

beforeEach(() => {
  setActivePinia(createPinia());
  document.body.innerHTML = '';
});

describe('Vue HIG primitives', () => {
  it('renders accessible shell regions and conditional slots', () => {
    const wrapper = mount(AppShell, {
      props: { sidebarCollapsed: false, tocOpen: true },
      slots: {
        header: '<button id="h">Header</button>',
        banners: '<div id="banner">Banner</div>',
        sidebar: '<nav id="side">Pages</nav>',
        default: '<article id="content">Body</article>',
        contents: '<div id="toc">Contents</div>'
      }
    });
    expect(wrapper.find('header').attributes('role')).toBe('banner');
    expect(wrapper.find('aside[aria-label="Notebook"]').exists()).toBe(true);
    expect(wrapper.find('main').text()).toContain('Body');
    expect(wrapper.find('aside[aria-label="Contents"]').text()).toContain('Contents');
    expect(wrapper.find('#banner').exists()).toBe(true);
  });

  it('focuses initial control, traps Tab, closes on Esc, and restores focus', async () => {
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    const wrapper = mount(ModalDialog, {
      props: { open: true, title: 'Test Dialog' },
      slots: {
        default:
          '<button id="first">First</button><button id="second" data-autofocus>Second</button>',
        footer: '<button id="cancel">Cancel</button><button id="ok">OK</button>'
      },
      attachTo: document.body
    });
    await nextTick();
    await nextTick();
    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Test Dialog');
    expect(document.activeElement?.id).toBe('second');
    document.getElementById('ok')?.focus();
    void dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement?.id).toBe('first');
    document.getElementById('first')?.focus();
    void dialog.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })
    );
    expect(document.activeElement?.id).toBe('ok');
    void dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(wrapper.emitted('close')).toHaveLength(1);
    await wrapper.setProps({ open: false });
    await nextTick();
    expect(document.activeElement).toBe(outside);
    wrapper.unmount();
  });

  it('renders banner roles and toasts with actions from the app store', async () => {
    const error = mount(Banner, {
      props: { kind: 'error', title: 'Save failed', message: 'Disk full' },
      slots: { actions: '<button>Retry</button>' }
    });
    expect(error.attributes('role')).toBe('alert');
    expect(error.text()).toContain('Save failed');
    expect(error.find('button').text()).toBe('Retry');
    const info = mount(Banner, { props: { kind: 'info', message: 'Saved' } });
    expect(info.attributes('role')).toBe('status');

    const store = useAppStore();
    let acted = false;
    const id = store.showToast('Page deleted', {
      actionLabel: 'Undo',
      onAction: () => {
        acted = true;
      }
    });
    store.showToast('Second', { kind: 'error' });
    const host = mount(ToastHost);
    expect(host.findAll('.cp-toast')).toHaveLength(2);
    expect(host.find('[role="alert"]').text()).toContain('Second');
    await host.find('.cp-toast button.cp-button').trigger('click');
    expect(acted).toBe(true);
    expect(store.toasts.find((toast) => toast.id === id)).toBeUndefined();
    await host.find('.cp-toast .cp-icon-button').trigger('click');
    expect(store.toasts).toHaveLength(0);
  });

  it('emits switch and text-field changes with validation accessibility', async () => {
    const toggle = mount(SwitchRow, {
      props: { modelValue: false, label: 'Mermaid', description: 'Render diagrams' }
    });
    const input = toggle.find('input[role="switch"]');
    expect(input.attributes('aria-checked')).toBeUndefined();
    expect(toggle.find('label').text()).toBe('Mermaid');
    expect(toggle.find('p').attributes('id')).toBe(input.attributes('aria-describedby'));
    await input.setValue(true);
    expect(toggle.emitted('update:modelValue')?.[0]).toEqual([true]);

    const field = mount(TextField, {
      props: { modelValue: 'Old', label: 'Title', error: 'Already exists' }
    });
    await field.find('input').setValue('New');
    expect(field.emitted('update:modelValue')?.[0]).toEqual(['New']);
    await field.find('input').trigger('keydown', { key: 'Enter' });
    await field.find('input').trigger('keydown', { key: 'Escape' });
    expect(field.emitted('enter')).toHaveLength(1);
    expect(field.emitted('escape')).toHaveLength(1);
    expect(field.find('input').attributes('aria-invalid')).toBe('true');
    expect(field.find('[role="alert"]').text()).toBe('Already exists');
  });

  it('right-aligns header popover menus to stay inside the window', async () => {
    const wrapper = mount(PopoverMenu, {
      props: {
        label: 'Page Menu',
        align: 'right',
        items: [{ id: 'move', label: 'Move…' }]
      }
    });
    await wrapper.find('button').trigger('click');
    expect(wrapper.find('[role="menu"]').classes()).toContain('cp-menu-popover--right');
  });

  it('opens popover menu items, skips disabled items, and handles selection', async () => {
    const menu = mount(PopoverMenu, {
      props: {
        label: 'Page Menu',
        items: [
          { id: 'move', label: 'Move…' },
          { id: 'disabled', label: 'Disabled', disabled: true },
          { id: 'delete', label: 'Delete', separatorBefore: true }
        ]
      }
    });
    const trigger = menu.find('button[aria-haspopup="menu"]');
    expect(trigger.attributes('aria-expanded')).toBe('false');
    await trigger.trigger('click');
    expect(trigger.attributes('aria-expanded')).toBe('true');
    const items = menu.findAll('[role="menuitem"]');
    expect(items).toHaveLength(3);
    await items[1]!.trigger('click');
    expect(menu.emitted('select')).toBeUndefined();
    await items[2]!.trigger('click');
    expect(menu.emitted('select')?.[0]).toEqual(['delete']);
    expect(trigger.attributes('aria-expanded')).toBe('false');
  });

  it('handles shortcut mapping and surface access keys', () => {
    expect(shortcutCombo({ key: 'N', ctrlKey: true })).toBe('ctrl+n');
    expect(actionForKeyboardEvent({ key: 'e', ctrlKey: true })).toBe('toggle-edit');
    expect(actionForKeyboardEvent({ key: 'ArrowLeft', altKey: true })).toBe('history-back');
    expect(actionForKeyboardEvent({ key: ',', ctrlKey: true })).toBe('preferences');
    expect(actionForKeyboardEvent({ key: 'F9' })).toBe('toggle-toc');
    expect(actionForKeyboardEvent({ key: 'x', ctrlKey: true })).toBeNull();
    expect(useSurfaceAccessKeys(['_Open Notebook', 'Open Recent', '123'])).toEqual([
      'o',
      'p',
      null
    ]);
  });

  it('applies theme CSS variables and high-contrast/polarity attributes', () => {
    const root = document.createElement('div');
    applyThemeToDocument('monokai', { dark: true, highContrast: false, textScale: 1.5 }, root);
    expect(root.dataset.theme).toBe('monokai');
    expect(root.dataset.polarity).toBe('dark');
    expect(root.dataset.highContrast).toBe('false');
    expect(root.style.getPropertyValue('--cp-page-bg')).toBe('#272822');
    expect(root.style.getPropertyValue('--cp-body-size')).toBe('24px');
    applyThemeToDocument('dracula', { dark: false, highContrast: true, textScale: 1 }, root);
    expect(root.dataset.highContrast).toBe('true');
    expect(root.style.getPropertyValue('--cp-high-contrast')).toBe('1');
  });
});
