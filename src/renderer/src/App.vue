<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import AppShell from './components/AppShell.vue';
import ToastHost from './components/ToastHost.vue';
import SidebarTree from './components/SidebarTree.vue';
import MainMenu from './components/MainMenu.vue';
import NoNotebookPlaceholder from './components/NoNotebookPlaceholder.vue';
import EmptyNotebookPlaceholder from './components/EmptyNotebookPlaceholder.vue';
import RecentNotebooksDialog from './components/RecentNotebooksDialog.vue';
import ReadView from './components/ReadView.vue';
import { actionForKeyboardEvent } from './composables/useShortcuts';
import { useAppStore } from './stores/app';
import { useNotebookStore } from './stores/notebook';
import { applyThemeToDocument } from './theme/applyTheme';
import type { ColorThemeId } from '@core/theme/themes';
import type { SystemAppearance } from '@core/model/types';
import type { IpcEvent } from '@core/model/ipc';
import type { NotebookSnapshotDto, PageDto } from '@core/model/app';

const app = useAppStore();
const notebook = useNotebookStore();
const sidebarCollapsed = ref(false);
const recentOpen = ref(false);

const journalActive = computed(() =>
  (notebook.snapshot?.config.activePlugins ?? []).includes('journal')
);

function refreshTheme(): void {
  applyThemeToDocument(app.colorTheme, app.appearance);
}

onMounted(async () => {
  refreshTheme();
  const bridge = window.cartapacio;
  if (!bridge) return;
  bridge.appReady();
  bridge.onBeforeClose(() => bridge.resolveClose(true));
  bridge.onOpenPath((path) => {
    void notebook.openPath(path);
  });
  bridge.onOpenPathError((reason) => {
    app.showToast(`Could not open folder: ${reason}`, { kind: 'error' });
  });
  bridge.onEvent((event: IpcEvent) => {
    if (event.type === 'appearance:changed' && event.data) {
      app.setAppearance(event.data as SystemAppearance);
      refreshTheme();
    } else if (event.type === 'notebook:changed' && event.data) {
      const data = event.data as { snapshot?: NotebookSnapshotDto };
      if (data.snapshot) notebook.applyExternalSnapshot(data.snapshot);
    } else if (event.type === 'toast:error' && event.data) {
      app.showToast((event.data as { message?: string }).message ?? 'Operation failed', {
        kind: 'error'
      });
    }
  });
  void bridge
    .request<SystemAppearance>('app:get-appearance')
    .then((appearance) => {
      app.setAppearance(appearance);
      refreshTheme();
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
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKeydown);
});

function onWindowKeydown(event: KeyboardEvent): void {
  const action = actionForKeyboardEvent(event);
  if (!action) return;
  if (action === 'history-back') {
    event.preventDefault();
    void notebook.goBack();
  } else if (action === 'history-forward') {
    event.preventDefault();
    void notebook.goForward();
  } else if (action === 'open-notebook') {
    event.preventDefault();
    void notebook.openNotebookDialog('open');
  } else if (action === 'new-page' && notebook.hasNotebook) {
    event.preventDefault();
    void newPage();
  }
}

async function onMenuAction(id: string): Promise<void> {
  if (id === 'open-notebook') await notebook.openNotebookDialog('open');
  else if (id === 'new-notebook') await notebook.openNotebookDialog('new');
  else if (id === 'recent-notebooks') {
    await notebook.loadRecent();
    recentOpen.value = true;
  } else if (
    id === 'notebook-settings' ||
    id === 'preferences' ||
    id === 'trash' ||
    id === 'about' ||
    id === 'today-journal' ||
    id === 'journal-date'
  ) {
    app.showToast('This surface is implemented in a later milestone', { kind: 'info' });
  }
}

async function selectRecent(root: string): Promise<void> {
  recentOpen.value = false;
  await notebook.openPath(root);
}

function selectPage(node: PageDto): void {
  void notebook.openBasePath(node);
}

function onPageContext(node: PageDto): void {
  app.showToast(`Page actions for ${node.title} are coming in the next milestone`, {
    kind: 'info'
  });
}

async function newPage(): Promise<void> {
  await notebook.createUntitled(null);
}

function setTheme(theme: ColorThemeId): void {
  app.setColorTheme(theme);
  refreshTheme();
}

defineExpose({ setTheme });
</script>

<template>
  <AppShell
    :sidebar-collapsed="sidebarCollapsed"
    :toc-open="false"
    @keydown.esc="sidebarCollapsed = true"
  >
    <template #header>
      <button
        type="button"
        class="cp-icon-button"
        aria-label="Sidebar"
        title="Sidebar"
        @click="sidebarCollapsed = !sidebarCollapsed"
      >
        <span aria-hidden="true">☰</span>
      </button>
      <button
        v-if="notebook.canGoBack"
        type="button"
        class="cp-icon-button"
        aria-label="Back"
        title="Back"
        @click="notebook.goBack"
      >
        <span aria-hidden="true">←</span>
      </button>
      <button
        v-if="notebook.canGoForward"
        type="button"
        class="cp-icon-button"
        aria-label="Forward"
        title="Forward"
        @click="notebook.goForward"
      >
        <span aria-hidden="true">→</span>
      </button>
      <button
        v-if="notebook.hasNotebook"
        type="button"
        class="cp-button"
        aria-label="New Page"
        title="New Page"
        @click="newPage"
      >
        New Page
      </button>
      <div class="cp-header-spacer"></div>
      <h1 class="cp-app-title">{{ notebook.activeTitle }}</h1>
      <div class="cp-header-spacer"></div>
    </template>

    <template #sidebar>
      <div class="cp-sidebar-toolbar">
        <MainMenu
          :has-notebook="notebook.hasNotebook"
          :journal-active="journalActive"
          @action="onMenuAction"
        />
        <span v-if="notebook.snapshot" class="cp-sidebar-title">{{
          notebook.snapshot.rootName
        }}</span>
      </div>
      <SidebarTree
        v-if="notebook.hasNotebook && notebook.hasPages"
        :pages="notebook.snapshot?.pages ?? []"
        :active-base-path="notebook.activeBasePath"
        :expanded="notebook.expanded"
        @select="selectPage"
        @toggle="notebook.toggleBranch"
        @context="onPageContext"
      />
      <p v-else-if="notebook.hasNotebook" class="cp-row-description">This notebook has no pages</p>
    </template>

    <template #banners />

    <NoNotebookPlaceholder
      v-if="!notebook.hasNotebook"
      @open="notebook.openNotebookDialog('open')"
      @create="notebook.openNotebookDialog('new')"
    />
    <EmptyNotebookPlaceholder v-else-if="!notebook.hasPages" @create="newPage" />
    <ReadView
      v-else-if="notebook.activePage && !notebook.openInEdit"
      :body="notebook.activePage.body"
      :content-path="notebook.activePage.contentPath"
    />
    <section v-else-if="notebook.activePage" class="cp-read-view">
      <h2>{{ notebook.activePage.displayTitle }}</h2>
      <pre class="cp-page-source">{{ notebook.activePage.body }}</pre>
    </section>
    <section v-else class="cp-placeholder">
      <h2>Select a page</h2>
      <p class="cp-row-description">Choose a page from the sidebar.</p>
    </section>

    <template #overlays>
      <RecentNotebooksDialog
        :open="recentOpen"
        :entries="notebook.recent"
        @close="recentOpen = false"
        @select="selectRecent"
      />
      <ToastHost />
    </template>
  </AppShell>
</template>
