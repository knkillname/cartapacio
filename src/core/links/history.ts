/** Back/forward navigation history with page-move path remapping. */

import { pageBaseFromContent, pageContentPath, remapPath, type RelPath } from '../model/paths.js';

const MAX_HISTORY = 50;

/** Bounded navigation history for opened page content paths. */
export class NavigationHistory {
  private entries: RelPath[] = [];
  private index = 0;

  get length(): number {
    return this.entries.length;
  }

  get isEmpty(): boolean {
    return this.entries.length === 0;
  }

  canGoBack(): boolean {
    return this.entries.length > 0 && this.index > 0;
  }

  canGoForward(): boolean {
    return this.entries.length > 0 && this.index + 1 < this.entries.length;
  }

  /** Record a newly opened page, dropping forward history and old entries past the limit. */
  push(path: RelPath): void {
    if (this.entries.length === 0) {
      this.entries.push(path);
      this.index = 0;
      return;
    }
    if (this.entries[this.index] === path) {
      this.entries.length = this.index + 1;
      return;
    }
    this.entries.length = this.index + 1;
    if (this.entries.length >= MAX_HISTORY) {
      const remove = this.entries.length + 1 - MAX_HISTORY;
      this.entries.splice(0, remove);
      this.index = Math.max(0, this.index - remove);
    }
    this.entries.push(path);
    this.index = this.entries.length - 1;
  }

  peekBack(): RelPath | null {
    return this.canGoBack() ? (this.entries[this.index - 1] ?? null) : null;
  }

  peekForward(): RelPath | null {
    return this.canGoForward() ? (this.entries[this.index + 1] ?? null) : null;
  }

  back(): RelPath | null {
    if (!this.canGoBack()) return null;
    this.index -= 1;
    return this.entries[this.index] ?? null;
  }

  forward(): RelPath | null {
    if (!this.canGoForward()) return null;
    this.index += 1;
    return this.entries[this.index] ?? null;
  }

  /** Remap history entries that point inside a moved page subtree. */
  remapForPageMove(oldBase: RelPath, newBase: RelPath): void {
    this.entries = this.entries.map((entry) => {
      const base = pageBaseFromContent(entry);
      if (!base) return entry;
      const mapped = remapPath(base, oldBase, newBase);
      return mapped ? pageContentPath(mapped) : entry;
    });
  }

  /** Snapshot entries and cursor for diagnostics/tests. */
  snapshot(): { entries: RelPath[]; index: number } {
    return { entries: [...this.entries], index: this.index };
  }
}
