import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAPABILITIES, resolveFeatures } from '../../src/core/features/index.js';
import { loadAppPreferences, parseAppPreferences } from '../../src/core/storage/preferences.js';

describe('markdown capability availability scenarios', () => {
  it('recovers a persisted capability preference when an unavailable capability becomes available', () => {
    const parsed = parseAppPreferences(
      'version=2\ncolor-theme=automatic\nmath=false\nmermaid=true\n'
    );
    expect(parsed).not.toBeNull();
    const persisted = parsed!;
    expect(persisted.requested.values.math).toBe(false);
    expect(persisted.requested.values.mermaid).toBe(true);

    const unavailableDescriptors = CAPABILITIES.map((descriptor) =>
      descriptor.id === 'math' || descriptor.id === 'mermaid'
        ? {
            ...descriptor,
            availability: { kind: 'unavailable' as const, reason: 'Engine not compiled in' }
          }
        : descriptor
    );
    const whileUnavailable = resolveFeatures(persisted.requested, unavailableDescriptors);
    expect(whileUnavailable.active.has('math')).toBe(false);
    expect(whileUnavailable.active.has('mermaid')).toBe(false);

    const reloaded = loadAppPreferences(
      'version=2\ncolor-theme=automatic\nmath=false\nmermaid=true\n'
    );
    expect(reloaded.requested.values.math).toBe(false);
    expect(reloaded.requested.values.mermaid).toBe(true);
    const afterRestart = resolveFeatures(reloaded.requested, CAPABILITIES);
    expect(afterRestart.active.has('mermaid')).toBe(true);
    expect(afterRestart.active.has('math')).toBe(false);
  });

  it('documents the Markdown capability extension workflow for contributors', () => {
    const capabilityGuide = readFileSync(
      'docs/development/adding-a-markdown-capability.md',
      'utf8'
    );
    const developmentGuide = readFileSync('docs/development.md', 'utf8');
    expect(capabilityGuide).toContain('src/core/features/registry.ts');
    expect(capabilityGuide).toContain('CapabilityDescriptor');
    expect(capabilityGuide).toContain('CAPABILITIES');
    expect(capabilityGuide).toContain('Notebook Settings');
    expect(capabilityGuide).toContain('src/core/document/');
    expect(capabilityGuide).toContain('unit tests');
    expect(capabilityGuide).toMatch(/fallback|contributions/i);
    expect(capabilityGuide).toContain('](../development.md)');
    expect(developmentGuide).toContain('zero `node:*`, Electron, Vue, or DOM imports');
    expect(developmentGuide).toContain('feature-registry');
  });
});
