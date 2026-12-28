/**
 * Versioned app-local productivity review state. This state is separate from
 * notebook notes and is never written by MCP; malformed or missing text falls
 * back to a fresh review state.
 */

export const REVIEW_SECTION_IDS = [
  'inbox',
  'calendar',
  'projects',
  'waiting',
  'someday',
  'capture'
] as const;

/** Documented `ReviewSectionId` type alias. */
export type ReviewSectionId = (typeof REVIEW_SECTION_IDS)[number];

/** Documented `ReviewProgress` contract. */
export interface ReviewProgress {
  /** Documented `currentSection` property value. */
  currentSection: ReviewSectionId;
  /** Documented `completedSections` property value. */
  completedSections: ReviewSectionId[];
}

/** Documented `ProductivityReviewState` contract. */
export interface ProductivityReviewState {
  /** Documented `lastCompletedAt` property value. */
  lastCompletedAt: string | null;
  /** Documented `inProgress` property value. */
  inProgress: ReviewProgress | null;
}

/** Default state for a notebook with no saved review progress. */
export function defaultReviewState(): ProductivityReviewState {
  return { lastCompletedAt: null, inProgress: null };
}

/** Documented `isSection`. */
function isSection(value: string): value is ReviewSectionId {
  return (REVIEW_SECTION_IDS as readonly string[]).includes(value);
}

/** Documented `isValidTimestamp`. */
function isValidTimestamp(value: string): boolean {
  return !Number.isNaN(Date.parse(value));
}

/** Parse versioned review state text, returning defaults for missing/malformed input. */
export function parseReviewState(contents: string | null): ProductivityReviewState {
  if (contents === null) return defaultReviewState();
  let version: string | null = null;
  let lastCompletedAt: string | null = null;
  let inProgress = false;
  let currentSection: ReviewSectionId | null = null;
  let completedSections: ReviewSectionId[] = [];
  for (const rawLine of contents.split('\n')) {
    if (rawLine.trim() === '') continue;
    const equals = rawLine.indexOf('=');
    if (equals < 0) return defaultReviewState();
    const key = rawLine.slice(0, equals);
    const value = rawLine.slice(equals + 1);
    switch (key) {
      case 'version':
        version = value;
        break;
      case 'last_review':
        if (value === '') lastCompletedAt = null;
        else if (!isValidTimestamp(value)) return defaultReviewState();
        else lastCompletedAt = value;
        break;
      case 'in_progress':
        if (value === 'true') inProgress = true;
        else if (value === 'false') inProgress = false;
        else return defaultReviewState();
        break;
      case 'section':
        if (!isSection(value)) return defaultReviewState();
        currentSection = value;
        break;
      case 'completed': {
        const entries = value.split(',').filter((entry) => entry !== '');
        const valid: ReviewSectionId[] = [];
        for (const entry of entries) {
          if (!isSection(entry)) return defaultReviewState();
          valid.push(entry);
        }
        completedSections = valid;
        break;
      }
      default:
        break;
    }
  }
  if (version !== '1') return defaultReviewState();
  return {
    lastCompletedAt,
    inProgress: inProgress && currentSection !== null ? { currentSection, completedSections } : null
  };
}

/** Serialize canonical version-1 review state text. */
export function serializeReviewState(state: ProductivityReviewState): string {
  const lines = ['version=1', `last_review=${state.lastCompletedAt ?? ''}`];
  if (state.inProgress) {
    lines.push('in_progress=true');
    lines.push(`section=${state.inProgress.currentSection}`);
    lines.push(`completed=${state.inProgress.completedSections.join(',')}`);
  } else {
    lines.push('in_progress=false');
  }
  return `${lines.join('\n')}\n`;
}

/** Start a new review or resume an existing one without discarding progress. */
export function startOrResumeReview(state: ProductivityReviewState): ProductivityReviewState {
  if (state.inProgress)
    return {
      ...state,
      inProgress: {
        ...state.inProgress,
        completedSections: [...state.inProgress.completedSections]
      }
    };
  return { ...state, inProgress: { currentSection: 'inbox', completedSections: [] } };
}

/** Mark a section complete and move to the next incomplete section. */
export function completeReviewSection(
  state: ProductivityReviewState,
  section: ReviewSectionId
): ProductivityReviewState {
  if (!state.inProgress) return startOrResumeReview(state);
  const completed = state.inProgress.completedSections.includes(section)
    ? state.inProgress.completedSections
    : [...state.inProgress.completedSections, section];
  const next = REVIEW_SECTION_IDS.find((id) => !completed.includes(id)) ?? section;
  return { ...state, inProgress: { currentSection: next, completedSections: completed } };
}

/** Close a review, recording only the completion timestamp in local state. */
export function finishReview(
  state: ProductivityReviewState,
  completedAt: string
): ProductivityReviewState {
  return { lastCompletedAt: completedAt, inProgress: null };
}
