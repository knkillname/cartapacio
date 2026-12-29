import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pluginDescriptorFor } from '../../src/core/features/index.js';
import { parsePoCatalog } from '../../src/core/i18n/index.js';

function catalogFor(locale: string): Map<string, string[]> {
  const catalog = parsePoCatalog(
    readFileSync(`po/${locale}/LC_MESSAGES/cartapacio.po`, 'utf8'),
    locale
  );
  return new Map(catalog.entries.map((entry) => [entry.msgid, entry.msgstr]));
}

const locales = ['es', 'fr', 'de', 'pt_BR', 'it'];
const expectedLabels: Record<string, string> = {
  es: 'Markdown de GitHub',
  fr: 'Markdown GitHub',
  de: 'GitHub-Markdown',
  pt_BR: 'Markdown do GitHub',
  it: 'Markdown di GitHub'
};

describe('GitHub Markdown localization completeness', () => {
  it('translates the GitHub Markdown plugin identity in every shipped locale', () => {
    const descriptor = pluginDescriptorFor('github-markdown');
    expect(descriptor).toMatchObject({
      id: 'github-markdown',
      label: 'GitHub Markdown',
      defaultEnabled: true,
      scope: 'notebook',
      availability: { kind: 'available' }
    });
    expect(descriptor?.description).not.toMatch(/\.$/u);
    for (const locale of locales) {
      const catalog = catalogFor(locale);
      expect(catalog.get('GitHub Markdown')?.[0]).toBe(expectedLabels[locale]);
      expect(catalog.get(descriptor?.description ?? '')?.[0]).not.toBe('');
      expect(catalog.get(descriptor?.description ?? '')?.[0]).not.toMatch(/\.$/u);
    }
  });

  it('translates alert titles and footnote controls in every shipped locale', () => {
    const required = [
      'Note',
      'Tip',
      'Important',
      'Warning',
      'Caution',
      'Footnotes',
      'Footnote %1$d',
      'Back to footnote %1$d'
    ];
    for (const locale of locales) {
      const catalog = catalogFor(locale);
      for (const msgid of required) {
        const translation = catalog.get(msgid)?.[0];
        expect(translation, `${locale}: ${msgid}`).toBeTruthy();
        expect(translation, `${locale}: ${msgid}`).not.toMatch(/\.$/u);
      }
    }
  });
});
