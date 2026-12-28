import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHELL_PLUGINS } from '../../src/core/features/index.js';
import { parsePoCatalog } from '../../src/core/i18n/index.js';

function catalogFor(path: string, locale: string) {
  const catalog = parsePoCatalog(readFileSync(path, 'utf8'), locale);
  return new Map(catalog.entries.map((entry) => [entry.msgid, entry.msgstr]));
}

describe('productivity localization completeness', () => {
  const pot = catalogFor('po/cartapacio.pot', 'en');
  const locales = ['es', 'fr', 'de', 'pt_BR', 'it'];

  it('has a non-empty translation for every template message in every shipped locale', () => {
    for (const locale of locales) {
      const catalog = catalogFor(`po/${locale}/LC_MESSAGES/cartapacio.po`, locale);
      for (const msgid of pot.keys()) {
        const values = catalog.get(msgid);
        expect(values, `${locale}: ${msgid}`).toBeDefined();
        expect(values?.[0], `${locale}: ${msgid}`).not.toBe('');
      }
    }
  });

  it('translates every shell plugin label and description in every shipped locale', () => {
    for (const locale of locales) {
      const catalog = catalogFor(`po/${locale}/LC_MESSAGES/cartapacio.po`, locale);
      for (const plugin of SHELL_PLUGINS) {
        expect(catalog.get(plugin.label)?.[0], `${locale}: ${plugin.id} label`).not.toBe('');
        expect(
          catalog.get(plugin.description)?.[0],
          `${locale}: ${plugin.id} description`
        ).not.toBe('');
      }
    }
  });

  it('translates the productivity plugin identity in every shipped locale', () => {
    const expected: Record<string, string> = {
      es: 'Productividad',
      fr: 'Productivité',
      de: 'Produktivität',
      pt_BR: 'Produtividade',
      it: 'Produttività'
    };
    for (const locale of locales) {
      const catalog = catalogFor(`po/${locale}/LC_MESSAGES/cartapacio.po`, locale);
      expect(catalog.get('Productivity')?.[0]).toBe(expected[locale]);
      expect(catalog.get('Quick Capture')?.[0]).not.toBe('');
      expect(catalog.get('Next actions')?.[0]).not.toBe('');
      expect(catalog.get('Inbox')?.[0]).not.toBe('');
    }
  });
});
