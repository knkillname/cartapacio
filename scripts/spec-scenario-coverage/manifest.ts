/**
 * Loads and validates `openspec/coverage.yaml` policy, exact scenario
 * references, and automated/manual evidence links. Manual links must point to
 * an existing document heading; automated links must point to an existing
 * repo-relative test file and declare a supported runner and exact title.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseDocument } from 'yaml';
import type { Document } from 'yaml';
import { scenarioKey } from './scenarios.ts';
import type {
  CoverageDiagnostic,
  CoverageManifest,
  CoveragePolicy,
  Evidence,
  ManifestScenario,
  Runner,
  ScenarioTuple
} from './types.ts';

const RUNNERS = new Set<string>(['vitest', 'playwright']);

/** Result of loading and validating a coverage manifest. */
export interface ManifestLoadResult {
  manifest: CoverageManifest | null;
  document: Document | null;
  errors: CoverageDiagnostic[];
}

/** Normalized repo-relative path validation result. */
type RepoPathResult = { ok: true; path: string } | { ok: false; message: string };

/** Return whether a value is a non-array record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Return whether a value is a supported runner name. */
function isRunner(value: unknown): value is Runner {
  return typeof value === 'string' && RUNNERS.has(value);
}

function diagnostic(
  code: string,
  message: string,
  extra: Partial<CoverageDiagnostic> = {}
): CoverageDiagnostic {
  return { code, message, ...extra };
}

/** Validate and normalize a repo-relative POSIX path. */
function normalizeRepoPath(value: unknown): RepoPathResult {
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
function repoFileExists(repoRoot: string, relativePath: string): boolean {
  const absolute = resolve(repoRoot, relativePath);
  const root = resolve(repoRoot);
  const rel = relative(root, absolute);
  if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return false;
  try {
    return existsSync(absolute) && statSync(absolute).isFile();
  } catch {
    return false;
  }
}

/** Verify that a Markdown document contains a heading whose text equals section. */
function documentHasSection(filePath: string, section: string): boolean {
  try {
    for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/u)) {
      const match = /^#{1,6}\s+(.+?)\s*#*\s*$/u.exec(line);
      if (match?.[1]?.trim() === section) return true;
    }
  } catch {
    return false;
  }
  return false;
}

function validatePolicy(raw: unknown, errors: CoverageDiagnostic[]): CoveragePolicy | null {
  if (!isRecord(raw)) {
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
  let baselineValue: CoveragePolicy['baseline'] | null = null;
  if (!isRecord(baseline)) {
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
      typeof covered === 'number' &&
      typeof total === 'number' &&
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
    } else if (typeof covered === 'number' && typeof total === 'number') {
      baselineValue = { covered, total };
    }
  }
  return minimumValid &&
    baselineValid &&
    baselineValue !== null &&
    typeof minimumPercent === 'number'
    ? {
        minimumPercent,
        minimumBasisPoints: Math.round(minimumPercent * 100),
        baseline: baselineValue
      }
    : null;
}

function validateTestEvidence(
  item: Record<string, unknown>,
  context: string,
  repoRoot: string,
  errors: CoverageDiagnostic[]
): Evidence | null {
  if (!isRunner(item.runner)) {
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

function validateManualEvidence(
  item: Record<string, unknown>,
  context: string,
  repoRoot: string,
  errors: CoverageDiagnostic[]
): Evidence | null {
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

function validateEvidence(
  raw: unknown,
  context: string,
  repoRoot: string,
  errors: CoverageDiagnostic[]
): Evidence[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.push(
      diagnostic('evidence-invalid', `${context}: evidence must be a non-empty array`, { context })
    );
    return [];
  }
  const evidence: Evidence[] = [];
  for (const [index, item] of raw.entries()) {
    const itemContext = `${context} evidence[${index}]`;
    if (!isRecord(item)) {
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
export function loadAndValidateManifest({
  repoRoot,
  raw,
  scenarios
}: {
  repoRoot: string;
  raw: string;
  scenarios: readonly ScenarioTuple[];
}): ManifestLoadResult {
  const errors: CoverageDiagnostic[] = [];
  const document = parseDocument(raw);
  if (document.errors.length > 0) {
    for (const error of document.errors) {
      errors.push(diagnostic('manifest-parse', `Manifest YAML error: ${error.message}`));
    }
    return { manifest: null, document: null, errors };
  }
  let root: unknown;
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
  if (!isRecord(root)) {
    errors.push(diagnostic('manifest-invalid', 'Manifest root must be a mapping'));
    return { manifest: null, document: null, errors };
  }
  const policy = validatePolicy(root.policy, errors);
  const rawScenarios = root.scenarios;
  if (!Array.isArray(rawScenarios)) {
    errors.push(diagnostic('manifest-scenarios-invalid', 'scenarios must be an array'));
    return { manifest: null, document, errors };
  }
  const scenarioMap = new Map<string, ScenarioTuple>();
  for (const tuple of scenarios) scenarioMap.set(scenarioKey(tuple), tuple);
  const seen = new Set<string>();
  const entries: ManifestScenario[] = [];
  for (const [index, rawEntry] of rawScenarios.entries()) {
    const context = `scenarios[${index}]`;
    if (!isRecord(rawEntry)) {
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
    const tuple: ScenarioTuple = { spec, requirement, scenario };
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
  return { manifest: { policy, scenarios: entries }, document, errors };
}

/** Read and validate a manifest file; unreadable files become diagnostics. */
export function loadManifest({
  repoRoot,
  manifestPath,
  scenarios
}: {
  repoRoot: string;
  manifestPath: string;
  scenarios: readonly ScenarioTuple[];
}): ManifestLoadResult {
  if (!repoFileExists(repoRoot, manifestPath)) {
    return {
      manifest: null,
      document: null,
      errors: [diagnostic('manifest-missing', `Coverage manifest not found: ${manifestPath}`)]
    };
  }
  let raw: string;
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
export function updateBaselineDocument(document: Document, covered: number, total: number): string {
  document.setIn(['policy', 'baseline', 'covered'], covered);
  document.setIn(['policy', 'baseline', 'total'], total);
  const text = document.toString();
  return text.endsWith('\n') ? text : `${text}\n`;
}
