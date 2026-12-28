/** Central keyboard shortcut mapping for shell surfaces. */

/** Stable action names triggered by keyboard shortcuts. */
export type ShortcutAction =
  | 'open-notebook'
  | 'new-page'
  | 'save'
  | 'toggle-edit'
  | 'search'
  | 'location'
  | 'preferences'
  | 'journal-today'
  | 'productivity-capture'
  | 'close-window'
  | 'quit'
  | 'undo'
  | 'redo'
  | 'history-back'
  | 'history-forward'
  | 'properties'
  | 'toggle-toc';

/** Normalize a KeyboardEvent-like combo to a stable string. */
export function shortcutCombo(event: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}): string {
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push('ctrl');
  if (event.altKey) parts.push('alt');
  if (event.shiftKey) parts.push('shift');
  let key = event.key.toLowerCase();
  if (key === ',') key = 'comma';
  if (key === ' ') key = 'space';
  if (key === 'arrowleft') key = 'left';
  if (key === 'arrowright') key = 'right';
  parts.push(key);
  return parts.join('+');
}

/** Default shortcut combos mapped to shell actions. */
export const SHORTCUTS: Record<string, ShortcutAction> = {
  'ctrl+o': 'open-notebook',
  'ctrl+n': 'new-page',
  'ctrl+s': 'save',
  'ctrl+e': 'toggle-edit',
  'ctrl+f': 'search',
  'ctrl+l': 'location',
  'ctrl+comma': 'preferences',
  'ctrl+j': 'journal-today',
  'ctrl+shift+i': 'productivity-capture',
  'ctrl+w': 'close-window',
  'ctrl+q': 'quit',
  'ctrl+z': 'undo',
  'ctrl+shift+z': 'redo',
  'alt+left': 'history-back',
  'alt+right': 'history-forward',
  'alt+enter': 'properties',
  f9: 'toggle-toc'
};

/** Resolve one keyboard event to a shortcut action, if mapped. */
export function actionForKeyboardEvent(event: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}): ShortcutAction | null {
  return SHORTCUTS[shortcutCombo(event)] ?? null;
}
