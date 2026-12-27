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

const PACKAGE_ROOT = fileURLToPath(new URL('..', import.meta.url));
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

/** Parse optional `--root <directory>` argument. */
function targetRoot() {
  const args = process.argv.slice(2);
  if (args.length === 0) return PACKAGE_ROOT;
  if (args.length === 2 && args[0] === '--root') return args[1];
  console.error('Usage: scripts/check-tsconfig.mjs [--root <directory>]');
  process.exit(2);
}

/** Recursively collect tsconfig/jsconfig files outside generated/vendor directories. */
function collectConfigFiles(dir, output = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) collectConfigFiles(full, output);
    else if (/^(?:tsconfig|jsconfig).*\.json$/u.test(entry)) output.push(full);
  }
  return output;
}

/** Recursively visit every schema object. */
function visitSchema(node, callback) {
  if (!node || typeof node !== 'object') return;
  callback(node);
  if (Array.isArray(node)) {
    for (const item of node) visitSchema(item, callback);
    return;
  }
  for (const value of Object.values(node)) visitSchema(value, callback);
}

/** Build deprecated option/value metadata from a TypeScript tsconfig schema. */
function buildDeprecations(schema) {
  const options = new Map();
  const sections = ['compilerOptions', 'typeAcquisition', 'watchOptions'];
  for (const section of sections) {
    const properties =
      schema.definitions?.[section]?.properties ?? schema.properties?.[section]?.properties ?? {};
    for (const [name, property] of Object.entries(properties)) {
      let deprecatedKey = false;
      let keyMessage = '';
      const deprecatedValues = new Map();
      visitSchema(property, (node) => {
        if (node.deprecated === true) {
          deprecatedKey = true;
          if (!keyMessage && typeof node.deprecationMessage === 'string') {
            keyMessage = node.deprecationMessage;
          }
        }
        if (Array.isArray(node.enum) && Array.isArray(node.enumDescriptions)) {
          node.enum.forEach((value, index) => {
            const description = node.enumDescriptions[index];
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
function parseErrorMessage(error) {
  if (!error) return '';
  if (typeof error.messageText === 'string') return error.messageText;
  if (error.messageText && typeof error.messageText.messageText === 'string') {
    return error.messageText.messageText;
  }
  return 'Invalid JSON configuration';
}

const schema = JSON.parse(
  readFileSync(
    join(PACKAGE_ROOT, 'node_modules', 'typescript-schema', 'schemas', 'tsconfig.schema.json'),
    'utf8'
  )
);
const deprecations = buildDeprecations(schema);
const root = targetRoot();
const violations = [];

for (const file of collectConfigFiles(root)) {
  const label = relative(root, file) || file;
  const parsed = ts.parseConfigFileTextToJson(file, readFileSync(file, 'utf8'));
  if (parsed.error) {
    violations.push(`${label}: ${parseErrorMessage(parsed.error)}`);
    continue;
  }
  const config = parsed.config;
  if (!config || typeof config !== 'object') continue;
  for (const section of ['compilerOptions', 'typeAcquisition', 'watchOptions']) {
    const values = config[section];
    if (!values || typeof values !== 'object' || Array.isArray(values)) continue;
    for (const [name, value] of Object.entries(values)) {
      const info = deprecations.get(name);
      if (!info) continue;
      if (info.deprecatedKey) {
        violations.push(
          `${label}: ${section}.${name} is deprecated or removed (${info.message}). See https://aka.ms/ts6`
        );
      }
      if (typeof value === 'string' && info.deprecatedValues.has(value.toLowerCase())) {
        violations.push(
          `${label}: ${section}.${name} value "${value}" is deprecated (${info.deprecatedValues.get(
            value.toLowerCase()
          )}). See https://aka.ms/ts6`
        );
      }
    }
  }
}

if (violations.length > 0) {
  for (const violation of violations) console.error(violation);
  process.exit(1);
}
console.log('TypeScript configuration options OK');
