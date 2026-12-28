import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  SHELL_PLUGINS,
  validateShellPluginDescriptors,
  type ShellPluginDescriptor
} from '../../src/core/features/index.js';

describe('shell plugin registry validation scenarios', () => {
  it('rejects duplicate, non-kebab, empty, or unavailable-without-reason plugin descriptors', () => {
    const base = SHELL_PLUGINS[0]!;
    const invalid: { name: string; descriptors: ShellPluginDescriptor[]; error: RegExp }[] = [
      {
        name: 'duplicate',
        descriptors: [...SHELL_PLUGINS, { ...base }],
        error: /Duplicate plugin identifier/u
      },
      {
        name: 'non-kebab',
        descriptors: [{ ...base, id: 'Bad_Plugin' }],
        error: /Invalid plugin identifier/u
      },
      {
        name: 'empty label',
        descriptors: [{ ...base, id: 'empty-label', label: '   ' }],
        error: /empty label or description/u
      },
      {
        name: 'empty description',
        descriptors: [{ ...base, id: 'empty-description', description: '' }],
        error: /empty label or description/u
      },
      {
        name: 'missing unavailable reason',
        descriptors: [
          {
            ...base,
            id: 'unavailable-reason',
            availability: { kind: 'unavailable', reason: '  ' }
          }
        ],
        error: /has no reason/u
      }
    ];
    for (const entry of invalid) {
      expect(() => validateShellPluginDescriptors(entry.descriptors), entry.name).toThrow(
        entry.error
      );
    }
  });
});

describe('shell plugin architecture documentation scenarios', () => {
  it('documents workers as trusted first-party compute rather than third-party plugin sandboxes', () => {
    const architecture = readFileSync('docs/development/platform-spikes.md', 'utf8');
    expect(architecture).toContain('trusted compute for bundled first-party code');
    expect(architecture).toContain('not a security boundary for third-party plugins');
    expect(architecture).toContain('no third-party plugin runtime');
    expect(architecture).toMatch(/index\/search\/scan|indexing|scanning/u);
  });
});
