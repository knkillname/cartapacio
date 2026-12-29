/**
 * Normalizes Vitest and Playwright JSON reports into passing/non-passing test
 * results with repo-relative POSIX file paths and exact runner test names.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { Runner, RunnerReport, TestResultEntry } from './types.ts';

/** Parsed report result that still carries a plain error string. */
type ParsedReport = { ok: true; entries: TestResultEntry[] } | { ok: false; error: string };

/** Return whether a value is a non-array record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Convert a runner file path to a repo-relative POSIX path when possible. */
export function normalizeResultPath(repoRoot: string, rawPath: unknown): string | null {
  if (typeof rawPath !== 'string' || rawPath.trim() === '') return null;
  const root = resolve(repoRoot);
  const absolute = isAbsolute(rawPath) ? resolve(rawPath) : resolve(root, rawPath);
  const rel = relative(root, absolute);
  if (rel === '' || rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel)) return null;
  return rel.split(sep).join('/');
}

function normalizeStatus(status: unknown): string {
  return status === 'passed' ? 'passed' : typeof status === 'string' ? status : 'unknown';
}

/** Resolve a report-supplied file path against the runner root into a repo-relative path. */
function resolveReportPath(repoRoot: string, rootDir: string, rawFile: unknown): string | null {
  if (typeof rawFile !== 'string' || rawFile.trim() === '') return null;
  const absolute = isAbsolute(rawFile) ? rawFile : resolve(rootDir, rawFile);
  return normalizeResultPath(repoRoot, absolute);
}

/** Parse Vitest JSON reporter output. */
export function parseVitestReport(repoRoot: string, raw: string): ParsedReport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return {
      ok: false,
      error: `Invalid Vitest JSON report: ${error instanceof Error ? error.message : String(error)}`
    };
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.testResults)) {
    return { ok: false, error: 'Invalid Vitest JSON report: missing testResults array' };
  }
  const entries: TestResultEntry[] = [];
  for (const fileResult of parsed.testResults) {
    if (!isRecord(fileResult)) continue;
    const file = normalizeResultPath(repoRoot, fileResult.name);
    if (!file || !Array.isArray(fileResult.assertionResults)) continue;
    for (const assertion of fileResult.assertionResults) {
      if (!isRecord(assertion)) continue;
      const title = String(assertion.fullName ?? assertion.title ?? '').trim();
      if (title === '') continue;
      entries.push({
        runner: 'vitest',
        file,
        title,
        status: normalizeStatus(assertion.status)
      });
    }
  }
  return { ok: true, entries };
}

function playwrightSpecPassed(spec: Record<string, unknown>): boolean {
  const tests = Array.isArray(spec.tests) ? spec.tests : [];
  if (tests.length === 0) return false;
  return tests.every((test) => {
    if (!isRecord(test)) return false;
    const status = test.status;
    if (status !== undefined && status !== 'expected' && status !== 'passed') return false;
    const results = Array.isArray(test.results) ? test.results : [];
    if (results.length === 0) return false;
    const last = results[results.length - 1];
    return (
      results.every((result) => isRecord(result) && result.status === 'passed') &&
      isRecord(last) &&
      last.status === 'passed'
    );
  });
}

function playwrightSpecStatus(spec: Record<string, unknown>): string {
  if (playwrightSpecPassed(spec)) return 'passed';
  const tests = Array.isArray(spec.tests) ? spec.tests : [];
  const first = tests[0];
  return isRecord(first) && first.status !== undefined ? String(first.status) : 'failed';
}

function collectPlaywrightSuites(
  repoRoot: string,
  rootDir: string,
  suites: unknown,
  inheritedFile: string | null,
  entries: TestResultEntry[]
): void {
  if (!Array.isArray(suites)) return;
  for (const suite of suites) {
    if (!isRecord(suite)) continue;
    const suiteFile = suite.file ?? inheritedFile;
    const file = resolveReportPath(repoRoot, rootDir, suiteFile);
    if (Array.isArray(suite.specs)) {
      for (const spec of suite.specs) {
        if (!isRecord(spec)) continue;
        const rawSpecFile = spec.file ?? suite.file ?? inheritedFile;
        const specFile = resolveReportPath(repoRoot, rootDir, rawSpecFile) ?? file;
        const title = typeof spec.title === 'string' ? spec.title.trim() : '';
        if (!specFile || title === '') continue;
        entries.push({
          runner: 'playwright',
          file: specFile,
          title,
          status: playwrightSpecStatus(spec)
        });
      }
    }
    if (Array.isArray(suite.suites)) {
      collectPlaywrightSuites(
        repoRoot,
        rootDir,
        suite.suites,
        typeof suiteFile === 'string' ? suiteFile : inheritedFile,
        entries
      );
    }
  }
}

/** Parse Playwright JSON reporter output. */
export function parsePlaywrightReport(repoRoot: string, raw: string): ParsedReport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return {
      ok: false,
      error: `Invalid Playwright JSON report: ${error instanceof Error ? error.message : String(error)}`
    };
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.suites)) {
    return { ok: false, error: 'Invalid Playwright JSON report: missing suites array' };
  }
  const entries: TestResultEntry[] = [];
  const config = parsed.config;
  const rootDir =
    isRecord(config) && typeof config.rootDir === 'string' && isAbsolute(config.rootDir)
      ? config.rootDir
      : repoRoot;
  collectPlaywrightSuites(repoRoot, rootDir, parsed.suites, null, entries);
  return { ok: true, entries };
}

/** Load and normalize one runner report file. */
export function loadRunnerReport({
  repoRoot,
  runner,
  reportPath
}: {
  repoRoot: string;
  runner: Runner;
  reportPath: string;
}): RunnerReport {
  const absolute = isAbsolute(reportPath) ? reportPath : resolve(repoRoot, reportPath);
  if (!existsSync(absolute) || !statSync(absolute).isFile()) {
    return {
      ok: false,
      error: {
        code: 'missing-runner-report',
        runner,
        path: reportPath,
        message: `${runner} report not found: ${reportPath}`
      }
    };
  }
  let raw: string;
  try {
    raw = readFileSync(absolute, 'utf8');
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'malformed-runner-report',
        runner,
        path: reportPath,
        message: `${runner} report could not be read: ${error instanceof Error ? error.message : String(error)}`
      }
    };
  }
  const parsed =
    runner === 'vitest' ? parseVitestReport(repoRoot, raw) : parsePlaywrightReport(repoRoot, raw);
  if (!parsed.ok) {
    return {
      ok: false,
      error: {
        code: 'malformed-runner-report',
        runner,
        path: reportPath,
        message: `${runner} report is malformed: ${parsed.error}`
      }
    };
  }
  return { ok: true, entries: parsed.entries };
}
