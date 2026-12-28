/**
 * Normalizes Vitest and Playwright JSON reports into passing/non-passing test
 * results with repo-relative POSIX file paths and exact runner test names.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

/** Convert a runner file path to a repo-relative POSIX path when possible. */
export function normalizeResultPath(repoRoot, rawPath) {
  if (typeof rawPath !== 'string' || rawPath.trim() === '') return null;
  const root = resolve(repoRoot);
  const absolute = isAbsolute(rawPath) ? resolve(rawPath) : resolve(root, rawPath);
  const rel = relative(root, absolute);
  if (rel === '' || rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel)) return null;
  return rel.split(sep).join('/');
}

function normalizeStatus(status) {
  return status === 'passed' ? 'passed' : typeof status === 'string' ? status : 'unknown';
}

/** Parse Vitest JSON reporter output. */
export function parseVitestReport(repoRoot, raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return {
      ok: false,
      error: `Invalid Vitest JSON report: ${error instanceof Error ? error.message : String(error)}`
    };
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.testResults)) {
    return { ok: false, error: 'Invalid Vitest JSON report: missing testResults array' };
  }
  const entries = [];
  for (const fileResult of parsed.testResults) {
    if (!fileResult || typeof fileResult !== 'object') continue;
    const file = normalizeResultPath(repoRoot, fileResult.name);
    if (!file || !Array.isArray(fileResult.assertionResults)) continue;
    for (const assertion of fileResult.assertionResults) {
      if (!assertion || typeof assertion !== 'object') continue;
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

function playwrightSpecPassed(spec) {
  const tests = Array.isArray(spec.tests) ? spec.tests : [];
  if (tests.length === 0) return false;
  return tests.every((test) => {
    if (!test || typeof test !== 'object') return false;
    const status = test.status;
    if (status !== undefined && status !== 'expected' && status !== 'passed') return false;
    const results = Array.isArray(test.results) ? test.results : [];
    if (results.length === 0) return false;
    const last = results[results.length - 1];
    return (
      results.every((result) => result && result.status === 'passed') &&
      last &&
      last.status === 'passed'
    );
  });
}

function collectPlaywrightSuites(repoRoot, rootDir, suites, inheritedFile, entries) {
  if (!Array.isArray(suites)) return;
  for (const suite of suites) {
    if (!suite || typeof suite !== 'object') continue;
    const file = normalizeResultPath(
      repoRoot,
      (suite.file ?? inheritedFile)
        ? isAbsolute(suite.file ?? inheritedFile)
          ? (suite.file ?? inheritedFile)
          : resolve(rootDir, suite.file ?? inheritedFile)
        : null
    );
    if (Array.isArray(suite.specs)) {
      for (const spec of suite.specs) {
        if (!spec || typeof spec !== 'object') continue;
        const rawSpecFile = spec.file ?? suite.file ?? inheritedFile;
        const specFile =
          normalizeResultPath(
            repoRoot,
            rawSpecFile
              ? isAbsolute(rawSpecFile)
                ? rawSpecFile
                : resolve(rootDir, rawSpecFile)
              : null
          ) ?? file;
        const title = typeof spec.title === 'string' ? spec.title.trim() : '';
        if (!specFile || title === '') continue;
        entries.push({
          runner: 'playwright',
          file: specFile,
          title,
          status: playwrightSpecPassed(spec)
            ? 'passed'
            : String(spec.tests?.[0]?.status ?? 'failed')
        });
      }
    }
    if (Array.isArray(suite.suites)) {
      collectPlaywrightSuites(
        repoRoot,
        rootDir,
        suite.suites,
        suite.file ?? inheritedFile,
        entries
      );
    }
  }
}

/** Parse Playwright JSON reporter output. */
export function parsePlaywrightReport(repoRoot, raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return {
      ok: false,
      error: `Invalid Playwright JSON report: ${error instanceof Error ? error.message : String(error)}`
    };
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.suites)) {
    return { ok: false, error: 'Invalid Playwright JSON report: missing suites array' };
  }
  const entries = [];
  const rootDir =
    typeof parsed.config?.rootDir === 'string' && isAbsolute(parsed.config.rootDir)
      ? parsed.config.rootDir
      : repoRoot;
  collectPlaywrightSuites(repoRoot, rootDir, parsed.suites, null, entries);
  return { ok: true, entries };
}

/** Load and normalize one runner report file. */
export function loadRunnerReport({ repoRoot, runner, reportPath }) {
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
  let raw;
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
