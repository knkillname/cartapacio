<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { PageDto } from '@core/model/app';
import type { EnergyLevel } from '@core/productivity/metadata';
import type {
  ActionAnnotationInput,
  ActionDestination,
  ClarifyDecision,
  ProductivityItemSnapshot
} from '@core/productivity/workflow';
import { t, tf } from '../../i18n';
import { useNotebookStore } from '../../stores/notebook';
import { useProductivityStore } from '../../stores/productivity';
import ProductivityEmpty from './ProductivityEmpty.vue';

type DecisionMode =
  'reference' | 'someday' | 'next-action' | 'scheduled' | 'waiting' | 'project' | 'do-now' | null;

const notebook = useNotebookStore();
const productivity = useProductivityStore();
const mode = ref<DecisionMode>(null);
const text = ref('');
const error = ref<string | null>(null);
const busy = ref(false);
const contexts = ref('');
const minutes = ref('');
const energy = ref<'' | EnergyLevel>('');
const destination = ref('actions');
const waitingDestination = ref('waiting');
const scheduled = ref('');
const followUp = ref('');
const projectTitle = ref('');
const projectOutcome = ref('');
const referenceKind = ref<'existing' | 'new'>('new');
const referencePath = ref('');
const referenceTitle = ref('');

const inbox = computed(() => productivity.overview?.inbox ?? []);
const submitLabel = computed(() => {
  if (mode.value === 'project') return t('Create Project');
  if (mode.value === 'scheduled') return t('Schedule Action');
  if (mode.value === 'waiting') return t('Save Waiting Item');
  return t('Save Next Action');
});

const active = computed<ProductivityItemSnapshot | null>(() => {
  const item = inbox.value[0];
  if (!item) return null;
  return {
    notePath: item.notePath,
    blockStart: item.blockStart,
    blockEnd: item.blockEnd,
    blockText: item.blockText,
    text: item.text
  };
});
const activeKey = computed(() =>
  active.value
    ? `${active.value.notePath}|${active.value.blockStart}|${active.value.blockEnd}|${active.value.blockText}`
    : ''
);
const projects = computed(() =>
  (productivity.overview?.projects ?? []).filter((project) => project.status === 'active')
);
const referenceNotes = computed(() => {
  const notes: string[] = [];
  const walk = (nodes: readonly PageDto[]): void => {
    for (const page of nodes) {
      notes.push(String(page.contentPath));
      walk(page.subpages);
    }
  };
  if (notebook.snapshot) walk(notebook.snapshot.pages);
  return notes.filter((path) => path !== active.value?.notePath).sort((a, b) => a.localeCompare(b));
});

watch(
  activeKey,
  () => {
    text.value = active.value?.text ?? '';
    mode.value = null;
    error.value = null;
  },
  { immediate: true }
);

function parseContexts(): string[] {
  return contexts.value
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value !== '');
}

function annotationInput(): ActionAnnotationInput {
  const result: ActionAnnotationInput = {};
  const list = parseContexts();
  if (list.length > 0) result.contexts = list;
  const minutesRaw = String(minutes.value ?? '').trim();
  if (minutesRaw !== '' && Number(minutesRaw) > 0) {
    result.minutes = Math.floor(Number(minutesRaw));
  }
  if (energy.value !== '') result.energy = energy.value;
  return result;
}

function actionDestination(): ActionDestination {
  return destination.value === 'actions'
    ? { kind: 'actions' }
    : { kind: 'project', path: destination.value as never };
}

async function apply(decision: ClarifyDecision): Promise<void> {
  if (!active.value || busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    await productivity.clarify(active.value, decision);
    mode.value = null;
    contexts.value = '';
    minutes.value = '';
    energy.value = '';
    scheduled.value = '';
    followUp.value = '';
    projectTitle.value = '';
    projectOutcome.value = '';
    referencePath.value = '';
    referenceTitle.value = '';
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : t('The operation failed');
  } finally {
    busy.value = false;
  }
}

async function submitDiscard(): Promise<void> {
  await apply({ kind: 'discard' });
}

async function submitForm(): Promise<void> {
  if (mode.value === 'someday') {
    await apply({ kind: 'someday', text: text.value });
  } else if (mode.value === 'reference') {
    if (referenceKind.value === 'existing') {
      const path = referencePath.value || referenceNotes.value[0] || '';
      await apply({
        kind: 'reference',
        text: text.value,
        target: { kind: 'existing', path: path as never }
      });
    } else {
      await apply({
        kind: 'reference',
        text: text.value,
        target: {
          kind: 'new',
          path: referencePath.value as never,
          title: referenceTitle.value || text.value
        }
      });
    }
  } else if (mode.value === 'next-action') {
    await apply({
      kind: 'next-action',
      text: text.value,
      destination: actionDestination(),
      annotations: annotationInput()
    });
  } else if (mode.value === 'scheduled') {
    await apply({
      kind: 'scheduled',
      text: text.value,
      scheduled: scheduled.value,
      destination: actionDestination(),
      annotations: annotationInput()
    });
  } else if (mode.value === 'waiting') {
    await apply({
      kind: 'waiting',
      text: text.value,
      followUp: followUp.value || null,
      destination:
        waitingDestination.value === 'waiting'
          ? { kind: 'waiting' }
          : { kind: 'project', path: waitingDestination.value as never },
      annotations: annotationInput()
    });
  } else if (mode.value === 'project') {
    await apply({
      kind: 'project',
      text: text.value,
      title: projectTitle.value,
      outcome: projectOutcome.value,
      annotations: annotationInput()
    });
  }
}
</script>

<template>
  <section class="cp-productivity-panel" :aria-label="t('Inbox')">
    <header class="cp-productivity-panel-header">
      <div>
        <h3>{{ t('Inbox') }}</h3>
        <p class="cp-row-description">
          {{ tf('%1$s items waiting to be clarified', [inbox.length]) }}
        </p>
      </div>
    </header>

    <ProductivityEmpty
      v-if="!active"
      :title="t('Inbox Is Empty')"
      :description="t('Everything captured has been clarified')"
    />

    <div v-else class="cp-productivity-clarify">
      <label class="cp-field-label" for="productivity-clarify-text">{{ t('Item') }}</label>
      <textarea
        id="productivity-clarify-text"
        v-model="text"
        class="cp-textarea"
        rows="3"
      ></textarea>

      <div class="cp-productivity-decision-groups">
        <div class="cp-productivity-decision-group" role="group" :aria-label="t('Not Actionable')">
          <h4>{{ t('Not Actionable') }}</h4>
          <div class="cp-productivity-button-row">
            <button type="button" class="cp-button" :disabled="busy" @click="submitDiscard">
              {{ t('Discard') }}
            </button>
            <button
              type="button"
              class="cp-button"
              :aria-pressed="mode === 'reference'"
              @click="mode = 'reference'"
            >
              {{ t('Reference') }}
            </button>
            <button
              type="button"
              class="cp-button"
              :aria-pressed="mode === 'someday'"
              @click="mode = 'someday'"
            >
              {{ t('Someday') }}
            </button>
          </div>
        </div>
        <div class="cp-productivity-decision-group" role="group" :aria-label="t('Actionable')">
          <h4>{{ t('Actionable') }}</h4>
          <div class="cp-productivity-button-row">
            <button
              type="button"
              class="cp-button"
              :aria-pressed="mode === 'next-action'"
              @click="mode = 'next-action'"
            >
              {{ t('Next Action') }}
            </button>
            <button
              type="button"
              class="cp-button"
              :aria-pressed="mode === 'scheduled'"
              @click="mode = 'scheduled'"
            >
              {{ t('Scheduled') }}
            </button>
            <button
              type="button"
              class="cp-button"
              :aria-pressed="mode === 'waiting'"
              @click="mode = 'waiting'"
            >
              {{ t('Waiting For') }}
            </button>
            <button
              type="button"
              class="cp-button"
              :aria-pressed="mode === 'project'"
              @click="mode = 'project'"
            >
              {{ t('Project') }}
            </button>
            <button
              type="button"
              class="cp-button"
              :aria-pressed="mode === 'do-now'"
              @click="mode = 'do-now'"
            >
              {{ t('Do Now') }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="mode === 'someday'" class="cp-productivity-form">
        <button
          type="button"
          class="cp-button cp-button--suggested"
          :disabled="busy"
          @click="submitForm"
        >
          {{ t('Move to Someday') }}
        </button>
      </div>

      <div v-else-if="mode === 'reference'" class="cp-productivity-form">
        <fieldset class="cp-productivity-fieldset">
          <legend>{{ t('Reference Destination') }}</legend>
          <label class="cp-productivity-choice">
            <input v-model="referenceKind" type="radio" value="new" />
            {{ t('New page') }}
          </label>
          <label class="cp-productivity-choice">
            <input v-model="referenceKind" type="radio" value="existing" />
            {{ t('Existing page') }}
          </label>
        </fieldset>
        <div v-if="referenceKind === 'new'" class="cp-productivity-grid">
          <div class="cp-field">
            <label class="cp-field-label" for="productivity-reference-title">{{
              t('Title')
            }}</label>
            <input id="productivity-reference-title" v-model="referenceTitle" class="cp-input" />
          </div>
          <div class="cp-field">
            <label class="cp-field-label" for="productivity-reference-path">{{
              t('Page path')
            }}</label>
            <input
              id="productivity-reference-path"
              v-model="referencePath"
              class="cp-input"
              list="productivity-reference-notes"
            />
          </div>
        </div>
        <div v-else class="cp-field">
          <label class="cp-field-label" for="productivity-reference-existing">
            {{ t('Existing page') }}
          </label>
          <p v-if="referenceNotes.length === 0" class="cp-row-description">
            {{ t('No other pages available') }}
          </p>
          <p v-else-if="referenceNotes.length === 1" class="cp-productivity-caption">
            {{ referenceNotes[0] }}
          </p>
          <select
            v-else
            id="productivity-reference-existing"
            v-model="referencePath"
            class="cp-input"
          >
            <option v-for="note in referenceNotes" :key="note" :value="note">{{ note }}</option>
          </select>
        </div>
        <datalist id="productivity-reference-notes">
          <option v-for="note in referenceNotes" :key="note" :value="note"></option>
        </datalist>
        <button
          type="button"
          class="cp-button cp-button--suggested"
          :disabled="busy"
          @click="submitForm"
        >
          {{ t('Save Reference') }}
        </button>
      </div>

      <div
        v-else-if="
          mode === 'next-action' || mode === 'scheduled' || mode === 'waiting' || mode === 'project'
        "
        class="cp-productivity-form"
      >
        <div v-if="mode === 'project'" class="cp-productivity-grid">
          <div class="cp-field">
            <label class="cp-field-label" for="productivity-project-title">{{
              t('Project title')
            }}</label>
            <input id="productivity-project-title" v-model="projectTitle" class="cp-input" />
          </div>
          <div class="cp-field">
            <label class="cp-field-label" for="productivity-project-outcome">
              {{ t('Desired outcome') }}
            </label>
            <input id="productivity-project-outcome" v-model="projectOutcome" class="cp-input" />
          </div>
        </div>

        <div v-if="mode === 'scheduled'" class="cp-field">
          <label class="cp-field-label" for="productivity-scheduled-date">
            {{ t('Scheduled date and time') }}
          </label>
          <input
            id="productivity-scheduled-date"
            v-model="scheduled"
            class="cp-input"
            type="datetime-local"
          />
        </div>
        <div v-if="mode === 'waiting'" class="cp-field">
          <label class="cp-field-label" for="productivity-follow-date">
            {{ t('Follow-up date') }}
          </label>
          <input id="productivity-follow-date" v-model="followUp" class="cp-input" type="date" />
        </div>

        <div v-if="mode === 'next-action' || mode === 'scheduled'" class="cp-field">
          <label class="cp-field-label" for="productivity-destination">{{
            t('Destination')
          }}</label>
          <select
            v-if="projects.length > 0"
            id="productivity-destination"
            v-model="destination"
            class="cp-input"
          >
            <option value="actions">{{ t('Actions page') }}</option>
            <option v-for="project in projects" :key="project.path" :value="project.path">
              {{ project.title }}
            </option>
          </select>
          <p v-else class="cp-productivity-caption">{{ t('Actions page') }}</p>
        </div>
        <div v-if="mode === 'waiting'" class="cp-field">
          <label class="cp-field-label" for="productivity-waiting-destination">
            {{ t('Destination') }}
          </label>
          <select
            v-if="projects.length > 0"
            id="productivity-waiting-destination"
            v-model="waitingDestination"
            class="cp-input"
          >
            <option value="waiting">{{ t('Waiting page') }}</option>
            <option v-for="project in projects" :key="project.path" :value="project.path">
              {{ project.title }}
            </option>
          </select>
          <p v-else class="cp-productivity-caption">{{ t('Waiting page') }}</p>
        </div>

        <div class="cp-productivity-grid cp-productivity-grid--three">
          <div class="cp-field">
            <label class="cp-field-label" for="productivity-contexts">{{ t('Contexts') }}</label>
            <input
              id="productivity-contexts"
              v-model="contexts"
              class="cp-input"
              :placeholder="t('phone, desk')"
            />
          </div>
          <div class="cp-field">
            <label class="cp-field-label" for="productivity-minutes">{{ t('Minutes') }}</label>
            <input
              id="productivity-minutes"
              v-model="minutes"
              class="cp-input"
              type="number"
              min="1"
            />
          </div>
          <div class="cp-field">
            <label class="cp-field-label" for="productivity-energy">{{ t('Energy') }}</label>
            <select id="productivity-energy" v-model="energy" class="cp-input">
              <option value="">{{ t('Unspecified') }}</option>
              <option value="low">{{ t('Low') }}</option>
              <option value="medium">{{ t('Medium') }}</option>
              <option value="high">{{ t('High') }}</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          class="cp-button cp-button--suggested"
          :disabled="busy"
          @click="submitForm"
        >
          {{ submitLabel }}
        </button>
      </div>

      <div v-else-if="mode === 'do-now'" class="cp-productivity-form cp-productivity-now">
        <p>
          {{
            t(
              'Keep this item visible while you do it now, then mark it done or return it unchanged'
            )
          }}
        </p>
        <div class="cp-productivity-button-row">
          <button
            type="button"
            class="cp-button cp-button--suggested"
            :disabled="busy"
            @click="apply({ kind: 'do-now' })"
          >
            {{ t('Mark Done') }}
          </button>
          <button type="button" class="cp-button" @click="mode = null">
            {{ t('Return to Inbox') }}
          </button>
        </div>
      </div>

      <p v-if="error" class="cp-field-error" role="alert">{{ error }}</p>
    </div>
  </section>
</template>
