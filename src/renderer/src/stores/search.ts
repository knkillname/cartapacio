/** Renderer search store: debounced queries, streaming batches, cancellation, and activation. */

import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { compareSearchResults } from '@core/search/index';
import type { SearchBatchDto, SearchResultDto } from '@core/model/app';
import type { IpcEvent } from '@core/model/ipc';
import { useAppStore } from './app';
import { hostBridge } from './host';
import { useNotebookStore } from './notebook';

export const useSearchStore = defineStore('search', () => {
  const app = useAppStore();
  const notebook = useNotebookStore();
  const query = ref('');
  const results = ref<SearchResultDto[]>([]);
  const busy = ref(false);
  const done = ref(false);
  const focusRequest = ref(0);

  let generation = 0;
  let sequence = 0;
  let activeRequestId: string | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  function clearTimer(): void {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  }

  function cancelActive(): void {
    const requestId = activeRequestId;
    activeRequestId = null;
    if (!requestId) return;
    try {
      void hostBridge()
        .cancel(requestId)
        .catch(() => undefined);
    } catch {
      // no host bridge in isolated test contexts
    }
  }

  function resetResults(): void {
    results.value = [];
    done.value = false;
  }

  async function runSearch(queryText: string): Promise<void> {
    clearTimer();
    sequence += 1;
    const token = sequence;
    generation += 1;
    const currentGeneration = generation;
    cancelActive();
    const trimmed = queryText.trim();
    resetResults();
    if (!trimmed || !notebook.snapshot || notebook.contentView !== 'search') {
      busy.value = false;
      done.value = true;
      return;
    }
    busy.value = true;
    const workspaceId = notebook.snapshot.workspaceId;
    try {
      const started = await notebook.call<{ started: boolean; requestId: string }>(
        'search:start',
        { query: trimmed, generation: currentGeneration },
        workspaceId
      );
      if (
        token !== sequence ||
        notebook.contentView !== 'search' ||
        notebook.snapshot?.workspaceId !== workspaceId
      ) {
        try {
          void hostBridge()
            .cancel(started.requestId)
            .catch(() => undefined);
        } catch {
          // ignore cancellation errors for stale requests
        }
        return;
      }
      if (!done.value) activeRequestId = started.requestId;
    } catch (error) {
      if (token !== sequence) return;
      busy.value = false;
      done.value = true;
      app.showToast(error instanceof Error ? error.message : 'Search failed', { kind: 'error' });
    }
  }

  function schedule(): void {
    clearTimer();
    if (notebook.contentView !== 'search') return;
    if (query.value.trim() === '') {
      sequence += 1;
      generation += 1;
      cancelActive();
      resetResults();
      busy.value = false;
      done.value = true;
      return;
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void runSearch(query.value);
    }, 80);
  }

  async function open(): Promise<boolean> {
    if (!notebook.hasNotebook) return false;
    if (!(await notebook.flushPending())) return false;
    const alreadyOpen = notebook.contentView === 'search';
    notebook.openSearchView();
    focusRequest.value += 1;
    if (!alreadyOpen) await runSearch(query.value);
    return true;
  }

  function close(): void {
    clearTimer();
    sequence += 1;
    generation += 1;
    cancelActive();
    resetResults();
    busy.value = false;
    notebook.closeSearchView();
  }

  async function toggle(): Promise<void> {
    if (notebook.contentView === 'search') close();
    else await open();
  }

  function handleEvent(event: IpcEvent): void {
    if (event.type !== 'search:batch' && event.type !== 'search:done') return;
    if (notebook.contentView !== 'search') return;
    const workspaceId = notebook.snapshot?.workspaceId;
    if (event.workspaceId && workspaceId && event.workspaceId !== workspaceId) return;
    const data = event.data as
      (Partial<SearchBatchDto> & { generation?: number; error?: string }) | undefined;
    if (!data || data.generation !== generation) return;
    if (event.type === 'search:batch') {
      const batch = data as SearchBatchDto;
      if (Array.isArray(batch.results) && batch.results.length > 0) {
        const merged = new Map<string, SearchResultDto>();
        for (const item of results.value) merged.set(`${item.basePath}|${item.contentPath}`, item);
        for (const item of batch.results) merged.set(`${item.basePath}|${item.contentPath}`, item);
        results.value = [...merged.values()].sort(compareSearchResults);
      }
      if (batch.isFinal) {
        busy.value = false;
        done.value = true;
      }
      return;
    }
    const completion = data as { generation: number; error?: string };
    busy.value = false;
    done.value = true;
    activeRequestId = null;
    if (completion.error) app.showToast(completion.error, { kind: 'error' });
  }

  async function activate(result: SearchResultDto): Promise<void> {
    const pending = result.pending;
    close();
    await notebook.openContentPath(
      String(result.contentPath),
      pending ? result.title : undefined,
      pending ? true : undefined
    );
  }

  async function refresh(): Promise<void> {
    await runSearch(query.value);
  }

  watch(query, () => schedule());
  watch(
    () => notebook.contentView,
    (view) => {
      if (view !== 'search') {
        clearTimer();
        sequence += 1;
        generation += 1;
        cancelActive();
        resetResults();
        busy.value = false;
      }
    }
  );
  watch(
    () => notebook.snapshot?.workspaceId,
    (workspaceId, previous) => {
      if (workspaceId === previous) return;
      clearTimer();
      sequence += 1;
      generation += 1;
      cancelActive();
      resetResults();
      busy.value = false;
    }
  );
  watch(
    () => notebook.snapshot?.generation,
    (current, previous) => {
      if (current === previous || current === undefined) return;
      if (notebook.contentView === 'search' && query.value.trim() !== '') schedule();
    }
  );

  return {
    query,
    results,
    busy,
    done,
    focusRequest,
    open,
    close,
    toggle,
    refresh,
    activate,
    handleEvent
  };
});
