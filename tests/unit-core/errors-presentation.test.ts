import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { parsePoCatalog } from '../../src/core/i18n/index.js';
import { presentError } from '../../src/renderer/src/errors.js';
import { setLocaleCatalog } from '../../src/renderer/src/i18n/index.js';

afterEach(() => {
  setLocaleCatalog(null);
});

describe('localized error presentation', () => {
  it('maps hidden resource path problems to a complete localized message without raw reasons', () => {
    const catalog = parsePoCatalog(readFileSync('po/es/LC_MESSAGES/cartapacio.po', 'utf8'), 'es');
    setLocaleCatalog(catalog);
    const message = presentError(
      Object.assign(new Error('Invalid resource name'), {
        code: 'invalid-path',
        pathProblem: { kind: 'hidden', segment: '.secret' }
      }),
      'Could not rename resource',
      { resource: true }
    );
    expect(message).toBe('El nombre del recurso no puede contener el componente oculto «.secret»');
    expect(message).not.toContain('Invalid resource name');
    expect(message).not.toContain('hidden');
  });

  it('wraps filesystem failures in a localized template containing technical detail', () => {
    const catalog = parsePoCatalog(readFileSync('po/fr/LC_MESSAGES/cartapacio.po', 'utf8'), 'fr');
    setLocaleCatalog(catalog);
    const message = presentError(
      Object.assign(new Error('EACCES: permission denied, open /notebook/page.md'), {
        code: 'io'
      }),
      'Could not save page'
    );
    expect(message).toBe(
      'L’opération a échoué : EACCES: permission denied, open /notebook/page.md'
    );
    expect(message).toContain('EACCES: permission denied');
  });
});
