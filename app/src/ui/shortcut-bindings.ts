/**
 * Atajos editables del usuario.
 *
 * Viven fuera de React, igual que `settings.ts`: el registro de ui-sdk lee la
 * tecla en cada pulsación (acepta `keys` como función), así que un cambio acá
 * vale al instante sin volver a registrar nada. Los atajos se publican junto
 * con los ajustes en el mismo snapshot efectivo.
 */

import { getBrowserConfig, subscribeConfigView } from '../config/browser.ts';
import { legacyBindings, SHORTCUT_STORAGE_KEY } from '../config/preference-storage.ts';
import { BINDING_IDS, canonicalKeys, DEFAULT_BINDINGS, isMainKey, isValidBinding, type Bindings, type ShortcutId } from '../config/shortcut-policy.ts';

export { BINDING_IDS, canonicalKeys, DEFAULT_BINDINGS, isValidBinding, type Bindings, type ShortcutId };

export { SHORTCUT_STORAGE_KEY };

const EVENT_KEYS: Record<string, string> = {
  ' ': 'space',
  Escape: 'escape',
  Backspace: 'backspace',
  Delete: 'delete',
  Enter: 'enter',
  Tab: 'tab',
  Home: 'home',
  End: 'end',
  PageUp: 'pageup',
  PageDown: 'pagedown',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

const MODIFIER_EVENT_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta']);

export type KeyEventLike = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'> & {
  isComposing?: boolean;
};

/**
 * Convierte un `keydown` a la notación de ui-sdk. `apple` se pasa explícito
 * para que la regla sea pura y se pueda probar sin DOM.
 */
export function keyEventToKeys(event: KeyEventLike, apple: boolean): string | null {
  // IME: una coma pospuesta no es una tecla; el evento de composición no cuenta.
  if (event.isComposing === true || event.key === 'Process') return null;
  if (MODIFIER_EVENT_KEYS.has(event.key)) return null;

  const main = EVENT_KEYS[event.key] ?? event.key.toLowerCase();
  if (!isMainKey(main)) return null;

  const modifiers: string[] = [];
  if (apple) {
    if (event.metaKey) modifiers.push('mod');
    if (event.ctrlKey) modifiers.push('control');
  } else {
    if (event.ctrlKey) modifiers.push('mod');
    if (event.metaKey) modifiers.push('meta');
  }
  if (event.altKey) modifiers.push('alt');
  if (event.shiftKey) modifiers.push('shift');

  const keys = [...modifiers, main].join('+');
  return isValidBinding(keys) ? canonicalKeys(keys) : null;
}

export type BindingResult =
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'reserved' | 'conflict'; conflictWith?: ShortcutId };

/** Parseo tolerante: un campo inventado o en conflicto cae al default. */
export function parseBindings(raw: string | null): Bindings {
  return legacyBindings(raw) ?? { ...DEFAULT_BINDINGS };
}

export function serializeBindings(bindings: Bindings): string {
  return JSON.stringify({ version: 1, bindings });
}

export function getBindings(): Bindings {
  return getBrowserConfig().getSnapshot().shortcuts;
}

export function getBinding(id: ShortcutId): string {
  return getBindings()[id];
}

export function setBinding(id: ShortcutId, keys: string): BindingResult {
  const resolved = getBrowserConfig().patchUi({ shortcuts: { [id]: keys } });
  if (resolved.ok) return { ok: true };
  if (!('reason' in resolved) || resolved.reason !== 'shortcuts') return { ok: false, reason: 'invalid' };
  const { issue } = resolved;
  if (issue.reason !== 'conflict') return { ok: false, reason: issue.reason };
  return { ok: false, reason: 'conflict', conflictWith: issue.id === id ? issue.conflictWith : issue.id };
}

export function resetBindings(): void {
  getBrowserConfig().resetUiShortcuts();
}

export function subscribeBindings(listener: () => void): () => void {
  return subscribeConfigView('shortcuts', listener);
}
