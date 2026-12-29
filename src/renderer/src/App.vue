<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AppShell from './components/AppShell.vue';
import Icon from './components/Icon.vue';
import ToastHost from './components/ToastHost.vue';
import SidebarTree from './components/SidebarTree.vue';
import MainMenu from './components/MainMenu.vue';
import NoNotebookPlaceholder from './components/NoNotebookPlaceholder.vue';
import EmptyNotebookPlaceholder from './components/EmptyNotebookPlaceholder.vue';
import RecentNotebooksDialog from './components/RecentNotebooksDialog.vue';
import ReadView from './components/ReadView.vue';
import EditView from './components/EditView.vue';
import Banner from './components/Banner.vue';
import ConflictDialog from './components/ConflictDialog.vue';
import RecoveryDialog from './components/RecoveryDialog.vue';
import ContextMenu, { type ContextMenuItem } from './components/ContextMenu.vue';
import RenamePageDialog from './components/RenamePageDialog.vue';
import MovePageDialog from './components/MovePageDialog.vue';
import PopoverMenu from './components/PopoverMenu.vue';
import SearchBar from './components/SearchBar.vue';
import SearchView from './components/SearchView.vue';
import TasksView from './components/TasksView.vue';
import ProductivityView from './components/productivity/ProductivityView.vue';
import QuickCaptureDialog from './components/productivity/QuickCaptureDialog.vue';
import ProductivityLayoutDialog from './components/productivity/ProductivityLayoutDialog.vue';
import ResourcesView from './components/ResourcesView.vue';
import TrashDialog from './components/TrashDialog.vue';
import NotebookPickerDialog from './components/NotebookPickerDialog.vue';
import JournalCalendar from './components/JournalCalendar.vue';
import JournalDateDialog from './components/JournalDateDialog.vue';
import PropertiesDialog from './components/PropertiesDialog.vue';
import TocPanel from './components/TocPanel.vue';
import PreferencesDialog from './components/PreferencesDialog.vue';
import AboutDialog from './components/AboutDialog.vue';
import NotebookSettingsDialog from './components/NotebookSettingsDialog.vue';
import LocationEntry from './components/LocationEntry.vue';
import BreadcrumbsBar from './components/BreadcrumbsBar.vue';
import { parentPath } from '@core/model/index';
import { actionForKeyboardEvent } from './composables/useShortcuts';
import { t } from './i18n';
import { useAppStore } from './stores/app';
import { useNotebookStore } from './stores/notebook';
import { useSearchStore } from './stores/search';
import { useTasksStore } from './stores/tasks';
import { useProductivityStore } from './stores/productivity';
import { useResourcesStore } from './stores/resources';
import { useTrashStore } from './stores/trash';
import { useJournalStore } from './stores/journal';
import { usePropertiesStore } from './stores/properties';
import { useTocStore } from './stores/toc';
import { useSettingsStore } from './stores/settings';
import { useLocationStore } from './stores/location';
import type { DateParts } from '@core/notebook/index';
import type { ColorThemeId } from '@core/theme/themes';
import type { SystemAppearance } from '@core/model/types';
import type { IpcEvent } from '@core/model/ipc';
import type { NotebookSnapshotDto, PageDto } from '@core/model/app';
import type { RelPath } from '@core/model/paths';

const app = useAppStore();
const notebook = useNotebookStore();
const search = useSearchStore();
const tasks = useTasksStore();
const productivity = useProductivityStore();
const resources = useResourcesStore();
const trash = useTrashStore();
const journal = useJournalStore();
const properties = usePropertiesStore();
const toc = useTocStore();
const settings = useSettingsStore();
const location = useLocationStore();
const sidebarCollapsed = ref(false);
const recentOpen = ref(false);
const aboutOpen = ref(false);
const appInfo = ref({ name: 'Cartapacio', version: '' });
const journalDateOpen = ref(false);
const contextOpen = ref(false);
const contextX = ref(0);
const contextY = ref(0);
const contextNode = ref<PageDto | null>(null);
const contextItems = computed<ContextMenuItem[]>(() => [
  { id: 'new-subpage', label: t('New Subpage') },
  { id: 'rename', label: t('Rename…') },
  { id: 'move', label: t('Move…') },
  { id: 'properties', label: t('Properties') },
  { id: 'delete', label: t('Delete'), destructive: true }
]);
const renameOpen = ref(false);
const renameTarget = ref<PageDto | null>(null);
const renameError = ref<string | undefined>(undefined);
const moveOpen = ref(false);
const moveTarget = ref<PageDto | null>(null);
const moveError = ref<string | undefined>(undefined);
const pageMenuItems = computed(() => [
  { id: 'move', label: t('Move…') },
  { id: 'properties', label: t('Properties') },
  { id: 'delete', label: t('Delete') }
]);

const journalActive = computed(() =>
  (notebook.snapshot?.config.activePlugins ?? []).includes('journal')
);
const trashActive = computed(
  () => notebook.hasNotebook && (notebook.snapshot?.config.activePlugins ?? []).includes('trash')
);
watch(trashActive, (active) => {
  if (!active) trash.close();
});
const tasksExplorerActive = computed(() =>
  (notebook.snapshot?.config.activePlugins ?? []).includes('tasks-explorer')
);
const productivityActive = computed(() =>
  (notebook.snapshot?.config.activePlugins ?? []).includes('productivity')
);
const productivityToggleVisible = computed(
  () =>
    notebook.hasNotebook &&
    productivityActive.value &&
    (notebook.contentView === 'productivity' ||
      (notebook.contentView === 'content' && !notebook.openInEdit))
);
const tasksToggleVisible = computed(
  () =>
    notebook.hasNotebook &&
    tasksExplorerActive.value &&
    (notebook.contentView === 'tasks' ||
      (notebook.contentView === 'content' && !notebook.openInEdit))
);
const headerTitle = computed(() =>
  notebook.contentView === 'productivity' ? t('Productivity') : notebook.activeTitle
);
const editMode = computed(() => notebook.contentView === 'content' && notebook.openInEdit);
const globalControlsVisible = computed(
  () => notebook.hasNotebook && !editMode.value && notebook.contentView !== 'search'
);
const pageSurface = computed(
  () => notebook.contentView === 'content' || notebook.contentView === 'resources'
);
const showEditButton = computed(
  () =>
    notebook.hasNotebook &&
    notebook.activePage !== null &&
    (notebook.contentView === 'resources' ||
      (notebook.contentView === 'content' && !notebook.openInEdit))
);
const breadcrumbsActive = computed(() =>
  (notebook.snapshot?.config.activePlugins ?? []).includes('breadcrumbs')
);
const breadcrumbsVisible = computed(
  () =>
    breadcrumbsActive.value &&
    notebook.activePage !== null &&
    notebook.activeBasePath !== null &&
    ((notebook.contentView === 'content' && !notebook.openInEdit) ||
      notebook.contentView === 'resources')
);
const showResourcesToggle = computed(
  () =>
    notebook.hasNotebook &&
    notebook.activePage !== null &&
    (notebook.contentView === 'resources' ||
      (notebook.contentView === 'content' && !notebook.openInEdit))
);

onMounted(async () => {
  const bridge = window.cartapacio;
  if (!bridge) return;
  bridge.onBeforeClose(() => {
    void notebook.flushPending().then((ok) => bridge.resolveClose(ok));
  });
  bridge.onOpenPath((path) => {
    void notebook.openPath(path);
  });
  bridge.onOpenPathError((reason) => {
    app.showToast(`Could not open notebook: ${reason}`, { kind: 'error' });
  });
  bridge.onEvent((event: IpcEvent) => {
    if (event.type === 'appearance:changed' && event.data) {
      app.handleAppearanceChanged(event.data as SystemAppearance);
    } else if (event.type === 'notebook:changed' && event.data) {
      const data = event.data as { snapshot?: NotebookSnapshotDto };
      if (data.snapshot) notebook.applyExternalSnapshot(data.snapshot);
    } else if (event.type === 'search:batch' || event.type === 'search:done') {
      search.handleEvent(event);
    } else if (event.type === 'toast:error' && event.data) {
      app.showToast((event.data as { message?: string }).message ?? 'Operation failed', {
        kind: 'error'
      });
    }
  });
  void app.initializeAppearance(bridge);
  void toc.initialize();
  void settings.initialize();
  void bridge
    .request<{ name?: string; version?: string }>('app:get-info')
    .then((info) => {
      appInfo.value = {
        name: info?.name || 'Cartapacio',
        version: info?.version || ''
      };
    })
    .catch(() => undefined);
  void bridge
    .request<Record<string, unknown>>('app:get-platform-capabilities')
    .then((caps) => {
      app.capabilities = caps;
    })
    .catch(() => undefined);
  await notebook.initialize();
  window.addEventListener('keydown', onWindowKeydown);
  // Signal readiness only after initial restore so startup folder paths cannot race it.
  bridge.appReady();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKeydown);
});

function onWindowKeydown(event: KeyboardEvent): void {
  const action = actionForKeyboardEvent(event);
  if (!action) return;
  if (action === 'history-back' && globalControlsVisible.value) {
    event.preventDefault();
    void notebook.goBack();
  } else if (action === 'history-forward' && globalControlsVisible.value) {
    event.preventDefault();
    void notebook.goForward();
  } else if (action === 'open-notebook') {
    event.preventDefault();
    notebook.requestNotebookDialog('open');
  } else if (action === 'new-page' && globalControlsVisible.value) {
    event.preventDefault();
    void newPage();
  } else if (action === 'save' && editMode.value) {
    event.preventDefault();
    void notebook.savePage();
  } else if (
    action === 'toggle-edit' &&
    notebook.activePage &&
    (notebook.contentView === 'content' || notebook.contentView === 'resources')
  ) {
    event.preventDefault();
    void notebook.toggleEditMode();
  } else if (action === 'search' && notebook.hasNotebook) {
    event.preventDefault();
    void search.open();
  } else if (action === 'location' && notebook.hasNotebook) {
    event.preventDefault();
    location.open();
  } else if (action === 'journal-today' && notebook.hasNotebook && journalActive.value) {
    event.preventDefault();
    void journal.openToday();
  } else if (
    action === 'productivity-capture' &&
    notebook.hasNotebook &&
    productivityActive.value
  ) {
    event.preventDefault();
    productivity.openCapture();
  } else if (action === 'toggle-toc' && toc.available) {
    event.preventDefault();
    void toc.toggle();
  } else if (
    action === 'properties' &&
    notebook.contentView === 'content' &&
    notebook.activePage !== null &&
    notebook.activeBasePath !== null
  ) {
    event.preventDefault();
    void flushBeforeAction().then((ok) => {
      if (!ok) return;
      const base = notebook.activeBasePath;
      if (base) return properties.openProperties(String(base));
    });
  } else if (action === 'close-window' || action === 'quit') {
    event.preventDefault();
    window.close();
  }
}

async function toggleTasksFromHeader(): Promise<void> {
  if (notebook.contentView === 'search') search.close();
  await tasks.toggle();
}

async function onMenuAction(id: string): Promise<void> {
  if (id === 'open-notebook') notebook.requestNotebookDialog('open');
  else if (id === 'new-notebook') notebook.requestNotebookDialog('new');
  else if (id === 'recent-notebooks') {
    await notebook.loadRecent();
    recentOpen.value = true;
  } else if (id === 'trash') {
    if (trashActive.value) await trash.open();
  } else if (id === 'today-journal') {
    if (journalActive.value) await journal.openToday();
  } else if (id === 'journal-date') {
    if (journalActive.value) journalDateOpen.value = true;
  } else if (id === 'productivity') {
    if (productivityActive.value) await productivity.open();
  } else if (id === 'capture-idea') {
    if (productivityActive.value) productivity.openCapture();
  } else if (id === 'notebook-settings') {
    await settings.openNotebookSettings();
  } else if (id === 'preferences') {
    await settings.openPreferences();
  } else if (id === 'about') {
    aboutOpen.value = true;
  }
}

async function selectRecent(root: string): Promise<void> {
  recentOpen.value = false;
  await notebook.openPath(root);
}

function selectPage(node: PageDto): void {
  void notebook.openBasePath(node);
}

function onPageContext(node: PageDto, event: MouseEvent | KeyboardEvent): void {
  contextNode.value = node;
  if (event instanceof MouseEvent && (event.clientX !== 0 || event.clientY !== 0)) {
    contextX.value = event.clientX;
    contextY.value = event.clientY;
  } else {
    const target = event.currentTarget as HTMLElement | null;
    const rect = target?.getBoundingClientRect();
    contextX.value = rect ? rect.left + rect.width / 2 : 200;
    contextY.value = rect ? rect.bottom : 120;
  }
  contextOpen.value = true;
}

function closeContextMenu(): void {
  contextOpen.value = false;
}

async function flushBeforeAction(): Promise<boolean> {
  return notebook.flushPending();
}

async function onContextSelect(id: string): Promise<void> {
  const node = contextNode.value;
  contextOpen.value = false;
  if (!node) return;
  if (!(await flushBeforeAction())) return;
  if (id === 'new-subpage') {
    await notebook.createUntitled(node.basePath);
  } else if (id === 'rename') {
    renameTarget.value = node;
    renameError.value = undefined;
    renameOpen.value = true;
  } else if (id === 'move') {
    moveTarget.value = node;
    moveError.value = undefined;
    moveOpen.value = true;
  } else if (id === 'properties') {
    await properties.openProperties(String(node.basePath));
  } else if (id === 'delete') {
    await deletePageAction(node);
  }
}

async function deletePageAction(node: PageDto): Promise<void> {
  const result = await notebook.deletePage(node.basePath);
  if (!result) return;
  app.showToast('Page deleted', {
    kind: 'info',
    actionLabel: 'Undo',
    onAction: () => {
      void notebook.restoreDeleted(result.deleted, result.trashId);
    }
  });
}

async function onPageMenuSelect(id: string): Promise<void> {
  const node = currentPageNode();
  if (!node) return;
  if (!(await flushBeforeAction())) return;
  if (id === 'move') {
    moveTarget.value = node;
    moveError.value = undefined;
    moveOpen.value = true;
  } else if (id === 'properties') {
    await properties.openProperties(String(node.basePath));
  } else if (id === 'delete') {
    await deletePageAction(node);
  }
}

function currentPageNode(): PageDto | null {
  const base = notebook.activeBasePath;
  if (!base) return null;
  const walk = (nodes: PageDto[]): PageDto | null => {
    for (const node of nodes) {
      if (node.basePath === base) return node;
      const found = walk(node.subpages);
      if (found) return found;
    }
    return null;
  };
  return walk(notebook.snapshot?.pages ?? []);
}

async function onRenameSubmit(title: string): Promise<void> {
  const target = renameTarget.value;
  if (!target) return;
  const error = await notebook.renamePage(target.basePath, title);
  if (error) {
    renameError.value = error;
  } else {
    renameOpen.value = false;
    renameTarget.value = null;
    renameError.value = undefined;
  }
}

async function onMoveSubmit(parentBase: string | null): Promise<void> {
  const target = moveTarget.value;
  if (!target) return;
  const error = await notebook.movePage(target.basePath, parentBase);
  if (error) {
    moveError.value = error;
  } else {
    moveOpen.value = false;
    moveTarget.value = null;
    moveError.value = undefined;
  }
}

async function newPage(): Promise<void> {
  if (!(await notebook.flushPending())) return;
  const active = notebook.activeBasePath;
  let parent: string | null = null;
  if (active) {
    const parentRel = parentPath(active as RelPath);
    parent = parentRel ? String(parentRel) : null;
  }
  await notebook.createUntitled(parent);
}

function onJournalDateOpen(parts: DateParts): void {
  journalDateOpen.value = false;
  void journal.openDate(parts);
}

function setTheme(theme: ColorThemeId): void {
  app.setColorTheme(theme);
}

defineExpose({ setTheme });
</script>

<template>
  <AppShell
    :sidebar-collapsed="sidebarCollapsed"
    :toc-open="toc.panelVisible"
    :breadcrumbs-open="breadcrumbsVisible"
    @keydown.esc="sidebarCollapsed = true"
  >
    <template #header>
      <button
        type="button"
        class="cp-icon-button"
        :aria-label="t('Sidebar')"
        :title="t('Sidebar')"
        :aria-expanded="!sidebarCollapsed"
        @click="sidebarCollapsed = !sidebarCollapsed"
      >
        <Icon name="sidebar" />
      </button>
      <button
        v-if="globalControlsVisible && notebook.canGoBack"
        type="button"
        class="cp-icon-button"
        :aria-label="t('Back')"
        :title="t('Back')"
        @click="notebook.goBack"
      >
        <Icon name="arrow-left" />
      </button>
      <button
        v-if="globalControlsVisible && notebook.canGoForward"
        type="button"
        class="cp-icon-button"
        :aria-label="t('Forward')"
        :title="t('Forward')"
        @click="notebook.goForward"
      >
        <Icon name="arrow-right" />
      </button>
      <button
        v-if="globalControlsVisible"
        type="button"
        class="cp-button"
        :aria-label="t('New Page')"
        :title="t('New Page')"
        @click="newPage"
      >
        {{ t('New Page') }}
      </button>
      <div class="cp-header-spacer"></div>
      <div class="cp-title-area">
        <LocationEntry v-if="location.active" />
        <button
          v-else-if="notebook.hasNotebook && notebook.contentView !== 'productivity'"
          type="button"
          class="cp-title-button"
          :aria-label="t('Enter Location')"
          :title="t('Enter Location (Ctrl+L)')"
          @click="location.open()"
        >
          <h1 class="cp-app-title">{{ headerTitle }}</h1>
        </button>
        <h1 v-else class="cp-app-title">{{ headerTitle }}</h1>
      </div>
      <div class="cp-header-spacer"></div>
      <button
        v-if="notebook.hasNotebook && !editMode"
        type="button"
        class="cp-icon-button"
        :aria-label="t('Search Pages')"
        :title="t('Search Pages')"
        :aria-pressed="notebook.contentView === 'search'"
        @click="search.toggle()"
      >
        <Icon name="search" />
      </button>
      <button
        v-if="productivityToggleVisible"
        type="button"
        class="cp-icon-button"
        :aria-label="t('Productivity')"
        :title="t('Productivity')"
        :aria-pressed="notebook.contentView === 'productivity'"
        @click="productivity.toggle()"
      >
        <Icon name="target" />
      </button>
      <button
        v-if="tasksToggleVisible"
        type="button"
        class="cp-icon-button"
        :aria-label="t('Tasks')"
        :title="t('Tasks')"
        :aria-pressed="notebook.contentView === 'tasks'"
        @click="toggleTasksFromHeader"
      >
        <Icon name="tasks" />
      </button>
      <button
        v-if="toc.available"
        type="button"
        class="cp-icon-button"
        :aria-label="t('Table of Contents')"
        :title="`${t('Table of Contents')} (F9)`"
        :aria-pressed="toc.tocOpen"
        @click="toc.toggle()"
      >
        <Icon name="toc" />
      </button>
      <button
        v-if="showResourcesToggle"
        type="button"
        class="cp-icon-button"
        :aria-label="t('Resources')"
        :title="t('Resources')"
        :aria-pressed="notebook.contentView === 'resources'"
        @click="resources.toggle()"
      >
        <Icon name="folder" />
      </button>
      <button
        v-if="notebook.hasNotebook && notebook.activePage && editMode"
        type="button"
        class="cp-button cp-button--suggested"
        :aria-label="t('Done Editing')"
        :title="t('Finish Editing')"
        @click="notebook.toggleEditMode"
      >
        <Icon name="check" :size="16" /> {{ t('Done') }}
      </button>
      <button
        v-else-if="showEditButton"
        type="button"
        class="cp-button"
        :aria-label="t('Edit Page')"
        :title="t('Edit Markdown')"
        @click="notebook.toggleEditMode"
      >
        <Icon name="edit" :size="16" /> {{ t('Edit') }}
      </button>
      <PopoverMenu
        v-if="notebook.hasNotebook && notebook.activePage && pageSurface && !editMode"
        :label="t('Page Menu')"
        icon="more"
        align="right"
        :items="pageMenuItems"
        @select="onPageMenuSelect"
      />
    </template>

    <template #breadcrumbs>
      <BreadcrumbsBar />
    </template>

    <template #search>
      <SearchBar v-if="notebook.contentView === 'search'" />
    </template>

    <template #contents>
      <TocPanel />
    </template>

    <template #sidebar>
      <div class="cp-sidebar-toolbar">
        <MainMenu
          :has-notebook="notebook.hasNotebook"
          :journal-active="journalActive"
          :trash-active="trashActive"
          :productivity-active="productivityActive"
          @action="onMenuAction"
        />
        <span v-if="notebook.snapshot" class="cp-sidebar-title">{{
          notebook.snapshot.rootName
        }}</span>
        <button
          v-if="journalActive && notebook.hasNotebook"
          type="button"
          class="cp-icon-button"
          :aria-label="t('Journal Calendar')"
          :title="t('Journal Calendar')"
          :aria-pressed="journal.sidebarCalendarOpen"
          @click="journal.toggleCalendar()"
        >
          <Icon name="calendar" />
        </button>
      </div>
      <JournalCalendar
        v-if="journalActive && notebook.hasNotebook && journal.sidebarCalendarOpen"
      />
      <SidebarTree
        v-else-if="notebook.hasNotebook && notebook.hasPages"
        :pages="notebook.snapshot?.pages ?? []"
        :active-base-path="notebook.activeBasePath"
        :expanded="notebook.expanded"
        @select="selectPage"
        @toggle="notebook.toggleBranch"
        @context="onPageContext"
      />
      <p v-else-if="notebook.hasNotebook" class="cp-row-description">
        {{ t('This notebook has no pages') }}
      </p>
    </template>

    <template #banners>
      <Banner
        v-if="notebook.recoverySnapshots.length > 0"
        kind="warning"
        :title="t('Unsaved changes recovered')"
        :message="t('Cartapacio found unsaved edits from a previous session')"
      >
        <template #actions>
          <button
            type="button"
            class="cp-button"
            @click="
              notebook.loadRecovery();
              notebook.recoveryDialogOpen = true;
            "
          >
            {{ t('Review') }}
          </button>
        </template>
      </Banner>
    </template>

    <SearchView v-if="notebook.contentView === 'search'" />
    <TasksView v-else-if="notebook.contentView === 'tasks'" />
    <ProductivityView v-else-if="notebook.contentView === 'productivity'" />
    <ResourcesView v-else-if="notebook.contentView === 'resources'" />
    <NoNotebookPlaceholder
      v-else-if="!notebook.hasNotebook"
      @open="notebook.requestNotebookDialog('open')"
      @create="notebook.requestNotebookDialog('new')"
    />
    <EmptyNotebookPlaceholder v-else-if="!notebook.hasPages" @create="newPage" />
    <EditView v-else-if="notebook.activePage && notebook.openInEdit" />
    <ReadView
      v-else-if="notebook.activePage"
      :body="notebook.activePage.body"
      :content-path="notebook.activePage.contentPath"
    />
    <section v-else class="cp-placeholder">
      <h2>{{ t('Select a Page') }}</h2>
      <p class="cp-row-description">{{ t('Choose a page from the sidebar') }}</p>
    </section>

    <template #overlays>
      <RecentNotebooksDialog
        :open="recentOpen"
        :entries="notebook.recent"
        @close="recentOpen = false"
        @select="selectRecent"
      />
      <ConflictDialog
        :open="notebook.conflictModalOpen"
        :conflict="notebook.conflict"
        @cancel="notebook.cancelConflict"
        @reload="notebook.reloadFromDisk"
        @overwrite="notebook.resolveConflictOverwrite"
      />
      <RecoveryDialog
        :open="notebook.recoveryDialogOpen"
        :snapshots="notebook.recoverySnapshots"
        @close="notebook.recoveryDialogOpen = false"
        @restore="notebook.restoreRecovery"
        @discard="notebook.discardRecovery"
      />
      <RenamePageDialog
        :open="renameOpen"
        :initial-title="renameTarget?.title ?? ''"
        :error="renameError"
        @cancel="renameOpen = false"
        @submit="onRenameSubmit"
      />
      <MovePageDialog
        :open="moveOpen"
        :pages="notebook.snapshot?.pages ?? []"
        :target-base-path="moveTarget?.basePath ?? ''"
        :error="moveError"
        @cancel="moveOpen = false"
        @submit="onMoveSubmit"
      />
      <ContextMenu
        :open="contextOpen"
        :x="contextX"
        :y="contextY"
        :items="contextItems"
        @select="onContextSelect"
        @close="closeContextMenu"
      />
      <TrashDialog />
      <NotebookPickerDialog
        :open="notebook.notebookChooserMode !== null"
        :mode="notebook.notebookChooserMode ?? 'open'"
        @close="notebook.closeNotebookChooser()"
        @choose="notebook.chooseNotebookKind($event)"
      />
      <JournalDateDialog
        :open="journalDateOpen"
        @cancel="journalDateOpen = false"
        @open="onJournalDateOpen"
      />
      <PropertiesDialog />
      <QuickCaptureDialog />
      <ProductivityLayoutDialog />
      <PreferencesDialog />
      <NotebookSettingsDialog />
      <AboutDialog
        :open="aboutOpen"
        :name="appInfo.name"
        :version="appInfo.version"
        @close="aboutOpen = false"
      />
      <ToastHost />
    </template>
  </AppShell>
</template>
