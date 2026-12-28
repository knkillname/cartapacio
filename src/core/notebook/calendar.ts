/** Monday-start journal month grids and entry-day detection. */

import { asRelPath } from '../model/paths.js';
import type { StorageAdapter } from '../ports/storage.js';
import { journalRelativePath, parseDateParts } from './journal.js';

/** Date parts used by journal path helpers. */
export interface DateParts {
  /** Documented `year` property value. */
  year: number;
  /** Documented `month` property value. */
  month: number;
  /** Documented `day` property value. */
  day: number;
}

/** Build a Monday-start month grid with leading/trailing null padding cells. */
export function monthGrid(year: number, month: number): (DateParts | null)[] {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return [];
  const first = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const leading = (first.getUTCDay() + 6) % 7;
  const cells = leading + daysInMonth;
  const trailing = (7 - (cells % 7)) % 7;
  const grid: (DateParts | null)[] = [];
  for (let index = 0; index < leading; index += 1) grid.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) grid.push({ year, month, day });
  for (let index = 0; index < trailing; index += 1) grid.push(null);
  return grid;
}

/** Return date strings for days whose canonical journal entry exists as a regular file. */
export async function entryDays(
  storage: StorageAdapter,
  journalFolder: string,
  year: number,
  month: number
): Promise<Set<string>> {
  const days = new Set<string>();
  for (const cell of monthGrid(year, month)) {
    if (!cell) continue;
    const relative = journalRelativePath(journalFolder, cell);
    const stat = await storage.stat(asRelPath(relative));
    if (stat?.kind === 'file') days.add(parseDateParts(cell));
  }
  return days;
}
