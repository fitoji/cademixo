import defaults from '../../../contracts/config-defaults.json' with { type: 'json' };
import { BINDING_IDS, canonicalKeys, DEFAULT_BINDINGS, isReservedShortcut, physicalKeys,
  type Bindings, type ShortcutId, type ShortcutPolicy } from './shortcut-policy.ts';
import type { ConfigPatch } from './validate.ts';

export type Style = keyof typeof defaults.styleSettings;
export type ConfigLayers = Pick<ConfigPatch, 'settings' | 'shortcuts'>;
export type EffectiveSettings = Required<NonNullable<ConfigPatch['settings']>>;
export type ConfigSnapshot = Readonly<{ settings: EffectiveSettings; shortcuts: Readonly<Bindings> }>;
export type ConfigOrigin = 'default' | 'style-default' | 'profile' | 'lua' | 'legacy' | 'ui' | 'session';
type Origins<T> = Record<keyof T, ConfigOrigin>;
export type ConfigProvenance = Readonly<{
  settings: Readonly<Origins<EffectiveSettings>>;
  shortcuts: Readonly<Origins<Bindings>>;
}>;
export interface ConfigLayer {
  origin: Exclude<ConfigOrigin, 'default' | 'style-default'>;
  values: ConfigLayers;
}
export type ShortcutIssue =
  | { reason: 'invalid' | 'reserved'; id: ShortcutId }
  | { reason: 'conflict'; id: ShortcutId; conflictWith: ShortcutId };
export type Resolution =
  | { ok: true; snapshot: ConfigSnapshot; provenance: ConfigProvenance }
  | { ok: false; issue: ShortcutIssue };

// JSON imports widen the enum values. Config v1's conformance tests validate
// these shared, checked-in defaults against the same schema.
export const BASE_SETTINGS = Object.freeze(defaults.settings) as EffectiveSettings;
export const STYLE_SETTINGS = defaults.styleSettings as Readonly<Record<Style, Pick<EffectiveSettings, 'paneles' | 'wireWidth' | 'gridShape'>>>;

function defaultOrigins<T extends object>(values: T): Origins<T> {
  return Object.fromEntries(Object.keys(values).map((key) => [key, 'default'])) as Origins<T>;
}

function overlay<T extends object>(values: T, origins: Origins<T>, patch: Partial<T> | undefined, origin: ConfigOrigin): void {
  if (patch === undefined) return;
  for (const key of Object.keys(patch) as Array<keyof T>) {
    const value = patch[key];
    if (value === undefined) continue;
    values[key] = value;
    origins[key] = origin;
  }
}

/** Layers are validated DTO maps; build the entire shortcut map before checking it. */
export function resolveConfig(style: Style, policy: ShortcutPolicy, ...layers: ConfigLayer[]): Resolution {
  const settings = { ...BASE_SETTINGS };
  const shortcuts: Bindings = { ...DEFAULT_BINDINGS };
  const settingsOrigins = defaultOrigins(settings);
  const shortcutOrigins = defaultOrigins(shortcuts);
  overlay(settings, settingsOrigins, STYLE_SETTINGS[style], 'style-default');
  for (const { origin, values } of layers) {
    overlay(settings, settingsOrigins, values.settings, origin);
    overlay(shortcuts, shortcutOrigins, values.shortcuts, origin);
  }
  const seen = new Map<string, ShortcutId>();
  for (const id of BINDING_IDS) {
    const canonical = canonicalKeys(shortcuts[id]);
    if (canonical === null) return { ok: false, issue: { reason: 'invalid', id } };
    if (isReservedShortcut(canonical, policy)) return { ok: false, issue: { reason: 'reserved', id } };
    const physical = physicalKeys(canonical, policy.apple);
    const conflictWith = seen.get(physical);
    if (conflictWith) return { ok: false, issue: { reason: 'conflict', id, conflictWith } };
    seen.set(physical, id);
    shortcuts[id] = canonical;
  }
  return {
    ok: true,
    snapshot: Object.freeze({ settings: Object.freeze(settings), shortcuts: Object.freeze(shortcuts) }),
    provenance: Object.freeze({ settings: Object.freeze(settingsOrigins), shortcuts: Object.freeze(shortcutOrigins) }),
  };
}
