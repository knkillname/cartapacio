/**
 * Loads and validates `openspec/coverage.yaml` policy, exact scenario
 * references, and automated/manual evidence links. Manual links must point to
 * an existing document heading; automated links must point to an existing
 * repo-relative test file and declare a supported runner and exact title.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseDocument } from 'yaml';
import { scenarioKey } from './scenarios.mjs';

const RUNNERS = new Set(['vitest', 'playwright']);

function diagnostic(code, message, extra = {}) {
  return { code, message, ...extra };
}

/** Validate and normalize a repo-relative POSIX path. */
function normalizeRepoPath(value) {
  if (typeof value !== 'string') return { ok: false, message: 'path must be a string' };
  let normalized = value.trim();
  while (normalized.startsWith('./')) normalized = normalized.slice(2);
  if (normalized === '') return { ok: false, message: 'path must not be empty' };
  if (normalized.startsWith('/') || /^[A-Za-z]:/u.test(normalized) || normalized.includes('\\')) {
    return { ok: false, message: 'path must be repo-relative POSIX syntax' };
  }
  const parts = normalized.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    return { ok: false, message: 'path must not contain empty, dot, or parent segments' };
  }
  return { ok: true, path: normalized };
}

/** Return whether a repo-relative path resolves to an existing regular file inside the repo. */
function repoFileExists(repoRoot, relativePath) {
  const absolute = resolve(repoRoot, relativePath);
  const root = resolve(repoRoot);
  if (absolute !== root && !absolute.startsWith(`${root}/`)) return false;
  try {
    return existsSync(absolute) && statSync(absolute).isFile();
  } catch {
    return false;
  }
}

/** Verify that a Markdown document contains a heading whose text equals section. */
function documentHasSection(filePath, section) {
  try {
    for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/u)) {
      const match = /^#{1,6}\s+(.+?)\s*#*\s*$/u.exec(line);
      if (match && match[1].trim() === section) return true;
    }
  } catch {
    return false;
  }
  return false;
}

function validatePolicy(raw, errors) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push(
      diagnostic('policy-invalid', 'policy must be a mapping with minimumPercent and baseline')
    );
    return null;
  }
  const minimumPercent = raw.minimumPercent;
  const minimumValid =
    typeof minimumPercent === 'number' &&
    Number.isFinite(minimumPercent) &&
    minimumPercent > 0 &&
    minimumPercent <= 100 &&
    Math.abs(minimumPercent * 100 - Math.round(minimumPercent * 100)) < 1e-8;
  if (!minimumValid) {
    errors.push(
      diagnostic(
        'policy-minimum-invalid',
        'policy.minimumPercent must be a number greater than 0 and at most 100 with up to two decimals'
      )
    );
  }
  const baseline = raw.baseline;
  let baselineValid = false;
  let baselineValue = null;
  if (!baseline || typeof baseline !== 'object' || Array.isArray(baseline)) {
    errors.push(
      diagnostic(
        'policy-baseline-invalid',
        'policy.baseline must be a mapping with covered and total'
      )
    );
  } else {
    const covered = baseline.covered;
    const total = baseline.total;
    baselineValid =
      Number.isInteger(covered) &&
      Number.isInteger(total) &&
      covered >= 0 &&
      total > 0 &&
      covered <= total;
    if (!baselineValid) {
      errors.push(
        diagnostic(
          'policy-baseline-invalid',
          'policy.baseline.covered and total must be integers with 0 <= covered <= total and total > 0'
        )
      );
    } else {
      baselineValue = { covered, total };
    }
  }
  return minimumValid && baselineValid
    ? {
        minimumPercent,
        minimumBasisPoints: Math.round(minimumPercent * 100),
        baseline: baselineValue
      }
    : null;
}

function validateTestEvidence(item, context, repoRoot, errors) {
  if (typeof item.runner !== 'string' || !RUNNERS.has(item.runner)) {
    errors.push(
      diagnostic(
        'evidence-runner-invalid',
        `${context}: evidence.runner must be vitest or playwright`,
        { context }
      )
    );
    return null;
  }
  if (typeof item.title !== 'string' || item.title.trim() === '') {
    errors.push(
      diagnostic('evidence-invalid', `${context}: evidence.title must be a non-empty string`, {
        context
      })
    );
    return null;
  }
  const normalizedPath = normalizeRepoPath(item.file);
  if (!normalizedPath.ok) {
    errors.push(
      diagnostic('evidence-path-invalid', `${context}: evidence.file ${normalizedPath.message}`, {
        context
      })
    );
    return null;
  }
  if (!repoFileExists(repoRoot, normalizedPath.path)) {
    errors.push(
      diagnostic(
        'evidence-file-missing',
        `${context}: test file does not exist: ${normalizedPath.path}`,
        { context }
      )
    );
    return null;
  }
  return {
    type: 'test',
    runner: item.runner,
    file: normalizedPath.path,
    title: item.title
  };
}

function validateManualEvidence(item, context, repoRoot, errors) {
  const normalizedPath = normalizeRepoPath(item.document);
  if (!normalizedPath.ok) {
    errors.push(
      diagnostic(
        'evidence-path-invalid',
        `${context}: evidence.document ${normalizedPath.message}`,
        { context }
      )
    );
    return null;
  }
  if (typeof item.section !== 'string' || item.section.trim() === '') {
    errors.push(
      diagnostic('evidence-invalid', `${context}: evidence.section must be a non-empty string`, {
        context
      })
    );
    return null;
  }
  if (!repoFileExists(repoRoot, normalizedPath.path)) {
    errors.push(
      diagnostic(
        'evidence-manual-missing',
        `${context}: manual document does not exist: ${normalizedPath.path}`,
        { context }
      )
    );
    return null;
  }
  if (!documentHasSection(resolve(repoRoot, normalizedPath.path), item.section.trim())) {
    errors.push(
      diagnostic(
        'evidence-manual-missing',
        `${context}: manual section not found: ${normalizedPath.path}#${item.section.trim()}`,
        { context }
      )
    );
    return null;
  }
  return { type: 'manual', document: normalizedPath.path, section: item.section.trim() };
}

function validateEvidence(raw, context, repoRoot, errors) {
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.push(
      diagnostic('evidence-invalid', `${context}: evidence must be a non-empty array`, { context })
    );
    return [];
  }
  const evidence = [];
  for (const [index, item] of raw.entries()) {
    const itemContext = `${context} evidence[${index}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(diagnostic('evidence-invalid', `${itemContext}: must be an object`, { context }));
      continue;
    }
    if (item.type === 'test') {
      const normalized = validateTestEvidence(item, itemContext, repoRoot, errors);
      if (normalized) evidence.push(normalized);
    } else if (item.type === 'manual') {
      const normalized = validateManualEvidence(item, itemContext, repoRoot, errors);
      if (normalized) evidence.push(normalized);
    } else {
      errors.push(
        diagnostic(
          'evidence-type-invalid',
          `${itemContext}: evidence.type must be test or manual`,
          { context }
        )
      );
    }
  }
  return evidence;
}

/**
 * Parse and validate manifest YAML against extracted scenarios.
 * Returns the original YAML document for baseline-preserving updates.
 */
export function loadAndValidateManifest({ repoRoot, raw, scenarios }) {
  const errors = [];
  const document = parseDocument(raw);
  if (document.errors.length > 0) {
    for (const error of document.errors) {
      errors.push(diagnostic('manifest-parse', `Manifest YAML error: ${error.message}`));
    }
    return { manifest: null, document: null, errors };
  }
  let root;
  try {
    root = document.toJS();
  } catch (error) {
    errors.push(
      diagnostic(
        'manifest-parse',
        `Manifest YAML could not be converted: ${error instanceof Error ? error.message : String(error)}`
      )
    );
    return { manifest: null, document: null, errors };
  }
  if (!root || typeof root !== 'object' || Array.isArray(root)) {
    errors.push(diagnostic('manifest-invalid', 'Manifest root must be a mapping'));
    return { manifest: null, document: null, errors };
  }
  const policy = validatePolicy(root.policy, errors);
  const rawScenarios = root.scenarios;
  if (!Array.isArray(rawScenarios)) {
    errors.push(diagnostic('manifest-scenarios-invalid', 'scenarios must be an array'));
    return { manifest: null, document, errors };
  }
  const scenarioMap = new Map();
  for (const tuple of scenarios) scenarioMap.set(scenarioKey(tuple), tuple);
  const seen = new Set();
  const entries = [];
  for (const [index, rawEntry] of rawScenarios.entries()) {
    const context = `scenarios[${index}]`;
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
      errors.push(diagnostic('manifest-scenario-invalid', `${context} must be an object`));
      continue;
    }
    const spec = rawEntry.spec;
    const requirement = rawEntry.requirement;
    const scenario = rawEntry.scenario;
    if (
      typeof spec !== 'string' ||
      spec.trim() === '' ||
      typeof requirement !== 'string' ||
      requirement.trim() === '' ||
      typeof scenario !== 'string' ||
      scenario.trim() === ''
    ) {
      errors.push(
        diagnostic(
          'manifest-scenario-invalid',
          `${context} must have non-empty spec, requirement, and scenario strings`
        )
      );
      continue;
    }
    const tuple = { spec, requirement, scenario };
    const key = scenarioKey(tuple);
    if (seen.has(key)) {
      errors.push(
        diagnostic(
          'scenario-duplicate',
          `Duplicate manifest entry: ${spec} / ${requirement} / ${scenario}`,
          tuple
        )
      );
      continue;
    }
    seen.add(key);
    if (!scenarioMap.has(key)) {
      errors.push(
        diagnostic(
          'scenario-unknown',
          `Unknown scenario reference: ${spec} / ${requirement} / ${scenario}`,
          tuple
        )
      );
      continue;
    }
    const evidence = validateEvidence(
      rawEntry.evidence,
      `${spec} / ${requirement} / ${scenario}`,
      repoRoot,
      errors
    );
    entries.push({ ...tuple, evidence });
  }
  if (errors.length > 0 || policy === null) {
    return { manifest: { policy, scenarios: entries }, document, errors };
  }
  return { manifest: { policy, scenarios: entries }, document, errors };
}

/** Read and validate a manifest file; unreadable files become diagnostics. */
export function loadManifest({ repoRoot, manifestPath, scenarios }) {
  if (!repoFileExists(repoRoot, manifestPath)) {
    return {
      manifest: null,
      document: null,
      errors: [diagnostic('manifest-missing', `Coverage manifest not found: ${manifestPath}`)]
    };
  }
  let raw;
  try {
    raw = readFileSync(join(repoRoot, manifestPath), 'utf8');
  } catch (error) {
    return {
      manifest: null,
      document: null,
      errors: [
        diagnostic(
          'manifest-read-failed',
          `Could not read coverage manifest ${manifestPath}: ${error instanceof Error ? error.message : String(error)}`
        )
      ]
    };
  }
  return loadAndValidateManifest({ repoRoot, raw, scenarios });
}

/** Update only baseline metadata in a parsed YAML document, preserving other content. */
export function updateBaselineDocument(document, covered, total) {
  document.setIn(['policy', 'baseline', 'covered'], covered);
  document.setIn(['policy', 'baseline', 'total'], total);
  const text = document.toString();
  return text.endsWith('\n') ? text : `${text}\n`;
}
