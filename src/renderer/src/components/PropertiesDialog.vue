<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { formatLocaleDateTime } from '@core/i18n/index';
import { i18nState, t, tf } from '../i18n';
import { useNotebookStore } from '../stores/notebook';
import { usePropertiesStore } from '../stores/properties';
import ModalDialog from './ModalDialog.vue';
import MnemonicLabel from './MnemonicLabel.vue';
import { useSurfaceAccessKeys } from '../composables/useAccessKeys';

const notebook = useNotebookStore();
const properties = usePropertiesStore();
const tagInput = ref('');
const infoExpanded = ref(true);
const accessKeys = computed(() =>
  useSurfaceAccessKeys([t('Tags'), t('Page Information'), t('Close')])
);

const propertyValues = computed(() => properties.properties);
const infoEnabled = computed(() =>
  (notebook.snapshot?.config.activeFeatures ?? []).includes('page-information')
);
const pageInfo = computed(() => propertyValues.value?.pageInformation ?? null);

watch(
  () => properties.dialogOpen,
  (open) => {
    if (open) {
      tagInput.value = '';
      infoExpanded.value = true;
    }
  }
);

function formatTimestamp(value: string | null | undefined): string {
  if (!value) return t('None');
  return formatLocaleDateTime(value, i18nState.value.locale);
}

async function commitTags(): Promise<void> {
  const raw = tagInput.value;
  if (raw.trim() === '') return;
  const saved = await properties.addTags(raw);
  if (saved) tagInput.value = '';
}

function onTagKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' || event.key === ',') {
    event.preventDefault();
    void commitTags();
  }
}

async function removeTag(tag: string): Promise<void> {
  await properties.removeTag(tag);
}

async function activateLink(link: Parameters<typeof properties.activateLink>[0]): Promise<void> {
  await properties.activateLink(link);
}
</script>

<template>
  <ModalDialog :open="properties.dialogOpen" :title="t('Properties')" @close="properties.close()">
    <div v-if="propertyValues" class="cp-properties-dialog">
      <section class="cp-properties-tags" :aria-label="t('Tags')">
        <label class="cp-field-label" for="properties-tags-input">
          <MnemonicLabel :label="t('Tags')" :mnemonic="accessKeys[0] ?? null" />
        </label>
        <ul
          v-if="propertyValues.tags.length > 0"
          class="cp-tag-list"
          role="list"
          :aria-label="t('Tags')"
        >
          <li v-for="tag in propertyValues.tags" :key="tag" class="cp-tag-token">
            <span>{{ tag }}</span>
            <button
              type="button"
              class="cp-tag-remove"
              :disabled="!propertyValues.tagsEditable || properties.saving"
              :aria-label="tf('Remove tag %1$s', [tag])"
              :title="tf('Remove tag %1$s', [tag])"
              @click="removeTag(tag)"
            >
              <span aria-hidden="true">×</span>
            </button>
          </li>
        </ul>
        <input
          id="properties-tags-input"
          v-model="tagInput"
          class="cp-input cp-tag-input"
          type="text"
          data-autofocus
          :data-access-key="accessKeys[0] ?? undefined"
          :aria-keyshortcuts="accessKeys[0] ? `Alt+${accessKeys[0]}` : undefined"
          :disabled="!propertyValues.tagsEditable || properties.saving"
          :placeholder="propertyValues.tagsEditable ? t('Add tag') : t('Tags cannot be edited')"
          :aria-label="propertyValues.tagsEditable ? t('Add tag') : t('Tags cannot be edited')"
          @keydown="onTagKeydown"
        />
        <p v-if="!propertyValues.tagsEditable" class="cp-row-description cp-tags-immutable">
          {{ t('This page’s tags use an unsupported format and are kept unchanged') }}
        </p>
      </section>

      <dl class="cp-properties-timestamps">
        <div class="cp-property-row">
          <dt>{{ t('Created') }}</dt>
          <dd>{{ formatTimestamp(propertyValues.created) }}</dd>
        </div>
        <div class="cp-property-row">
          <dt>{{ t('Updated') }}</dt>
          <dd>{{ formatTimestamp(propertyValues.updated) }}</dd>
        </div>
      </dl>

      <p v-if="properties.error" class="cp-field-error" role="alert">{{ properties.error }}</p>

      <section
        v-if="infoEnabled && pageInfo"
        class="cp-page-information"
        :aria-label="t('Page Information')"
      >
        <button
          type="button"
          class="cp-info-toggle"
          :aria-expanded="infoExpanded ? 'true' : 'false'"
          :data-access-key="accessKeys[1] ?? undefined"
          :aria-keyshortcuts="accessKeys[1] ? `Alt+${accessKeys[1]}` : undefined"
          @click="infoExpanded = !infoExpanded"
        >
          <span aria-hidden="true">{{ infoExpanded ? '▾' : '▸' }}</span>
          <MnemonicLabel :label="t('Page Information')" :mnemonic="accessKeys[1] ?? null" />
        </button>
        <div v-if="infoExpanded" class="cp-info-sections">
          <section class="cp-info-section" :aria-label="t('What Links Here')">
            <h3>{{ t('What Links Here') }}</h3>
            <ul v-if="pageInfo.backlinks.length > 0" class="cp-info-links" role="list">
              <li v-for="link in pageInfo.backlinks" :key="link.contentPath">
                <button type="button" class="cp-info-link" @click="activateLink(link)">
                  {{ link.title }}
                </button>
              </li>
            </ul>
            <p v-else class="cp-row-description">{{ t('No pages link here yet') }}</p>
          </section>
          <section class="cp-info-section" :aria-label="t('See Also')">
            <h3>{{ t('See Also') }}</h3>
            <ul v-if="pageInfo.seeAlso.length > 0" class="cp-info-links" role="list">
              <li v-for="link in pageInfo.seeAlso" :key="link.contentPath">
                <button type="button" class="cp-info-link" @click="activateLink(link)">
                  {{ link.title }}
                </button>
              </li>
            </ul>
            <p v-else class="cp-row-description">{{ t('No outgoing links yet') }}</p>
          </section>
          <section class="cp-info-section" :aria-label="t('Related Pages')">
            <h3>{{ t('Related Pages') }}</h3>
            <ul v-if="pageInfo.related.length > 0" class="cp-info-links" role="list">
              <li v-for="link in pageInfo.related" :key="link.contentPath">
                <button type="button" class="cp-info-link" @click="activateLink(link)">
                  {{ link.title }}
                </button>
              </li>
            </ul>
            <p v-else class="cp-row-description">{{ t('No related pages yet') }}</p>
          </section>
          <section class="cp-info-section" :aria-label="t('Page Facts')">
            <h3>{{ t('Page Facts') }}</h3>
            <dl class="cp-facts-list">
              <div class="cp-fact-row">
                <dt>{{ t('Title') }}</dt>
                <dd>{{ pageInfo.facts.title }}</dd>
              </div>
              <div class="cp-fact-row">
                <dt>{{ t('Path') }}</dt>
                <dd>{{ pageInfo.facts.path }}</dd>
              </div>
              <div class="cp-fact-row">
                <dt>{{ t('Tags') }}</dt>
                <dd>
                  {{
                    pageInfo.facts.tagsSupported
                      ? pageInfo.facts.tags.length > 0
                        ? pageInfo.facts.tags.join(', ')
                        : t('None')
                      : t('Unsupported format')
                  }}
                </dd>
              </div>
              <div class="cp-fact-row">
                <dt>{{ t('Created') }}</dt>
                <dd>{{ formatTimestamp(pageInfo.facts.created) }}</dd>
              </div>
              <div class="cp-fact-row">
                <dt>{{ t('Updated') }}</dt>
                <dd>{{ formatTimestamp(pageInfo.facts.updated) }}</dd>
              </div>
              <div class="cp-fact-row">
                <dt>{{ t('Headings') }}</dt>
                <dd>{{ pageInfo.facts.headingCount }}</dd>
              </div>
              <div class="cp-fact-row">
                <dt>{{ t('Words') }}</dt>
                <dd>{{ pageInfo.facts.wordCount }}</dd>
              </div>
            </dl>
          </section>
        </div>
      </section>
    </div>
    <template #footer>
      <button
        type="button"
        class="cp-button"
        :data-access-key="accessKeys[2] ?? undefined"
        :aria-keyshortcuts="accessKeys[2] ? `Alt+${accessKeys[2]}` : undefined"
        @click="properties.close()"
      >
        <MnemonicLabel :label="t('Close')" :mnemonic="accessKeys[2] ?? null" />
      </button>
    </template>
  </ModalDialog>
</template>
