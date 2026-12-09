import defaults from '../../../contracts/config-defaults.json' with { type: 'json' };

/** Escape queda fuera: es la salida de los diálogos y el cancel global. */
export const BINDING_IDS = [
  'save',
  'saveAs',
  'undo',
  'redo',
  'copy',
  'paste',
  'fit',
  'delete',
  'backspace',
  'rotateRight',
  'rotateLeft',
  'simulate',
] as const;

export type ShortcutId = (typeof BINDING_IDS)[number];
export type Bindings = Record<ShortcutId, string>;

export const DEFAULT_BINDINGS: Readonly<Bindings> = Object.freeze(defaults.shortcuts);

const MODIFIER_ALIASES: Record<string, string> = {
  mod: 'mod',
  meta: 'meta',
  cmd: 'meta',
  command: 'meta',
  win: 'meta',
  ctrl: 'control',
  control: 'control',
  alt: 'alt',
  option: 'alt',
  opt: 'alt',
  shift: 'shift',
};

const MODIFIER_ORDER = ['mod', 'meta', 'control', 'alt', 'shift'];

const NAMED_KEYS = new Set([
  'space',
  'escape',
  'backspace',
  'delete',
  'enter',
  'tab',
  'home',
  'end',
  'pageup',
  'pagedown',
  'left',
  'right',
  'up',
  'down',
  ...Array.from({ length: 12 }, (_, i) => `f${i + 1}`),
]);

/** Teclas que el navegador se queda: no se pueden reclamar desde la página. */
const RESERVED = new Set([
  'f5',
  'mod+w',
  'mod+t',
  'mod+q',
  'mod+n',
  'mod+r',
  'mod+shift+w',
  'mod+shift+t',
  'mod+shift+n',
  'mod+shift+i',
]);

/** Orden canónico para comparar combinaciones sin importar cómo se escribieron. */
export function canonicalKeys(keys: string): string | null {
  if (typeof keys !== 'string' || keys.length === 0) return null;
  const parts = keys.split('+');
  const main = parts.at(-1)?.toLowerCase() ?? '';
  if (parts.length > MODIFIER_ORDER.length + 1) return null;

  const modifiers = new Set<string>();
  for (const part of parts.slice(0, -1)) {
    const alias = part.toLowerCase();
    if (!Object.hasOwn(MODIFIER_ALIASES, alias)) return null;
    const mapped = MODIFIER_ALIASES[alias];
    if (modifiers.has(mapped)) return null;
    modifiers.add(mapped);
  }
  if (!isMainKey(main)) return null;
  const ordered = MODIFIER_ORDER.filter((name) => modifiers.has(name));
  return [...ordered, main].join('+');
}

export function isMainKey(main: string): boolean {
  return /^[a-z0-9]$/.test(main) || NAMED_KEYS.has(main);
}

export function isValidBinding(keys: string): boolean {
  const canonical = canonicalKeys(keys);
  return canonical !== null && canonical.split('+').at(-1) !== 'escape' && !RESERVED.has(canonical);
}

export type ShortcutPolicy = Readonly<{ platform: 'web' | 'native'; apple: boolean }>;

/** Match how the browser shortcut registry interprets the portable modifier. */
export function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

/** Match physical keys for policy checks without rewriting the portable binding. */
export function physicalKeys(canonical: string, apple: boolean): string {
  const parts = canonical.split('+');
  const main = parts.pop()!;
  const mods = new Set(parts.map((part) => part !== 'mod' ? part : apple ? 'meta' : 'control'));
  return [...MODIFIER_ORDER.filter((part) => mods.has(part)), main].join('+');
}

export function isReservedShortcut(canonical: string, policy: ShortcutPolicy): boolean {
  if (canonical.split('+').at(-1) === 'escape') return true;
  if (policy.platform !== 'web') return false;
  const physical = physicalKeys(canonical, policy.apple);
  return [...RESERVED].some((reserved) => physicalKeys(reserved, policy.apple) === physical);
}
