import { describe, expect, it } from 'vitest';
import { defaultAppState, loadAppState, parseAppState } from '../../src/core/storage/index.js';
import { defaultNotebookConfig } from '../../src/core/config/index.js';
import {
  CAPABILITIES,
  defaultRequestedPreferences,
  resolveNotebookSettings
} from '../../src/core/features/index.js';

describe('table of contents defaults', () => {
  it('resolves the toc capability enabled by default and defaults toc_open to visible', () => {
    const descriptor = CAPABILITIES.find((candidate) => candidate.id === 'toc');
    expect(descriptor).toBeDefined();
    expect(descriptor?.defaultEnabled).toBe(true);
    expect(descriptor?.label).toBe('Table of Contents');
    expect(descriptor?.description).toContain('collapsible table of contents');
    const settings = resolveNotebookSettings(
      defaultRequestedPreferences(),
      defaultNotebookConfig()
    );
    expect(settings.features.active.has('toc')).toBe(true);
    expect(settings.capabilityOverrides.size).toBe(0);
    expect(defaultAppState().tocOpen).toBe(true);
    expect(loadAppState(null).tocOpen).toBe(true);
    expect(parseAppState('version=2\nwidth=1024\nheight=680\nmaximized=false\n')?.tocOpen).toBe(
      true
    );
  });
});
