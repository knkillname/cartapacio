<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import type { ReviewSectionId } from '@core/productivity/review';
import type {
  ProductivityAction,
  ProductivityProject,
  ProductivitySomedayItem
} from '@core/productivity/views';
import { filterNextActions, reviewSignals, todayView } from '@core/productivity/views';
import { t, tf } from '../../i18n';
import { useAppStore } from '../../stores/app';
import { useNotebookStore } from '../../stores/notebook';
import { useProductivityStore, type ProductivitySection } from '../../stores/productivity';
import ConfirmDialog from '../ConfirmDialog.vue';
import Icon from '../Icon.vue';
import PopoverMenu, { type MenuItem } from '../PopoverMenu.vue';
import ProductivityEmpty from './ProductivityEmpty.vue';
import ProductivityActionRow from './ProductivityActionRow.vue';
import ProductivityInbox from './ProductivityInbox.vue';

const app = useAppStore();
const notebook = useNotebookStore();
const productivity = useProductivityStore();
const captureField = ref<HTMLInputElement | null>(null);
const inlineCaptureText = ref('');
const capturing = ref(false);

async function focusCapture(): Promise<void> {
  await nextTick();
  if (captureField.value && !captureField.value.disabled) captureField.value.focus();
}

onMounted(() => {
  void focusCapture();
});
watch(
  () => productivity.captureVersion,
  () => {
    inlineCaptureText.value = '';
    if (!capturing.value) void focusCapture();
  }
);

async function submitInlineCapture(): Promise<void> {
  if (inlineCaptureText.value.trim() === '') {
    await focusCapture();
    return;
  }
  capturing.value = true;
  try {
    const captured = await productivity.submitCapture(inlineCaptureText.value);
    if (captured) inlineCaptureText.value = '';
  } finally {
    capturing.value = false;
  }
  await nextTick();
  if (!productivity.layoutDialogOpen) captureField.value?.focus();
}

const sections = computed<{ id: ProductivitySection; label: string }[]>(() => [
  { id: 'inbox', label: t('Inbox') },
  { id: 'next', label: t('Next Actions') },
  { id: 'projects', label: t('Projects') },
  { id: 'waiting', label: t('Waiting For') },
  { id: 'scheduled', label: t('Scheduled') },
  { id: 'someday', label: t('Someday') },
  { id: 'today', label: t('Today') },
  { id: 'review', label: t('Review') }
]);

const reviewSections = computed<{ id: ReviewSectionId; label: string }[]>(() => [
  { id: 'inbox', label: t('Inbox') },
  { id: 'calendar', label: t('Calendar') },
  { id: 'projects', label: t('Projects') },
  { id: 'waiting', label: t('Waiting For') },
  { id: 'someday', label: t('Someday') },
  { id: 'capture', label: t('Capture Loose Ends') }
]);

const addPath = ref<string | null>(null);
const addText = ref('');
const addError = ref<string | null>(null);
const pendingDone = ref<ProductivityProject | null>(null);
const actionError = ref<string | null>(null);

const overview = computed(() => productivity.overview);
const dateKey = computed(() => {
  const now = new Date();
  return `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
});
const today = computed(() => (overview.value ? todayView(overview.value, dateKey.value) : null));
const signals = computed(() =>
  overview.value ? reviewSignals(overview.value, dateKey.value) : null
);
const filtered = computed(() =>
  overview.value
    ? filterNextActions(overview.value.nextActions, productivity.filters)
    : { matching: [], other: [] }
);
const contexts = computed(() => {
  const set = new Set<string>();
  for (const action of overview.value?.nextActions ?? []) {
    for (const context of action.contexts) set.add(context);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
});
const currentReviewSection = computed<ReviewSectionId>(
  () => productivity.review.inProgress?.currentSection ?? 'inbox'
);
const reviewAllDone = computed(() => {
  const completed = productivity.review.inProgress?.completedSections ?? [];
  return reviewSections.value.every((section) => completed.includes(section.id));
});

function reviewLabel(id: ReviewSectionId): string {
  return reviewSections.value.find((section) => section.id === id)?.label ?? '';
}

function statusLabel(status: 'active' | 'someday' | 'done'): string {
  if (status === 'active') return t('Active');
  if (status === 'someday') return t('Someday');
  return t('Done');
}

function selectSection(id: ProductivitySection): void {
  productivity.section = id;
}

function displayDate(value: string): string {
  const date = value.includes('T') ? new Date(value) : new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  const locale = (document.documentElement.lang || 'en').replace(/_/gu, '-');
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    ...(value.includes('T') ? { timeStyle: 'short' } : {})
  }).format(date);
}

function displayTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const locale = (document.documentElement.lang || 'en').replace(/_/gu, '-');
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function localizeDiagnostic(code: string): string {
  switch (code) {
    case 'invalid-project-metadata':
      return t('Invalid project metadata');
    case 'invalid-annotation':
      return t('Invalid action annotation');
    case 'duplicate-annotation':
      return t('Duplicate action annotation');
    case 'conflicting-annotation':
      return t('Conflicting action annotations');
    case 'follow-without-waiting':
      return t('Follow-up date without a waiting item');
    default:
      return t('The configured page is not a valid Cartapacio page');
  }
}

async function openPage(path: string): Promise<void> {
  await notebook.openTaskPage(path);
}

async function onComplete(action: ProductivityAction, event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  actionError.value = null;
  try {
    await productivity.completeAction(action);
  } catch (caught) {
    input.checked = false;
    actionError.value = caught instanceof Error ? caught.message : t('The operation failed');
    app.showToast(actionError.value, { kind: 'error' });
  }
}

async function changeStatus(
  project: ProductivityProject,
  status: 'active' | 'someday' | 'done'
): Promise<void> {
  try {
    await productivity.setProjectStatus(String(project.path), status);
  } catch (caught) {
    const error = caught as Error & { code?: string };
    if (error.code === 'open-tasks') {
      pendingDone.value = project;
      return;
    }
    app.showToast(error.message || t('The operation failed'), { kind: 'error' });
  }
}

async function confirmDone(): Promise<void> {
  const project = pendingDone.value;
  pendingDone.value = null;
  if (!project) return;
  try {
    await productivity.setProjectStatus(String(project.path), 'done', true);
  } catch (caught) {
    app.showToast(caught instanceof Error ? caught.message : t('The operation failed'), {
      kind: 'error'
    });
  }
}

function startAddAction(project: ProductivityProject): void {
  addPath.value = String(project.path);
  addText.value = '';
  addError.value = null;
}

async function submitAddAction(): Promise<void> {
  if (!addPath.value || addText.value.trim() === '') return;
  addError.value = null;
  try {
    await productivity.addAction({ kind: 'project', path: addPath.value as never }, addText.value);
    addText.value = '';
    addPath.value = null;
  } catch (caught) {
    addError.value = caught instanceof Error ? caught.message : t('The operation failed');
  }
}

async function somedayDecision(
  item: ProductivitySomedayItem,
  decision: 'next-action' | 'discard'
): Promise<void> {
  try {
    await productivity.clarify(
      {
        notePath: item.notePath,
        blockStart: item.blockStart,
        blockEnd: item.blockEnd,
        blockText: item.blockText,
        text: item.text
      },
      decision === 'discard'
        ? { kind: 'discard' }
        : {
            kind: 'next-action',
            text: item.text,
            destination: { kind: 'actions' }
          }
    );
  } catch (caught) {
    app.showToast(caught instanceof Error ? caught.message : t('The operation failed'), {
      kind: 'error'
    });
  }
}

function projectMenuItems(project: ProductivityProject): MenuItem[] {
  const items: MenuItem[] = [];
  if (project.status === 'active') items.push({ id: 'add-action', label: t('Add Action') });
  if (project.status !== 'done') items.push({ id: 'done', label: t('Mark Done') });
  if (project.status === 'active') {
    items.push({ id: 'someday', label: t('Move to Someday') });
  }
  if (project.status === 'someday') items.push({ id: 'active', label: t('Make Active') });
  return items;
}

function onProjectMenu(project: ProductivityProject, id: string): void {
  if (id === 'add-action') startAddAction(project);
  else if (id === 'done') void changeStatus(project, 'done');
  else if (id === 'someday') void changeStatus(project, 'someday');
  else if (id === 'active') void changeStatus(project, 'active');
}

function somedayMenuItems(): MenuItem[] {
  return [
    { id: 'next-action', label: t('Make Next Action') },
    { id: 'discard', label: t('Discard') }
  ];
}

function onSomedayMenu(item: ProductivitySomedayItem, id: string): void {
  void somedayDecision(item, id === 'discard' ? 'discard' : 'next-action');
}

function toggleContextFilter(context: string): void {
  productivity.filters.context = productivity.filters.context === context ? null : context;
}

async function startReview(): Promise<void> {
  await productivity.startReview();
}

async function completeReviewStep(): Promise<void> {
  await productivity.completeSection(currentReviewSection.value);
}

async function finishReviewAction(): Promise<void> {
  await productivity.finishCurrentReview();
}
</script>

<template>
  <section class="cp-productivity-view" :aria-label="t('Productivity')">
    <div class="cp-productivity-layout">
      <aside class="cp-productivity-sidebar">
        <nav :aria-label="t('Productivity Views')">
          <ul class="cp-productivity-sidebar-list">
            <li v-for="item in sections" :key="item.id">
              <button
                type="button"
                class="cp-productivity-nav-button"
                :aria-current="productivity.section === item.id ? 'page' : undefined"
                @click="selectSection(item.id)"
              >
                {{ item.label }}
              </button>
            </li>
          </ul>
        </nav>
      </aside>
      <div class="cp-productivity-content">
        <header class="cp-productivity-header">
          <div class="cp-productivity-capture">
            <form class="cp-productivity-inline-capture" @submit.prevent="submitInlineCapture">
              <input
                ref="captureField"
                v-model="inlineCaptureText"
                class="cp-input"
                type="text"
                :aria-label="t('Quick Capture')"
                :placeholder="t('Capture an idea…')"
                :aria-invalid="productivity.captureError ? 'true' : undefined"
                :disabled="capturing"
                @keydown.enter.prevent="submitInlineCapture"
              />
              <button type="submit" class="cp-button" :disabled="capturing">
                {{ t('Capture') }}
              </button>
            </form>
            <p v-if="productivity.captureError" class="cp-field-error" role="alert">
              {{ productivity.captureError }}
            </p>
          </div>
          <button
            type="button"
            class="cp-icon-button"
            :aria-label="t('Layout Settings')"
            :title="t('Layout Settings')"
            @click="productivity.openLayoutSettings()"
          >
            <Icon name="settings" />
          </button>
        </header>

        <div v-if="!productivity.layoutComplete" class="cp-placeholder cp-productivity-setup">
          <span class="cp-status-symbolic" aria-hidden="true">
            <Icon name="target" :size="48" />
          </span>
          <h2>{{ t('Configure Productivity') }}</h2>
          <p class="cp-row-description">
            {{ t('Choose where the inbox, actions, waiting, someday lists, and projects live') }}
          </p>
          <button
            type="button"
            class="cp-button cp-button--suggested"
            @click="productivity.openLayoutSettings()"
          >
            {{ t('Configure Layout') }}
          </button>
        </div>

        <p
          v-else-if="productivity.loading && !overview"
          class="cp-productivity-status"
          role="status"
        >
          <span class="cp-productivity-spinner" aria-hidden="true"></span>
          {{ t('Loading Productivity View…') }}
        </p>
        <div
          v-else-if="productivity.error"
          class="cp-productivity-status cp-productivity-error"
          role="alert"
        >
          <p>{{ productivity.error }}</p>
          <button type="button" class="cp-button" @click="productivity.refresh()">
            {{ t('Refresh') }}
          </button>
        </div>

        <template v-else-if="overview">
          <div
            v-if="overview.diagnostics.length > 0"
            class="cp-productivity-diagnostics"
            role="status"
          >
            <h3>{{ t('Issues to Review') }}</h3>
            <ul>
              <li v-for="(diagnostic, index) in overview.diagnostics" :key="index">
                <span>{{ localizeDiagnostic(diagnostic.code) }}</span>
                <span class="cp-productivity-caption">{{ diagnostic.path }}</span>
              </li>
            </ul>
          </div>

          <ProductivityInbox v-if="productivity.section === 'inbox'" />

          <section
            v-else-if="productivity.section === 'next'"
            class="cp-productivity-panel"
            :aria-label="t('Next Actions')"
          >
            <header class="cp-productivity-panel-header">
              <div>
                <h3>{{ t('Next Actions') }}</h3>
                <p class="cp-row-description">
                  {{ t('Choose by situation: context, time, and energy') }}
                </p>
              </div>
            </header>
            <div class="cp-productivity-filters">
              <div class="cp-field">
                <label class="cp-field-label" for="productivity-filter-context">{{
                  t('Context')
                }}</label>
                <select
                  v-if="contexts.length >= 2"
                  id="productivity-filter-context"
                  v-model="productivity.filters.context"
                  class="cp-input"
                >
                  <option :value="null">{{ t('Any context') }}</option>
                  <option v-for="context in contexts" :key="context" :value="context">
                    {{ context }}
                  </option>
                </select>
                <button
                  v-else-if="contexts.length === 1"
                  id="productivity-filter-context"
                  type="button"
                  class="cp-button"
                  :aria-pressed="productivity.filters.context === contexts[0]"
                  @click="toggleContextFilter(contexts[0]!)"
                >
                  {{ tf('Context: %1$s', [contexts[0]!]) }}
                </button>
                <p v-else class="cp-row-description">{{ t('No contexts yet') }}</p>
              </div>
              <div class="cp-field">
                <label class="cp-field-label" for="productivity-filter-time">{{
                  t('Time available')
                }}</label>
                <select
                  id="productivity-filter-time"
                  v-model.number="productivity.filters.maxMinutes"
                  class="cp-input"
                >
                  <option :value="null">{{ t('Any time') }}</option>
                  <option :value="15">{{ t('15 minutes') }}</option>
                  <option :value="30">{{ t('30 minutes') }}</option>
                  <option :value="60">{{ t('1 hour') }}</option>
                  <option :value="120">{{ t('2 hours') }}</option>
                </select>
              </div>
              <div class="cp-field">
                <label class="cp-field-label" for="productivity-filter-energy">{{
                  t('Energy')
                }}</label>
                <select
                  id="productivity-filter-energy"
                  v-model="productivity.filters.energy"
                  class="cp-input"
                >
                  <option :value="null">{{ t('Any energy') }}</option>
                  <option value="low">{{ t('Low') }}</option>
                  <option value="medium">{{ t('Medium') }}</option>
                  <option value="high">{{ t('High') }}</option>
                </select>
              </div>
            </div>
            <p v-if="actionError" class="cp-field-error" role="alert">{{ actionError }}</p>
            <ProductivityEmpty
              v-if="filtered.matching.length === 0 && filtered.other.length === 0"
              :title="t('No Next Actions')"
            />
            <ul v-if="filtered.matching.length > 0" class="cp-productivity-list" role="list">
              <ProductivityActionRow
                v-for="action in filtered.matching"
                :key="`${action.notePath}|${action.markerStart}`"
                :action="action"
                :complete-label="tf('Complete action: %1$s', [action.text])"
                @complete="onComplete"
                @open="openPage"
              />
            </ul>
            <div v-if="filtered.other.length > 0" class="cp-productivity-other">
              <h4>{{ t('Other Actions, Including Unclassified or Unestimated') }}</h4>
              <ul class="cp-productivity-list" role="list">
                <ProductivityActionRow
                  v-for="action in filtered.other"
                  :key="`${action.notePath}|${action.markerStart}`"
                  :action="action"
                  :complete-label="tf('Complete action: %1$s', [action.text])"
                  @complete="onComplete"
                  @open="openPage"
                />
              </ul>
            </div>
          </section>

          <section
            v-else-if="productivity.section === 'projects'"
            class="cp-productivity-panel"
            :aria-label="t('Projects')"
          >
            <header class="cp-productivity-panel-header">
              <h3>{{ t('Projects') }}</h3>
            </header>
            <ProductivityEmpty
              v-if="(overview.projects ?? []).length === 0"
              :title="t('No Projects Yet')"
              icon="folder"
            />
            <div v-if="addPath" class="cp-productivity-form cp-productivity-add-action">
              <label class="cp-field-label" for="productivity-add-action">{{
                t('New action')
              }}</label>
              <input id="productivity-add-action" v-model="addText" class="cp-input" />
              <p v-if="addError" class="cp-field-error" role="alert">{{ addError }}</p>
              <div class="cp-productivity-button-row">
                <button
                  type="button"
                  class="cp-button cp-button--suggested"
                  @click="submitAddAction"
                >
                  {{ t('Add Action') }}
                </button>
                <button type="button" class="cp-button" @click="addPath = null">
                  {{ t('Cancel') }}
                </button>
              </div>
            </div>
            <ul class="cp-productivity-card-list" role="list">
              <li
                v-for="project in overview.projects"
                :key="project.path"
                class="cp-productivity-card"
              >
                <div class="cp-productivity-card-header">
                  <button
                    type="button"
                    class="cp-productivity-row-main"
                    @click="openPage(String(project.path))"
                  >
                    <strong>{{ project.title }}</strong>
                    <span class="cp-productivity-caption">{{ project.outcome }}</span>
                  </button>
                  <span class="cp-productivity-tag">{{ statusLabel(project.status) }}</span>
                  <span
                    v-if="project.stalled"
                    class="cp-productivity-warning"
                    v-text="`● ${t('Stalled: No Next Step')}`"
                  ></span>
                </div>
                <p class="cp-productivity-caption">
                  {{
                    tf('%1$s open tasks · %2$s waiting · %3$s scheduled', [
                      project.openTaskCount,
                      project.waitingCount,
                      project.scheduledCount
                    ])
                  }}
                </p>
                <PopoverMenu
                  :label="t('Project Actions')"
                  icon="more"
                  align="right"
                  :items="projectMenuItems(project)"
                  @select="onProjectMenu(project, $event)"
                />
              </li>
            </ul>
          </section>

          <section
            v-else-if="productivity.section === 'waiting'"
            class="cp-productivity-panel"
            :aria-label="t('Waiting For')"
          >
            <header class="cp-productivity-panel-header">
              <h3>{{ t('Waiting For') }}</h3>
            </header>
            <ProductivityEmpty
              v-if="overview.waiting.length === 0"
              :title="t('Nothing Is Waiting Right Now')"
            />
            <ul v-else class="cp-productivity-list" role="list">
              <ProductivityActionRow
                v-for="action in overview.waiting"
                :key="`${action.notePath}|${action.markerStart}`"
                :action="action"
                :complete-label="tf('Mark received: %1$s', [action.text])"
                :extra-tag="
                  action.followUp
                    ? `● ${tf('Follow Up %1$s', [displayDate(action.followUp)])}`
                    : undefined
                "
                @complete="onComplete"
                @open="openPage"
              />
            </ul>
          </section>

          <section
            v-else-if="productivity.section === 'scheduled'"
            class="cp-productivity-panel"
            :aria-label="t('Scheduled')"
          >
            <header class="cp-productivity-panel-header">
              <h3>{{ t('Scheduled') }}</h3>
            </header>
            <ProductivityEmpty
              v-if="overview.scheduled.length === 0"
              :title="t('No Scheduled Commitments')"
              icon="calendar"
            />
            <ul v-else class="cp-productivity-list" role="list">
              <ProductivityActionRow
                v-for="action in overview.scheduled"
                :key="`${action.notePath}|${action.markerStart}`"
                :action="action"
                :complete-label="tf('Complete action: %1$s', [action.text])"
                :extra-tag="action.scheduled ? displayDate(action.scheduled) : undefined"
                @complete="onComplete"
                @open="openPage"
              />
            </ul>
          </section>

          <section
            v-else-if="productivity.section === 'someday'"
            class="cp-productivity-panel"
            :aria-label="t('Someday')"
          >
            <header class="cp-productivity-panel-header">
              <h3>{{ t('Someday') }}</h3>
            </header>
            <ProductivityEmpty
              v-if="overview.someday.length === 0"
              :title="t('Nothing Parked for Later')"
            />
            <ul v-else class="cp-productivity-list" role="list">
              <li
                v-for="item in overview.someday"
                :key="`${item.blockStart}|${item.blockText}`"
                class="cp-productivity-row"
              >
                <button
                  type="button"
                  class="cp-productivity-row-main"
                  @click="openPage(String(item.notePath))"
                >
                  <span>{{ item.text }}</span>
                  <span class="cp-productivity-caption">{{ item.notePath }}</span>
                </button>
                <PopoverMenu
                  :label="t('Someday Actions')"
                  icon="more"
                  align="right"
                  :items="somedayMenuItems()"
                  @select="onSomedayMenu(item, $event)"
                />
              </li>
            </ul>
          </section>

          <section
            v-else-if="productivity.section === 'today'"
            class="cp-productivity-panel"
            :aria-label="t('Today')"
          >
            <header class="cp-productivity-panel-header">
              <h3>{{ t('Today') }}</h3>
              <button type="button" class="cp-button" @click="selectSection('next')">
                {{ t('Choose a Next Action') }}
              </button>
            </header>
            <h4>{{ t('Scheduled Today') }}</h4>
            <p v-if="today?.scheduledToday.length === 0" class="cp-row-description">
              {{ t('Nothing Scheduled for Today') }}
            </p>
            <ul
              v-if="today && today.scheduledToday.length > 0"
              class="cp-productivity-list"
              role="list"
            >
              <ProductivityActionRow
                v-for="action in today.scheduledToday"
                :key="`${action.notePath}|${action.markerStart}`"
                :action="action"
                :complete-label="tf('Complete action: %1$s', [action.text])"
                :extra-tag="action.scheduled ? displayDate(action.scheduled) : undefined"
                @complete="onComplete"
                @open="openPage"
              />
            </ul>
            <h4>{{ t('Overdue Commitments') }}</h4>
            <p v-if="today?.scheduledOverdue.length === 0" class="cp-row-description">
              {{ t('No Overdue Commitments') }}
            </p>
            <ul
              v-if="today && today.scheduledOverdue.length > 0"
              class="cp-productivity-list"
              role="list"
            >
              <ProductivityActionRow
                v-for="action in today.scheduledOverdue"
                :key="`${action.notePath}|${action.markerStart}`"
                :action="action"
                :complete-label="tf('Complete action: %1$s', [action.text])"
                :warning="
                  action.scheduled
                    ? `● ${tf('Overdue %1$s', [displayDate(action.scheduled)])}`
                    : undefined
                "
                @complete="onComplete"
                @open="openPage"
              />
            </ul>
            <h4>{{ t('Follow-Ups Due') }}</h4>
            <p v-if="today?.waitingDue.length === 0" class="cp-row-description">
              {{ t('No Follow-Ups Due') }}
            </p>
            <ul
              v-if="today && today.waitingDue.length > 0"
              class="cp-productivity-list"
              role="list"
            >
              <ProductivityActionRow
                v-for="action in today.waitingDue"
                :key="`${action.notePath}|${action.markerStart}`"
                :action="action"
                :show-checkbox="false"
                :extra-tag="tf('Follow-Up %1$s', [displayDate(action.followUp ?? '')])"
                @open="openPage"
              />
            </ul>
          </section>

          <section v-else class="cp-productivity-panel" :aria-label="t('Review')">
            <header class="cp-productivity-panel-header">
              <h3>{{ t('Review') }}</h3>
              <span v-if="productivity.review.lastCompletedAt" class="cp-productivity-caption">
                {{
                  tf('Last Review: %1$s', [displayTimestamp(productivity.review.lastCompletedAt)])
                }}
              </span>
            </header>
            <div v-if="!productivity.review.inProgress" class="cp-productivity-review-intro">
              <p class="cp-row-description">
                {{
                  t(
                    'Review inbox, calendar, projects, waiting items, someday items, and loose ends'
                  )
                }}
              </p>
              <button type="button" class="cp-button cp-button--suggested" @click="startReview">
                {{
                  productivity.review.lastCompletedAt ? t('Start a New Review') : t('Start Review')
                }}
              </button>
            </div>
            <div v-else class="cp-productivity-review">
              <p class="cp-productivity-caption" role="status">
                {{
                  tf('%1$s of %2$s sections reviewed', [
                    productivity.review.inProgress.completedSections.length,
                    reviewSections.length
                  ])
                }}
              </p>
              <ol class="cp-productivity-review-steps">
                <li
                  v-for="step in reviewSections"
                  :key="step.id"
                  class="cp-productivity-review-step"
                  :aria-current="currentReviewSection === step.id ? 'step' : undefined"
                >
                  <span aria-hidden="true">
                    {{
                      productivity.review.inProgress.completedSections.includes(step.id) ? '✓' : '○'
                    }}
                  </span>
                  {{ reviewLabel(step.id) }}
                </li>
              </ol>

              <h4>{{ reviewLabel(currentReviewSection) }}</h4>
              <div v-if="currentReviewSection === 'inbox'" class="cp-productivity-review-body">
                <p>{{ tf('%1$s items remain in the inbox', [signals?.inboxCount ?? 0]) }}</p>
                <button type="button" class="cp-button" @click="selectSection('inbox')">
                  {{ t('Open Inbox') }}
                </button>
              </div>
              <div
                v-else-if="currentReviewSection === 'calendar'"
                class="cp-productivity-review-body"
              >
                <p>
                  {{
                    tf('%1$s scheduled today, %2$s overdue, %3$s upcoming', [
                      signals?.scheduledToday.length ?? 0,
                      signals?.scheduledOverdue.length ?? 0,
                      signals?.upcomingScheduled.length ?? 0
                    ])
                  }}
                </p>
                <button type="button" class="cp-button" @click="selectSection('scheduled')">
                  {{ t('Open Scheduled') }}
                </button>
              </div>
              <div
                v-else-if="currentReviewSection === 'projects'"
                class="cp-productivity-review-body"
              >
                <p v-if="(signals?.stalledProjects.length ?? 0) === 0">
                  {{ t('Every Active Project Has a Next Step') }}
                </p>
                <ul v-else>
                  <li v-for="project in signals?.stalledProjects ?? []" :key="project.path">
                    <span class="cp-productivity-warning">●</span> {{ project.title }} —
                    {{ project.outcome }}
                  </li>
                </ul>
                <button type="button" class="cp-button" @click="selectSection('projects')">
                  {{ t('Open Projects') }}
                </button>
              </div>
              <div
                v-else-if="currentReviewSection === 'waiting'"
                class="cp-productivity-review-body"
              >
                <p>
                  {{
                    tf('%1$s waiting items, %2$s with a due follow-up', [
                      signals?.waiting.length ?? 0,
                      signals?.waitingDue.length ?? 0
                    ])
                  }}
                </p>
                <button type="button" class="cp-button" @click="selectSection('waiting')">
                  {{ t('Open Waiting For') }}
                </button>
              </div>
              <div
                v-else-if="currentReviewSection === 'someday'"
                class="cp-productivity-review-body"
              >
                <p v-if="(signals?.someday.length ?? 0) === 0">
                  {{ t('Nothing Parked for Later') }}
                </p>
                <ul v-else>
                  <li
                    v-for="item in signals?.someday ?? []"
                    :key="`${item.blockStart}|${item.blockText}`"
                    class="cp-productivity-row"
                  >
                    <span>{{ item.text }}</span>
                  </li>
                </ul>
                <button type="button" class="cp-button" @click="selectSection('someday')">
                  {{ t('Open Someday') }}
                </button>
              </div>
              <div v-else class="cp-productivity-review-body">
                <p>{{ t('Capture any loose ends before finishing the review') }}</p>
                <button type="button" class="cp-button" @click="productivity.openCapture()">
                  {{ t('Quick Capture') }}
                </button>
              </div>

              <div class="cp-productivity-button-row">
                <button
                  v-if="!reviewAllDone"
                  type="button"
                  class="cp-button cp-button--suggested"
                  @click="completeReviewStep"
                >
                  {{ t('Mark Section Reviewed') }}
                </button>
                <button
                  v-else
                  type="button"
                  class="cp-button cp-button--suggested"
                  @click="finishReviewAction"
                >
                  {{ t('Finish Review') }}
                </button>
              </div>
            </div>
          </section>
        </template>
      </div>
    </div>

    <ConfirmDialog
      :open="pendingDone !== null"
      :title="t('Complete Project')"
      :message="
        tf('Project “%1$s” still has open tasks. Mark it done without changing them?', [
          pendingDone?.title ?? ''
        ])
      "
      :confirm-label="t('Mark Done')"
      @cancel="pendingDone = null"
      @confirm="confirmDone"
    />
  </section>
</template>
