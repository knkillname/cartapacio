#!/usr/bin/env node
/**
 * Scenario coverage gate for Cartapacio.
 *
 * `--links-only` validates manifest/spec/evidence shape without runner reports.
 * Default mode resolves runner reports, calculates scenario coverage, enforces
 * minimum/ratchet policy, and supports explicit baseline updates.
 */

import { renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { extractScenarios } from './spec-scenario-coverage/scenarios.ts';
import { loadManifest, updateBaselineDocument } from './spec-scenario-coverage/manifest.ts';
import { loadRunnerReport } from './spec-scenario-coverage/reports.ts';
import {
  evaluateCoverage,
  finalizeCoverage,
  formatHumanReport
} from './spec-scenario-coverage/coverage.ts';
import type { CoverageDiagnostic, Runner, RunnerReports } from './spec-scenario-coverage/types.ts';

const DEFAULTS = {
  manifest: 'openspec/coverage.yaml',
  specsDir: 'openspec/specs',
  vitestReport: 'out/test-results/vitest.json',
  playwrightReport: 'out/test-results/playwright.json'
} as const;

const VALUE_OPTIONS = new Set([
  '--manifest',
  '--specs-dir',
  '--vitest-report',
  '--playwright-report'
]);
const FLAG_OPTIONS = new Set(['--links-only', '--json', '--update-baseline', '--help']);

type ValueOption = '--manifest' | '--specs-dir' | '--vitest-report' | '--playwright-report';

interface CliOptions {
  repoRoot: string;
  manifest: string;
  specsDir: string;
  vitestReport: string;
  playwrightReport: string;
  linksOnly: boolean;
  json: boolean;
  updateBaseline: boolean;
  help: boolean;
}

type ParseResult = { options: CliOptions } | { error: string };

function isValueOption(value: string): value is ValueOption {
  return VALUE_OPTIONS.has(value);
}

/** Parse CLI arguments into a normalized options object or usage error. */
function parseArgs(argv: readonly string[]): ParseResult {
  const options: CliOptions = {
    repoRoot: process.cwd(),
    manifest: DEFAULTS.manifest,
    specsDir: DEFAULTS.specsDir,
    vitestReport: DEFAULTS.vitestReport,
    playwrightReport: DEFAULTS.playwrightReport,
    linksOnly: false,
    json: false,
    updateBaseline: false,
    help: false
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;
    if (arg.startsWith('--') && arg.includes('=')) {
      const equal = arg.indexOf('=');
      const name = arg.slice(0, equal);
      const value = arg.slice(equal + 1);
      if (!isValueOption(name)) {
        return { error: `Unknown or invalid option: ${name}` };
      }
      if (value === '') return { error: `Option ${name} requires a value` };
      assignValue(options, name, value);
      continue;
    }
    if (isValueOption(arg)) {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        return { error: `Option ${arg} requires a value` };
      }
      assignValue(options, arg, value);
      index += 1;
      continue;
    }
    if (FLAG_OPTIONS.has(arg)) {
      if (arg === '--links-only') options.linksOnly = true;
      else if (arg === '--json') options.json = true;
      else if (arg === '--update-baseline') options.updateBaseline = true;
      else options.help = true;
      continue;
    }
    return { error: `Unknown argument: ${arg}` };
  }
  if (options.linksOnly && options.updateBaseline) {
    return { error: '--links-only and --update-baseline cannot be combined' };
  }
  return { options };
}

function assignValue(options: CliOptions, name: ValueOption, value: string): void {
  if (name === '--manifest') options.manifest = value;
  else if (name === '--specs-dir') options.specsDir = value;
  else if (name === '--vitest-report') options.vitestReport = value;
  else if (name === '--playwright-report') options.playwrightReport = value;
}

function printHelp(): void {
  console.log(
    [
      'Usage: node scripts/coverage/check-spec-coverage.ts [options]',
      '',
      'Options:',
      '  --manifest <path>          Coverage manifest (default openspec/coverage.yaml)',
      '  --specs-dir <path>         Main specs directory (default openspec/specs)',
      '  --vitest-report <path>     Vitest JSON report path',
      '  --playwright-report <path> Playwright JSON report path',
      '  --links-only               Validate manifest/spec links without reports',
      '  --json                     Print deterministic JSON output',
      '  --update-baseline          Raise stored baseline to current coverage',
      '  --help                     Show this help'
    ].join('\n')
  );
}

function emitDiagnostics(errors: readonly CoverageDiagnostic[], json: boolean): void {
  if (json) {
    process.stdout.write(`${JSON.stringify({ passed: false, diagnostics: errors }, null, 2)}\n`);
    return;
  }
  for (const error of errors) process.stderr.write(`[${error.code}] ${error.message}\n`);
}

function atomicWrite(path: string, contents: string): void {
  const tmp = `${path}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, contents, 'utf8');
    renameSync(tmp, path);
  } catch (error) {
    try {
      unlinkSync(tmp);
    } catch {
      // best-effort cleanup
    }
    throw error;
  }
}

function main(): void {
  const parsed = parseArgs(process.argv.slice(2));
  if ('error' in parsed) {
    process.stderr.write(`${parsed.error}\n`);
    process.exit(2);
  }
  const options = parsed.options;
  if (options.help) {
    printHelp();
    return;
  }
  const specsDir = isAbsolute(options.specsDir)
    ? options.specsDir
    : resolve(options.repoRoot, options.specsDir);
  const extracted = extractScenarios(specsDir);
  const manifestResult = loadManifest({
    repoRoot: options.repoRoot,
    manifestPath: options.manifest,
    scenarios: extracted.scenarios
  });
  const validationErrors = [...extracted.errors, ...manifestResult.errors];
  if (validationErrors.length > 0) {
    emitDiagnostics(validationErrors, options.json);
    process.exit(1);
  }
  const manifest = manifestResult.manifest;
  if (!manifest) {
    emitDiagnostics(
      [{ code: 'manifest-invalid', message: 'Coverage manifest could not be loaded' }],
      options.json
    );
    process.exit(1);
  }
  if (options.linksOnly) {
    const output = {
      linksValid: true,
      scenarios: extracted.scenarios.length,
      manifestScenarios: manifest.scenarios.length,
      diagnostics: []
    };
    if (options.json) process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
    else {
      process.stdout.write(
        `Scenario links OK: ${output.scenarios} scenarios, ${output.manifestScenarios} manifest entries\n`
      );
    }
    return;
  }

  const neededRunners = new Set<Runner>();
  for (const entry of manifest.scenarios) {
    for (const evidence of entry.evidence) {
      if (evidence.type === 'test') neededRunners.add(evidence.runner);
    }
  }
  const reports: RunnerReports = {};
  if (neededRunners.has('vitest')) {
    reports.vitest = loadRunnerReport({
      repoRoot: options.repoRoot,
      runner: 'vitest',
      reportPath: options.vitestReport
    });
  }
  if (neededRunners.has('playwright')) {
    reports.playwright = loadRunnerReport({
      repoRoot: options.repoRoot,
      runner: 'playwright',
      reportPath: options.playwrightReport
    });
  }
  const coverage = evaluateCoverage({
    scenarios: extracted.scenarios,
    manifest,
    reports
  });
  if (!manifest.policy) {
    emitDiagnostics(
      [{ code: 'policy-invalid', message: 'Coverage manifest policy is invalid' }],
      options.json
    );
    process.exit(1);
  }
  const result = finalizeCoverage(coverage, manifest.policy);

  if (options.updateBaseline) {
    if (!result.passed) {
      emitDiagnostics(
        [
          ...result.diagnostics,
          ...(result.thresholdPassed
            ? []
            : [
                {
                  code: 'coverage-below-minimum',
                  message: `Current coverage ${result.coveragePercent.toFixed(2)}% is below minimum ${result.minimumPercent.toFixed(2)}%`
                }
              ]),
          ...(result.baselinePassed
            ? []
            : [
                {
                  code: 'coverage-below-baseline',
                  message: `Current coverage ${result.coveragePercent.toFixed(2)}% is below baseline ${result.baseline.percent.toFixed(2)}%`
                }
              ])
        ],
        options.json
      );
      process.exit(1);
    }
    try {
      if (!manifestResult.document) {
        throw new Error('Coverage manifest document is unavailable');
      }
      const updated = updateBaselineDocument(manifestResult.document, result.covered, result.total);
      const manifestAbsolute = isAbsolute(options.manifest)
        ? options.manifest
        : resolve(options.repoRoot, options.manifest);
      atomicWrite(manifestAbsolute, updated);
    } catch (error) {
      emitDiagnostics(
        [
          {
            code: 'baseline-write-failed',
            message: `Could not update coverage baseline: ${error instanceof Error ? error.message : String(error)}`
          }
        ],
        options.json
      );
      process.exit(1);
    }
    if (options.json) {
      process.stdout.write(`${JSON.stringify({ ...result, baselineUpdated: true }, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Baseline updated to ${result.covered}/${result.total} (${result.coveragePercent.toFixed(2)}%)\n`
      );
    }
    return;
  }

  if (options.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else process.stdout.write(formatHumanReport(result));
  process.exit(result.passed ? 0 : 1);
}

main();
