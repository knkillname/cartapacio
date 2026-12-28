// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import MnemonicLabel from '../../src/renderer/src/components/MnemonicLabel.vue';
import {
  mnemonicParts,
  useSurfaceAccessKeys
} from '../../src/renderer/src/composables/useAccessKeys';
import {
  allocateMnemonic,
  allocateMnemonics,
  explicitMnemonic,
  stripMnemonicMarkers
} from '../../src/core/i18n/index';

describe('access-key primitives', () => {
  it('allocates unique mnemonics from translated labels and strips markers from accessible text', () => {
    const labels = ['_Open', 'Preferences', 'Properties', 'Página'];
    const keys = allocateMnemonics(labels);
    expect(keys[0]).toBe('o');
    expect(new Set(keys.filter((key) => key !== null)).size).toBe(
      keys.filter((key) => key !== null).length
    );
    expect(keys[3]).toBeTruthy();
    expect(explicitMnemonic('_Open')).toBe('o');
    expect(stripMnemonicMarkers('_Open __literal__')).toBe('Open _literal_');
    const surface = useSurfaceAccessKeys(['Close', 'Cancel']);
    expect(surface).toEqual(['c', 'a']);
  });

  it('renders an underlined mnemonic while keeping the plain accessible text', () => {
    const wrapper = mount(MnemonicLabel, { props: { label: 'Close', mnemonic: 'c' } });
    expect(wrapper.find('u.cp-mnemonic').text()).toBe('C');
    expect(wrapper.text()).toBe('Close');
    expect(wrapper.find('u.cp-mnemonic').attributes('aria-hidden')).toBeUndefined();
    const parts = mnemonicParts('Página', 'á');
    expect(parts).toEqual({ before: 'P', match: 'á', after: 'gina' });
  });

  it('renders labels without usable letters normally without an access key', () => {
    const used = new Set<string>();
    expect(allocateMnemonic('123 — !!!', used)).toBeNull();
    const wrapper = mount(MnemonicLabel, { props: { label: '123 — !!!', mnemonic: null } });
    expect(wrapper.text()).toBe('123 — !!!');
    expect(wrapper.find('u.cp-mnemonic').exists()).toBe(false);
  });
});
