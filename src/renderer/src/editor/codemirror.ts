/** CodeMirror 6 raw-Markdown editor with shared source decorations, link activation, and scoped history. */

import { EditorState, StateEffect, StateField, Transaction, type Text } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  drawSelection,
  keymap,
  lineNumbers,
  type DecorationSet
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import {
  buildSourceDocument,
  type SourceDocument,
  type SourceRange,
  type SourceTag
} from '@core/document/index';
import type { LinkResolution } from '@core/links/index';

export interface MarkdownEditorOptions {
  linkStates?: Record<string, LinkResolution>;
  onOpenLink?: (destination: string) => void;
}

export interface MarkdownEditorHandle {
  view: EditorView;
  getValue(): string;
  setValue(value: string): void;
  updateSource(linkStates?: Record<string, LinkResolution>): void;
  focus(): void;
  destroy(): void;
}

const LINE_TAGS = new Set<SourceTag>([
  'heading-1',
  'heading-2',
  'heading-3',
  'heading-4',
  'heading-5',
  'heading-6',
  'quote',
  'code-block',
  'thematic-break'
]);

const refreshDecorations = StateEffect.define<Record<string, LinkResolution> | null>();

function classForRange(
  range: SourceRange,
  sourceDocument: SourceDocument,
  linkStates: Record<string, LinkResolution>
): string {
  const classes = [`cp-source-${range.tag}`];
  if (range.tag === 'link-label' || range.tag === 'link-destination') {
    const link =
      sourceDocument.links.find((item) => item.from === range.from && item.to === range.to) ??
      sourceDocument.links.find((item) => item.from >= range.to && item.from > range.from - 200);
    const state = link ? linkStates[link.destination] : undefined;
    if (state?.presentation.kind === 'broken') classes.push('cp-source-link-broken');
  }
  if (range.tag === 'task-marker' && range.to > range.from) {
    classes.push('cp-source-task-marker');
  }
  return classes.join(' ');
}

function buildDecorations(
  doc: Text,
  body: string,
  linkStates: Record<string, LinkResolution>
): DecorationSet {
  const sourceDocument = buildSourceDocument(body);
  const ranges: { from: number; to: number; value: Decoration }[] = [];
  const seenLines = new Set<string>();
  const length = doc.length;
  for (const range of sourceDocument.ranges) {
    const from = Math.max(0, Math.min(range.from, length));
    const to = Math.max(from, Math.min(range.to, length));
    if (LINE_TAGS.has(range.tag)) {
      const startLine = doc.lineAt(from).number;
      const endLine = doc.lineAt(Math.max(from, Math.min(to, length))).number;
      for (let lineNumber = startLine; lineNumber <= endLine; lineNumber += 1) {
        const line = doc.line(lineNumber);
        const key = `${line.from}|${range.tag}`;
        if (seenLines.has(key)) continue;
        seenLines.add(key);
        ranges.push({
          from: line.from,
          to: line.from,
          value: Decoration.line({ class: `cp-source-${range.tag}` })
        });
      }
      continue;
    }
    if (to <= from) continue;
    ranges.push({
      from,
      to,
      value: Decoration.mark({
        class: classForRange(range, sourceDocument, linkStates)
      })
    });
  }
  return Decoration.set(
    ranges.map((item) => item.value.range(item.from, item.to)),
    true
  );
}

function linkAtPosition(body: string, position: number): { destination: string } | null {
  const sourceDocument = buildSourceDocument(body);
  for (const link of sourceDocument.links) {
    if (position >= link.from && position <= link.to) return { destination: link.destination };
    const close = body.lastIndexOf('](', link.from);
    if (close < 0) continue;
    const open = body.lastIndexOf('[', close - 1);
    if (open >= 0 && position > open && position <= close) {
      return { destination: link.destination };
    }
  }
  return null;
}

/** Create a CodeMirror editor instance with source styling and undo/redo history. */
export function createMarkdownEditor(
  parent: HTMLElement,
  initialValue: string,
  onChange: (value: string) => void,
  options: MarkdownEditorOptions = {}
): MarkdownEditorHandle {
  let applyingExternal = false;
  const linkStatesRef: { current: Record<string, LinkResolution> } = {
    current: options.linkStates ?? {}
  };
  const decorationField = StateField.define<DecorationSet>({
    create: (state) => buildDecorations(state.doc, state.doc.toString(), linkStatesRef.current),
    update(decorations, transaction) {
      let refresh = false;
      for (const effect of transaction.effects) {
        if (effect.is(refreshDecorations)) {
          if (effect.value) linkStatesRef.current = effect.value;
          refresh = true;
        }
      }
      if (transaction.docChanged || refresh) {
        return buildDecorations(
          transaction.state.doc,
          transaction.state.doc.toString(),
          linkStatesRef.current
        );
      }
      return decorations;
    },
    provide: (field) => EditorView.decorations.from(field)
  });

  const domHandlers = EditorView.domEventHandlers({
    mousedown(event, view) {
      if (!(event.ctrlKey || event.metaKey) || event.button !== 0) return false;
      const resolvePosition = (): number | null => {
        try {
          return view.posAtDOM(event.target as Node, 0);
        } catch {
          return view.posAtCoords({ x: event.clientX, y: event.clientY });
        }
      };
      const position = resolvePosition();
      if (position === null) return false;
      const link = linkAtPosition(view.state.doc.toString(), position);
      if (!link) return false;
      const state = linkStatesRef.current[link.destination];
      event.preventDefault();
      if (state?.presentation.kind === 'broken') return true;
      options.onOpenLink?.(link.destination);
      return true;
    }
  });

  const state = EditorState.create({
    doc: initialValue,
    extensions: [
      lineNumbers(),
      drawSelection(),
      EditorView.lineWrapping,
      history(),
      keymap.of([...historyKeymap, ...defaultKeymap]),
      decorationField,
      domHandlers,
      EditorView.contentAttributes.of({
        'aria-label': 'Page content',
        spellcheck: 'false'
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !applyingExternal) {
          onChange(update.state.doc.toString());
        }
      }),
      EditorView.theme({
        '&': {
          backgroundColor: 'transparent',
          color: 'inherit',
          fontSize: 'var(--cp-body-size, 16px)'
        },
        '.cm-scroller': {
          fontFamily: 'var(--cp-font-mono, monospace)',
          lineHeight: 'var(--cp-body-line-height, 1.55)',
          overflow: 'auto'
        },
        '.cm-content': {
          padding: 'var(--cp-space-3, 12px)',
          minHeight: '50vh',
          caretColor: 'currentColor'
        },
        '.cm-gutters': {
          backgroundColor: 'transparent',
          color: 'var(--cp-chrome-muted, #777)',
          border: 'none'
        },
        '&.cm-focused': { outline: 'none' }
      })
    ]
  });
  const view = new EditorView({ state, parent });
  return {
    view,
    getValue: () => view.state.doc.toString(),
    setValue: (value: string) => {
      if (view.state.doc.toString() === value) return;
      applyingExternal = true;
      try {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: value },
          annotations: Transaction.addToHistory.of(false)
        });
      } finally {
        applyingExternal = false;
      }
    },
    updateSource: (linkStates?: Record<string, LinkResolution>) => {
      view.dispatch({
        effects: refreshDecorations.of(linkStates ?? null)
      });
    },
    focus: () => view.focus(),
    destroy: () => view.destroy()
  };
}
