#!/usr/bin/env node
/**
 * Fails when any tsconfig/jsconfig uses compiler options or option values that
 * the latest TypeScript configuration schema marks as deprecated or removed.
 * The schema is read from the pinned `typescript-schema` package so linting
 * catches editors' TypeScript 6/7 migration diagnostics without changing the
 * project's TypeScript 5.9 compiler used by vue-tsc.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

interface DeprecatedOption {
  deprecatedKey: boolean;
  message: string;
  deprecatedValues: Map<string, string>;
}

interface SchemaDeprecationMessages {
  deprecated?: unknown;
  deprecationMessage?: unknown;
  enum?: unknown;
  enumDescriptions?: unknown;
}

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SKIP = new Set([
  'node_modules',
  'out',
  'dist',
  'tmp',
  '.git',
  'docs',
  'po',
  'openspec',
  'target',
  'assets',
  'packaging'
]);
const SECTIONS = ['compilerOptions', 'typeAcquisition', 'watchOptions'] as const;

/** Return whether a value is a non-array record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Parse optional `--root <directory>` argument. */
function targetRoot(): string {
  const args = process.argv.slice(2);
  if (args.length === 0) return PACKAGE_ROOT;
  const [option, root] = args;
  if (args.length === 2 && option === '--root' && root !== undefined) return root;
  console.error('Usage: scripts/verify/check-tsconfig.ts [--root <directory>]');
  process.exit(2);
}

/** Recursively collect tsconfig/jsconfig files outside generated/vendor directories. */
function collectConfigFiles(dir: string, output: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) collectConfigFiles(full, output);
    else if (/^(?:tsconfig|jsconfig).*\.json$/u.test(entry)) output.push(full);
  }
  return output;
}

/** Recursively visit every schema record. */
function visitSchema(value: unknown, callback: (node: SchemaDeprecationMessages) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) visitSchema(item, callback);
    return;
  }
  if (!isRecord(value)) return;
  callback(value);
  for (const child of Object.values(value)) visitSchema(child, callback);
}

/** Return a record of schema properties from a nested schema object. */
function schemaProperties(value: unknown): Record<string, unknown> {
  return isRecord(value) && isRecord(value.properties) ? value.properties : {};
}

/** Build deprecated option/value metadata from a TypeScript tsconfig schema. */
function buildDeprecations(schema: unknown): Map<string, DeprecatedOption> {
  const options = new Map<string, DeprecatedOption>();
  const definitions = isRecord(schema) && isRecord(schema.definitions) ? schema.definitions : {};
  for (const section of SECTIONS) {
    const sectionProperties = isRecord(definitions[section])
      ? schemaProperties(definitions[section])
      : {};
    const rootProperties = schemaProperties(schema);
    const fallback = schemaProperties(rootProperties[section]);
    const properties = Object.keys(sectionProperties).length > 0 ? sectionProperties : fallback;
    for (const [name, property] of Object.entries(properties)) {
      let deprecatedKey = false;
      let keyMessage = '';
      const deprecatedValues = new Map<string, string>();
      visitSchema(property, (node) => {
        if (node.deprecated === true) {
          deprecatedKey = true;
          if (!keyMessage && typeof node.deprecationMessage === 'string') {
            keyMessage = node.deprecationMessage;
          }
        }
        const enumValues = node.enum;
        const enumDescriptions = node.enumDescriptions;
        if (Array.isArray(enumValues) && Array.isArray(enumDescriptions)) {
          enumValues.forEach((value, index) => {
            const description = enumDescriptions[index];
            if (
              typeof value === 'string' &&
              typeof description === 'string' &&
              /deprecated/iu.test(description)
            ) {
              deprecatedValues.set(value.toLowerCase(), description);
            }
          });
        }
      });
      if (deprecatedKey || deprecatedValues.size > 0) {
        options.set(name, {
          deprecatedKey,
          message: keyMessage || 'This compiler option is deprecated.',
          deprecatedValues
        });
      }
    }
  }
  return options;
}

/** Extract the position-free text of a TypeScript-style JSON parse error. */
function parseErrorMessage(error: ts.Diagnostic | undefined): string {
  if (!error) return '';
  if (typeof error.messageText === 'string') return error.messageText;
  const nested: unknown = error.messageText;
  if (isRecord(nested) && typeof nested.messageText === 'string') {
    return nested.messageText;
  }
  return 'Invalid JSON configuration';
}

const parsedSchema: unknown = JSON.parse(
  readFileSync(
    join(PACKAGE_ROOT, 'node_modules', 'typescript-schema', 'schemas', 'tsconfig.schema.json'),
    'utf8'
  )
);
const deprecations = buildDeprecations(parsedSchema);
const root = targetRoot();
const violations: string[] = [];

for (const file of collectConfigFiles(root)) {
  const label = relative(root, file) || file;
  const parsed = ts.parseConfigFileTextToJson(file, readFileSync(file, 'utf8'));
  if (parsed.error) {
    violations.push(`${label}: ${parseErrorMessage(parsed.error)}`);
    continue;
  }
  const config: unknown = parsed.config;
  if (!isRecord(config)) continue;
  for (const section of SECTIONS) {
    const values = config[section];
    if (!isRecord(values)) continue;
    for (const [name, value] of Object.entries(values)) {
      const info = deprecations.get(name);
      if (!info) continue;
      if (info.deprecatedKey) {
        violations.push(
          `${label}: ${section}.${name} is deprecated or removed (${info.message}). See https://aka.ms/ts6`
        );
      }
      if (typeof value === 'string') {
        const deprecatedValue = info.deprecatedValues.get(value.toLowerCase());
        if (deprecatedValue !== undefined) {
          violations.push(
            `${label}: ${section}.${name} value "${value}" is deprecated (${deprecatedValue}). See https://aka.ms/ts6`
          );
        }
      }
    }
  }
}

if (violations.length > 0) {
  for (const violation of violations) console.error(violation);
  process.exit(1);
}
console.log('TypeScript configuration options OK');
