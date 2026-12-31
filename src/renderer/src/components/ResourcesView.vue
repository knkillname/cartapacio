<script setup lang="ts">
import { ref } from 'vue';
import type { ResourceEntryDto } from '@core/model/app';
import { formatLocaleFileSize } from '@core/i18n/index';
import { i18nState, t, tf } from '../i18n';
import { useNotebookStore } from '../stores/notebook';
import { useResourcesStore } from '../stores/resources';
import RenameResourceDialog from './RenameResourceDialog.vue';
import Icon from './Icon.vue';

const notebook = useNotebookStore();
const resources = useResourcesStore();
const failedImages = ref<Set<string>>(new Set());
const renameOpen = ref(false);
const renameTarget = ref<ResourceEntryDto | null>(null);
const renameError = ref<string | undefined>(undefined);

function imageFailed(filePath: string): void {
  failedImages.value = new Set(failedImages.value).add(filePath);
}

function openRename(resource: ResourceEntryDto): void {
  renameTarget.value = resource;
  renameError.value = undefined;
  renameOpen.value = true;
}

async function submitRename(name: string): Promise<void> {
  const target = renameTarget.value;
  if (!target) return;
  const error = await resources.rename(String(target.relativePath), name);
  if (error) {
    renameError.value = error;
  } else {
    renameOpen.value = false;
    renameTarget.value = null;
    renameError.value = undefined;
  }
}

function cancelRename(): void {
  renameOpen.value = false;
  renameTarget.value = null;
  renameError.value = undefined;
}

function activateResource(resource: ResourceEntryDto): void {
  resources.selectResource(resource);
  void resources.openResource(resource);
}
</script>

<template>
  <section class="cp-resources-view" :aria-label="t('Resources')">
    <div class="cp-resources-toolbar">
      <h2 class="cp-resources-heading">{{ t('Resources') }}</h2>
      <div class="cp-resources-toolbar-actions">
        <button
          type="button"
          class="cp-button cp-button--suggested"
          :aria-label="t('Add Resources')"
          :title="t('Add Resources')"
          @click="resources.add()"
        >
          {{ t('Add…') }}
        </button>
        <button
          type="button"
          class="cp-icon-button"
          :aria-label="t('Open Resources Directory')"
          :aria-description="
            resources.resourcesDirectoryDisabled
              ? resources.resourcesDirectoryDisabledReason
              : undefined
          "
          :title="
            resources.resourcesDirectoryDisabled
              ? resources.resourcesDirectoryDisabledReason
              : t('Open Resources Directory')
          "
          :disabled="resources.resourcesDirectoryDisabled"
          @click="resources.openResourcesFolder()"
        >
          <Icon name="folder" />
        </button>
        <div class="cp-resources-presentation" role="group" :aria-label="t('Presentation')">
          <button
            type="button"
            class="cp-icon-button"
            :aria-label="t('Grid View')"
            :title="t('Grid View')"
            :aria-pressed="resources.presentation === 'grid'"
            @click="resources.setPresentation('grid')"
          >
            <Icon name="grid" />
          </button>
          <button
            type="button"
            class="cp-icon-button"
            :aria-label="t('List View')"
            :title="t('List View')"
            :aria-pressed="resources.presentation === 'list'"
            @click="resources.setPresentation('list')"
          >
            <Icon name="list" />
          </button>
        </div>
      </div>
    </div>

    <section
      v-if="resources.loading && resources.resources.length === 0"
      class="cp-placeholder cp-status-page"
      :aria-label="t('Resources')"
    >
      <span class="cp-status-symbolic" aria-hidden="true"><Icon name="folder" :size="48" /></span>
      <h2>{{ t('Loading Resources') }}</h2>
      <p class="cp-row-description" role="status">{{ t('Reading page resources…') }}</p>
    </section>
    <section
      v-else-if="resources.resources.length === 0"
      class="cp-placeholder cp-status-page"
      :aria-label="t('Resources')"
    >
      <span class="cp-status-symbolic" aria-hidden="true"><Icon name="folder" :size="48" /></span>
      <h2>{{ t('No Resources') }}</h2>
      <p class="cp-row-description">
        {{ t('Add files to this page to keep them alongside its Markdown pages') }}
      </p>
      <div class="cp-placeholder-actions">
        <button
          type="button"
          class="cp-button cp-button--suggested"
          :aria-label="t('Add Resources')"
          :title="t('Add Resources')"
          @click="resources.add()"
        >
          {{ t('Add…') }}
        </button>
      </div>
    </section>
    <ul
      v-else
      :class="resources.presentation === 'grid' ? 'cp-resources-grid' : 'cp-resources-list'"
      role="list"
      :aria-label="t('Resources')"
    >
      <li
        v-for="resource in resources.resources"
        :key="resource.filePath"
        class="cp-resource-item"
        :class="{
          'cp-resource-item--selected': resources.selectedFilePath === String(resource.filePath)
        }"
      >
        <button
          type="button"
          class="cp-resource-open"
          :aria-label="tf('Open %1$s', [resource.name])"
          :aria-current="
            resources.selectedFilePath === String(resource.filePath) ? 'true' : undefined
          "
          @click="resources.selectResource(resource)"
          @dblclick="activateResource(resource)"
          @keydown.enter.prevent="activateResource(resource)"
          @keydown.space.prevent="activateResource(resource)"
        >
          <span
            v-if="resource.kind === 'image' && !failedImages.has(String(resource.filePath))"
            class="cp-resource-thumb-wrap"
          >
            <img
              :src="notebook.assetUrl(String(resource.filePath))"
              alt=""
              class="cp-resource-thumb"
              loading="lazy"
              @error="imageFailed(String(resource.filePath))"
            />
          </span>
          <span v-else class="cp-resource-icon" aria-hidden="true">
            <Icon :name="resource.kind === 'image' ? 'image' : 'file'" :size="32" />
          </span>
          <span class="cp-resource-name">{{ resource.name }}</span>
          <span class="cp-resource-path">{{ resource.relativePath }}</span>
          <span class="cp-resource-size">{{
            formatLocaleFileSize(resource.size, i18nState.locale)
          }}</span>
        </button>
        <div class="cp-resource-actions">
          <button
            type="button"
            class="cp-button cp-button--flat"
            :aria-label="tf('Rename %1$s', [resource.name])"
            @click.stop="openRename(resource)"
          >
            {{ t('Rename…') }}
          </button>
          <button
            type="button"
            class="cp-button cp-button--flat"
            :aria-label="tf('Delete %1$s', [resource.name])"
            @click.stop="resources.remove(String(resource.relativePath))"
          >
            {{ t('Delete') }}
          </button>
        </div>
      </li>
    </ul>

    <RenameResourceDialog
      :open="renameOpen"
      :initial-name="renameTarget?.name ?? ''"
      :error="renameError"
      @cancel="cancelRename"
      @submit="submitRename"
    />
  </section>
</template>
