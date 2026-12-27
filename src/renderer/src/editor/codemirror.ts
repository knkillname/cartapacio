/** Basic CodeMirror 6 adapter for raw Markdown editing with scoped history. */

import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, drawSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';

export interface MarkdownEditorHandle {
  view: EditorView;
  getValue(): string;
  setValue(value: string): void;
  focus(): void;
  destroy(): void;
}

/** Create a CodeMirror editor instance with line wrapping and undo/redo history. */
export function createMarkdownEditor(
  parent: HTMLElement,
  initialValue: string,
  onChange: (value: string) => void
): MarkdownEditorHandle {
  let applyingExternal = false;
  const state = EditorState.create({
    doc: initialValue,
    extensions: [
      lineNumbers(),
      drawSelection(),
      EditorView.lineWrapping,
      history(),
      keymap.of([...historyKeymap, ...defaultKeymap]),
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
          lineHeight: '1.55',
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
          changes: { from: 0, to: view.state.doc.length, insert: value }
        });
      } finally {
        applyingExternal = false;
      }
    },
    focus: () => view.focus(),
    destroy: () => view.destroy()
  };
}
