import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { buildOpenMcpDescription } from '../../src/core/mcp/index.js';

describe('OpenMCP 1.0.0 description', () => {
  it('validates openmcp.json against the vendored OpenMCP 1.0.0 schema offline', () => {
    const schema = JSON.parse(
      readFileSync('packaging/openmcp-v1.0.0.schema.json', 'utf8')
    ) as Record<string, unknown>;
    const document = JSON.parse(readFileSync('openmcp.json', 'utf8')) as Record<string, unknown>;
    const validate = new Ajv({ allErrors: true, strict: false, validateFormats: false }).compile(
      schema
    );
    expect(validate(document)).toBe(true);
    expect(validate.errors ?? []).toEqual([]);
  });

  it('covers the package version and rejects incomplete documents', () => {
    const document = buildOpenMcpDescription();
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    expect(document.info.version).toBe(pkg.version);
    const schema = JSON.parse(
      readFileSync('packaging/openmcp-v1.0.0.schema.json', 'utf8')
    ) as Record<string, unknown>;
    const validate = new Ajv({ allErrors: true, strict: false, validateFormats: false }).compile(
      schema
    );
    expect(validate({ openmcp: '1.0.0', info: { title: 'x', version: '1.0.0' } })).toBe(false);
    expect(
      validate({ openmcp: 'not-semver', info: { title: 'x', version: '1.0.0' }, tools: {} })
    ).toBe(false);
  });
});
