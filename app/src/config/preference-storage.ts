import { BASE_SETTINGS, type ConfigLayers } from './resolve.ts';
import {
  BINDING_IDS, canonicalKeys, DEFAULT_BINDINGS, isReservedShortcut, isValidBinding, physicalKeys,
  type Bindings, type ShortcutPolicy,
} from './shortcut-policy.ts';
import { validateConfigV1, type ConfigPatch } from './validate.ts';

export const CONFIG_STORAGE_KEY = 'simuelectro:config';
export const SETTINGS_KEY = 'simuelectro:ajustes';
export const SHORTCUT_STORAGE_KEY = 'simuelectro:atajos';

type LegacyBackup = Readonly<{ settings: string | null; shortcuts: string | null }>;
export type LegacyChoice = 'keep' | 'adopt';
// F04a stored the active pair without a flag; only a disabled pair adds it.
type AcceptedLuaProfile = Readonly<{ source: string; config: ConfigPatch; disabled?: true }>;
export type Preferences = Readonly<{
  version: 1;
  backup: LegacyBackup;
  legacy: ConfigPatch;
  choice: LegacyChoice | null;
  ui: ConfigPatch;
  profile: ConfigPatch | AcceptedLuaProfile | null;
}>;
export type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;
export type StorageAccess = () => PreferenceStorage | undefined;

const EMPTY: ConfigPatch = Object.freeze({ version: 1 });
const emptyBackup: LegacyBackup = Object.freeze({ settings: null, shortcuts: null });
export const MAX_LUA_SOURCE_BYTES = 64 * 1024;
export const EMPTY_PREFERENCES: Preferences = Object.freeze({
  version: 1, backup: emptyBackup, legacy: EMPTY, choice: null, ui: EMPTY, profile: null,
});

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parse(raw: string | null): unknown {
  if (raw === null) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export function isLuaProfileSource(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_LUA_SOURCE_BYTES &&
    new TextEncoder().encode(value).byteLength <= MAX_LUA_SOURCE_BYTES;
}

/** Only materialized, valid legacy fields count; a value equal to a default is not discarded. */
export function legacySettings(raw: string | null): NonNullable<ConfigLayers['settings']> {
  const data = parse(raw);
  if (!object(data)) return {};
  const settings = {};
  for (const key of Object.keys(BASE_SETTINGS)) {
    if (!Object.hasOwn(data, key)) continue;
    const field = validateConfigV1({ version: 1, settings: { [key]: data[key] } });
    if (field.ok) Object.assign(settings, field.config.settings);
  }
  return settings;
}

/** The original ordered fallback remains the default legacy-reading policy. */
export function legacyBindings(raw: string | null, policy?: ShortcutPolicy): Bindings | null {
  const data = parse(raw);
  if (!object(data) || data.version !== 1 || !object(data.bindings)) return null;
  const incoming = data.bindings;
  const result: Bindings = { ...DEFAULT_BINDINGS };
  const logical = new Set<string>();
  const takeLogical = (key: string) => {
    if (!isValidBinding(key) || logical.has(key)) return false;
    logical.add(key);
    return true;
  };
  let hasChoice = false;
  for (const id of BINDING_IDS) {
    const input = incoming[id];
    const key = typeof input === 'string' ? canonicalKeys(input) : null;
    if (key !== null && takeLogical(key)) {
      hasChoice = true;
      result[id] = key;
      continue;
    }
    const ownDefault = DEFAULT_BINDINGS[id];
    result[id] = takeLogical(ownDefault) ? ownDefault : Object.values(DEFAULT_BINDINGS).find(takeLogical)!;
  }
  if (!hasChoice) return null;
  if (!policy) return result;

  // Migration only repairs chords that the new final-map policy cannot use.
  // First reserve every usable historical action so a fallback cannot steal one.
  const physical = new Set<string>();
  const takePhysical = (key: string) => {
    const identity = physicalKeys(key, policy.apple);
    if (isReservedShortcut(key, policy) || physical.has(identity)) return false;
    physical.add(identity);
    return true;
  };
  const missing = BINDING_IDS.filter((id) => !takePhysical(result[id]));
  for (const id of missing) {
    const ownDefault = DEFAULT_BINDINGS[id];
    result[id] = takePhysical(ownDefault) ? ownDefault : Object.values(DEFAULT_BINDINGS).find(takePhysical)!;
  }
  return result;
}

export function migrateLegacy(backup: LegacyBackup, policy: ShortcutPolicy): Preferences {
  const settings = legacySettings(backup.settings);
  const shortcuts = legacyBindings(backup.shortcuts, policy);
  return {
    ...EMPTY_PREFERENCES, backup: { ...backup }, legacy: {
      version: 1,
      ...(Object.keys(settings).length ? { settings } : {}),
      ...(shortcuts ? { shortcuts } : {}),
    },
  };
}

function decode(raw: string): Preferences | null {
  const data = parse(raw);
  if (!object(data) || data.version !== 1 || Object.keys(data).length !== 6 ||
      !object(data.backup) || Object.keys(data.backup).length !== 2 ||
      (data.backup.settings !== null && typeof data.backup.settings !== 'string') ||
      (data.backup.shortcuts !== null && typeof data.backup.shortcuts !== 'string') ||
      (data.choice !== null && data.choice !== 'keep' && data.choice !== 'adopt')) return null;
  const legacy = validateConfigV1(data.legacy);
  const ui = validateConfigV1(data.ui);
  if (!legacy.ok || !ui.ok) return null;
  let profile: Preferences['profile'] = null;
  if (object(data.profile) && Object.hasOwn(data.profile, 'source')) {
    // Older builds reject the pair as an unknown DTO and preserve its bytes.
    const { source, config, disabled } = data.profile;
    const hasDisabled = Object.hasOwn(data.profile, 'disabled');
    if (Object.keys(data.profile).length !== (hasDisabled ? 3 : 2) ||
        (hasDisabled && disabled !== true) || !isLuaProfileSource(source)) return null;
    const validated = validateConfigV1(config);
    if (!validated.ok) return null;
    profile = disabled === true ? { source, config: validated.config, disabled } : { source, config: validated.config };
  } else if (data.profile !== null) {
    const validated = validateConfigV1(data.profile);
    if (!validated.ok) return null;
    profile = validated.config;
  }
  return { version: 1, choice: data.choice,
    backup: { settings: data.backup.settings, shortcuts: data.backup.shortcuts },
    legacy: legacy.config, ui: ui.config, profile };
}

/** Unknown or corrupt records are recoverable in memory, never overwritten by this version. */
export function readPreferences(access: StorageAccess, policy: ShortcutPolicy) {
  try {
    const storage = access();
    const raw = storage?.getItem(CONFIG_STORAGE_KEY) ?? null;
    const record = raw === null ? null : decode(raw);
    if (record) return { record, allowWrites: true, needsMigration: false };
    const settings = storage?.getItem(SETTINGS_KEY) ?? null;
    const shortcuts = storage?.getItem(SHORTCUT_STORAGE_KEY) ?? null;
    return { record: migrateLegacy({ settings, shortcuts }, policy), allowWrites: raw === null,
      needsMigration: raw === null && (settings !== null || shortcuts !== null) };
  } catch {
    return { record: EMPTY_PREFERENCES, allowWrites: false, needsMigration: false };
  }
}

export function writePreferences(access: StorageAccess, record: Preferences): boolean {
  try {
    const storage = access();
    if (!storage) return false;
    storage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}
