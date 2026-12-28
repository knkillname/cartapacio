/** Localized presentation for structured domain and runtime failures. */

import type { PathProblem } from '@core/model/paths';
import { t, tf } from './i18n';

interface ErrorLike {
  message?: unknown;
  code?: unknown;
  detail?: unknown;
  pathProblem?: PathProblem;
}

export interface ErrorPresentationOptions {
  resource?: boolean;
}

function isPathProblem(value: unknown): value is PathProblem {
  return Boolean(value && typeof value === 'object' && 'kind' in value);
}

function hiddenComponent(problem: PathProblem): string {
  if (problem.kind === 'hidden') return problem.segment;
  if ('path' in problem) return problem.path;
  if ('segment' in problem) return problem.segment;
  return '';
}

/** Render one localized user-facing failure message without raw domain reasons. */
export function presentError(
  error: unknown,
  fallback: string,
  options: ErrorPresentationOptions = {}
): string {
  if (!error || typeof error !== 'object') return fallback;
  const value = error as ErrorLike;
  const problem = isPathProblem(value.pathProblem) ? value.pathProblem : null;
  if (problem) {
    if (problem.kind === 'hidden') {
      const segment = hiddenComponent(problem);
      return options.resource
        ? tf('Resource name cannot contain the hidden component “%1$s”', [segment])
        : tf('The path cannot contain the hidden component “%1$s”', [segment]);
    }
    return options.resource ? t('The resource name is not valid') : t('The path is not valid');
  }
  if (value.code === 'io') {
    const detail =
      typeof value.detail === 'string' && value.detail !== ''
        ? value.detail
        : typeof value.message === 'string'
          ? value.message
          : '';
    return detail !== '' ? tf('The operation failed: %1$s', [detail]) : fallback;
  }
  return typeof value.message === 'string' && value.message !== '' ? value.message : fallback;
}
