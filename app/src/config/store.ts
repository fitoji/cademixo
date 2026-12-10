import type { ShortcutPolicy } from './shortcut-policy.ts';
import { resolveConfig, type ConfigLayer, type ConfigLayers, type ConfigProvenance,
  type ConfigSnapshot, type ShortcutIssue, type Style } from './resolve.ts';
import { EMPTY_PREFERENCES, isLuaProfileSource, migrateLegacy, readPreferences, writePreferences,
  type LegacyChoice, type Preferences, type StorageAccess } from './preference-storage.ts';
import { validateConfigV1, type ConfigPatch, type ConfigResult } from './validate.ts';

type Persistence = 'saved' | 'memory-only' | 'unchanged';
type Update =
  | { ok: true; persistence: Persistence }
  | Extract<ConfigResult, { ok: false }>
  | { ok: false; reason: 'shortcuts'; issue: ShortcutIssue }
  | { ok: false; reason: 'legacy-choice-required' | 'invalid-source' | 'no-accepted-profile' };
type UpdateMode = 'apply' | 'preview';
type OverrideScope = 'all' | 'ui' | 'legacy';

function sameFields<T extends object>(left: T, right: T): boolean {
  return (Object.keys(left) as Array<keyof T>).every((key) => left[key] === right[key]);
}

type Groups<S extends object, K extends object> = Readonly<{ settings: S; shortcuts: K }>;

function stabilize<S extends object, K extends object>(current: Groups<S, K>, next: Groups<S, K>): Groups<S, K> {
  const settings = sameFields(current.settings, next.settings) ? current.settings : next.settings;
  const shortcuts = sameFields(current.shortcuts, next.shortcuts) ? current.shortcuts : next.shortcuts;
  return settings === current.settings && shortcuts === current.shortcuts
    ? current : Object.freeze({ settings, shortcuts });
}

function removeOverrides(patch: ConfigPatch, group: keyof ConfigLayers, key?: string): ConfigPatch {
  if (!patch[group]) return patch;
  const { [group]: all, ...remaining } = patch;
  if (key === undefined) return remaining;
  if (!Object.hasOwn(all ?? {}, key)) return patch;
  const { [key]: _removed, ...rest } = { ...all } as Record<string, unknown>;
  return Object.keys(rest).length ? { ...remaining, [group]: rest } : remaining;
}

export function createConfigStore(initialStyle: Style, policy: ShortcutPolicy, access: StorageAccess = () => undefined) {
  const loaded = readPreferences(access, policy);
  let style = initialStyle;
  let record = loaded.record;
  let session: ConfigPatch | null = null;
  let allowWrites = loaded.allowWrites;
  let persistence: Persistence = 'unchanged';
  const listeners = new Set<() => void>();
  const provenanceListeners = new Set<() => void>();
  const hasLegacyPreferences = () => Boolean(record.legacy.settings || record.legacy.shortcuts);

  const resolve = (data: Preferences, selectedStyle: Style, temporary: ConfigPatch | null) => {
    const { profile } = data;
    const lua = profile !== null && 'source' in profile;
    const disabled = lua && profile.disabled === true;
    const patch = lua ? profile.config : profile;
    const layers: ConfigLayer[] = [];
    if (patch !== null && !disabled) layers.push({ origin: lua ? 'lua' : 'profile', values: patch });
    // Suspending Lua reveals the legacy fallback without changing the remembered choice.
    if (disabled || data.choice !== 'adopt') layers.push({ origin: 'legacy', values: data.legacy });
    layers.push({ origin: 'ui', values: data.ui });
    if (temporary !== null) layers.push({ origin: 'session', values: temporary });
    return resolveConfig(selectedStyle, policy, ...layers);
  };

  let initial = resolve(record, style, null);
  if (!initial.ok) {
    // A valid envelope may have been written on a different physical keyboard.
    // Recover using its untouched backups without destroying the stored profile.
    record = migrateLegacy(record.backup, policy);
    initial = resolve(record, style, null);
    allowWrites = false;
  }
  if (!initial.ok) initial = resolve(EMPTY_PREFERENCES, style, null);
  if (!initial.ok) throw new Error('Config v1 defaults must resolve');
  let snapshot = initial.snapshot;
  let provenance = initial.provenance;
  if (loaded.needsMigration || !allowWrites) {
    persistence = allowWrites && writePreferences(access, record) ? 'saved' : 'memory-only';
  }

  function transact(next: Preferences, nextStyle: Style, nextSession: ConfigPatch | null, mode: UpdateMode = 'apply'): Update {
    const changed = next !== record && JSON.stringify(next) !== JSON.stringify(record);
    if (changed) {
      // The persisted layers must stay valid even after the session layer expires.
      const durable = resolve(next, nextStyle, null);
      if (!durable.ok) return { ok: false, reason: 'shortcuts', issue: durable.issue };
    }
    const resolved = resolve(next, nextStyle, nextSession);
    if (!resolved.ok) return { ok: false, reason: 'shortcuts', issue: resolved.issue };
    if (mode === 'preview') return { ok: true, persistence: 'unchanged' };
    if (changed) persistence = allowWrites && writePreferences(access, next) ? 'saved' : 'memory-only';
    record = next;
    style = nextStyle;
    session = nextSession;
    const previousSnapshot = snapshot;
    const previousProvenance = provenance;
    snapshot = stabilize(snapshot, resolved.snapshot);
    provenance = stabilize(provenance, resolved.provenance);
    if (snapshot !== previousSnapshot) for (const listener of listeners) listener();
    if (provenance !== previousProvenance) for (const listener of provenanceListeners) listener();
    return { ok: true, persistence };
  }

  function updateProfile(input: unknown, choice?: LegacyChoice, lua?: { source: string; mode: UpdateMode }): Update {
    if (lua && !isLuaProfileSource(lua.source)) return { ok: false, reason: 'invalid-source' };
    const result = validateConfigV1(input);
    if (!result.ok) return result;
    if (hasLegacyPreferences() && !choice && record.choice === null) {
      return { ok: false, reason: 'legacy-choice-required' };
    }
    const profile = lua ? { source: lua.source, config: result.config } : result.config;
    return transact({ ...record, profile, choice: choice ?? record.choice }, style, session, lua?.mode);
  }

  function getAcceptedLuaProfile() {
    const { profile } = record;
    return profile && 'source' in profile ? profile : null;
  }

  function setLuaDisabled(disabled: boolean): Update {
    const profile = getAcceptedLuaProfile();
    if (!profile && !disabled) return { ok: false, reason: 'no-accepted-profile' };
    if (!profile || Boolean(profile.disabled) === disabled) return { ok: true, persistence: 'unchanged' };
    const { source, config } = profile;
    return transact({ ...record, profile: disabled ? { source, config, disabled } : { source, config } }, style, session);
  }

  return {
    getSnapshot: (): ConfigSnapshot => snapshot,
    getProvenance: (): ConfigProvenance => provenance,
    getPersistence: (): Persistence => persistence,
    getActiveLuaSource(): string | null {
      const profile = getAcceptedLuaProfile();
      return profile && !profile.disabled ? profile.source : null;
    },
    getLastAcceptedLuaSource: (): string | null => getAcceptedLuaProfile()?.source ?? null,
    getLegacyProfileChoice: (): LegacyChoice | 'required' | null =>
      hasLegacyPreferences() ? record.choice ?? 'required' : null,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    subscribeProvenance(listener: () => void): () => void {
      provenanceListeners.add(listener);
      return () => { provenanceListeners.delete(listener); };
    },
    setStyle(next: Style): Update {
      return transact(record, next, session);
    },
    applyProfile(input: unknown, choice?: LegacyChoice): Update {
      if (input === null) return transact({ ...record, profile: null }, style, session);
      return updateProfile(input, choice);
    },
    previewLuaProfile(source: string, input: unknown, choice?: LegacyChoice): Update {
      return updateProfile(input, choice, { source, mode: 'preview' });
    },
    applyLuaProfile(source: string, input: unknown, choice?: LegacyChoice): Update {
      return updateProfile(input, choice, { source, mode: 'apply' });
    },
    disableLuaProfile: () => setLuaDisabled(true),
    restoreLastValidLuaProfile: () => setLuaDisabled(false),
    patchUi(patch: ConfigLayers): Update {
      const result = validateConfigV1({
        version: 1,
        ...(patch.settings && { settings: { ...record.ui.settings, ...patch.settings } }),
        ...(patch.shortcuts && { shortcuts: { ...record.ui.shortcuts, ...patch.shortcuts } }),
      });
      if (!result.ok) return result;
      return transact({ ...record, ui: { ...record.ui, ...result.config } }, style, session);
    },
    clearUiOverride(group: keyof ConfigLayers, key: string, scope: OverrideScope = 'all'): Update {
      const ui = scope === 'legacy' ? record.ui : removeOverrides(record.ui, group, key);
      const legacy = scope === 'ui' ? record.legacy : removeOverrides(record.legacy, group, key);
      return transact({ ...record, ui, legacy }, style, session);
    },
    resetUiShortcuts(): Update {
      const ui = removeOverrides(record.ui, 'shortcuts');
      const legacy = removeOverrides(record.legacy, 'shortcuts');
      return transact({ ...record, ui, legacy }, style, session);
    },
    setSession(input: unknown): Update {
      if (input === null) return transact(record, style, null);
      const patch = validateConfigV1(input);
      if (!patch.ok) return patch;
      return transact(record, style, patch.config);
    },
  };
}
