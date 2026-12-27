import { describe, expect, it } from 'vitest';
import {
  allocateMnemonics,
  createI18n,
  explicitMnemonic,
  formatMessage,
  localeCandidates,
  parsePluralForms,
  stripMnemonicMarkers
} from '../../src/core/i18n/index.js';

describe('i18n format, plurals, runtime, and mnemonics', () => {
  it('substitutes positional and sequential placeholders safely', () => {
    expect(formatMessage('Hello %s, %d files', ['Ada', 3])).toBe('Hello Ada, 3 files');
    expect(formatMessage('%2$s before %1$d', [7, 'x'])).toBe('x before 7');
    expect(formatMessage('100%% %1$s', ['ok'])).toBe('100% ok');
    expect(formatMessage('broken %q %', [])).toBe('broken %q %');
    expect(formatMessage('missing %2$s', ['a'])).toBe('missing %2$s');
  });

  it('evaluates gettext plural expressions including multi-category rules', () => {
    const two = parsePluralForms('nplurals=2; plural=(n != 1);');
    expect(two?.select(1)).toBe(0);
    expect(two?.select(0)).toBe(1);
    expect(two?.select(5)).toBe(1);
    const french = parsePluralForms('nplurals=2; plural=(n > 1);');
    expect(french?.select(0)).toBe(0);
    expect(french?.select(2)).toBe(1);
    const three = parsePluralForms('nplurals=3; plural=(n==1)?0:(n==2)?1:2;');
    expect([0, 1, 2, 3, 5].map((n) => three?.select(n))).toEqual([2, 0, 1, 2, 2]);
    expect(parsePluralForms('invalid')).toBeNull();
  });

  it('translates messages, plurals, and falls back to English source', () => {
    const i18n = createI18n({
      locale: 'es',
      headers: { 'Plural-Forms': 'nplurals=2; plural=(n != 1);' },
      entries: [
        { msgid: 'Open Notebook', msgstr: ['Abrir cuaderno'] },
        {
          msgid: 'One page',
          msgidPlural: '%d pages',
          msgstr: ['Una página', '%d páginas']
        }
      ]
    });
    expect(i18n.t('Open Notebook')).toBe('Abrir cuaderno');
    expect(i18n.t('Missing')).toBe('Missing');
    expect(i18n.t('Hello {name}', { name: 'Ada' })).toBe('Hello Ada');
    expect(i18n.tn('One page', '%d pages', 1)).toBe('Una página');
    expect(i18n.tn('One page', '%d pages', 3)).toBe('%d páginas');
    expect(i18n.tnf('One page', '%d pages', 3)).toBe('3 páginas');
    expect(i18n.tn('Only one', 'Many', 2)).toBe('Many');
    expect(i18n.tf('Total: %1$d', [4])).toBe('Total: 4');
    const empty = createI18n(null);
    expect(empty.locale).toBe('en');
    expect(empty.t('Hello')).toBe('Hello');
  });

  it('normalizes locale candidates and handles mnemonics without markers in accessible names', () => {
    expect(localeCandidates('pt_BR.UTF-8')).toEqual(['pt_BR', 'pt']);
    expect(localeCandidates('pt-BR:en_US:fr_FR.UTF-8')).toEqual(['pt_BR', 'pt', 'fr_FR', 'fr']);
    expect(localeCandidates('C')).toEqual([]);
    expect(stripMnemonicMarkers('_Open Notebook')).toBe('Open Notebook');
    expect(stripMnemonicMarkers('Tras_h')).toBe('Trash');
    expect(stripMnemonicMarkers('a__b')).toBe('a_b');
    expect(explicitMnemonic('Notebook _Settings')).toBe('s');
    expect(allocateMnemonics(['_Open Notebook', 'Open Recent', 'New Notebook', '123'])).toEqual([
      'o',
      'p',
      'n',
      null
    ]);
    const dup = allocateMnemonics(['_File', 'File', 'Folder']);
    expect(new Set(dup.filter((key) => key !== null)).size).toBe(
      dup.filter((key) => key !== null).length
    );
  });
});
