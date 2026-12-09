import type { ShortcutPolicy } from './shortcut-policy.ts';
import { resolveConfig, type ConfigLayers, type ConfigSnapshot, type ShortcutIssue, type Style } from './resolve.ts';
import { EMPTY_PREFERENCES, migrateLegacy, readPreferences, writePreferences,
  type LegacyChoice, type Preferences, type StorageAccess } from './preference-storage.ts';
import { validateConfigV1, type ConfigPatch, type ConfigResult } from './validate.ts';

type Persistence = 'saved' | 'memory-only' | 'unchanged';
type Update =
  | { ok: true; persistence: Persistence }
  | Extract<ConfigResult, { ok: false }>
  | { ok: false; reason: 'shortcuts'; issue: ShortcutIssue }
  | { ok: false; reason: 'legacy-choice-required' };

function sameFields<T extends object>(left: T, right: T): boolean {
  return (Object.keys(left) as Array<keyof T>).every((key) => left[key] === right[key]);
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

  const resolve = (data: Preferences, selectedStyle: Style, temporary: ConfigPatch | null) =>
    resolveConfig(selectedStyle, policy, data.profile ?? {},
      data.choice === 'adopt' ? {} : data.legacy, data.ui, temporary ?? {});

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
  if (loaded.needsMigration || !allowWrites) {
    persistence = allowWrites && writePreferences(access, record) ? 'saved' : 'memory-only';
  }

  function transact(next: Preferences, nextStyle: Style, nextSession: ConfigPatch | null): Update {
    const changed = next !== record && JSON.stringify(next) !== JSON.stringify(record);
    if (changed) {
      // The persisted layers must stay valid even after the session layer expires.
      const durable = resolve(next, nextStyle, null);
      if (!durable.ok) return { ok: false, reason: 'shortcuts', issue: durable.issue };
    }
    const resolved = resolve(next, nextStyle, nextSession);
    if (!resolved.ok) return { ok: false, reason: 'shortcuts', issue: resolved.issue };
    if (changed) persistence = allowWrites && writePreferences(access, next) ? 'saved' : 'memory-only';
    record = next;
    style = nextStyle;
    session = nextSession;
    const { settings, shortcuts } = resolved.snapshot;
    const stableSettings = sameFields(snapshot.settings, settings) ? snapshot.settings : settings;
    const stableShortcuts = sameFields(snapshot.shortcuts, shortcuts) ? snapshot.shortcuts : shortcuts;
    if (stableSettings !== snapshot.settings || stableShortcuts !== snapshot.shortcuts) {
      snapshot = Object.freeze({ settings: stableSettings, shortcuts: stableShortcuts });
      for (const listener of listeners) listener();
    }
    return { ok: true, persistence };
  }

  return {
    getSnapshot: (): ConfigSnapshot => snapshot,
    getPersistence: (): Persistence => persistence,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setStyle(next: Style): Update {
      return transact(record, next, session);
    },
    applyProfile(input: unknown, choice?: LegacyChoice): Update {
      if (input === null) return transact({ ...record, profile: null }, style, session);
      const profile = validateConfigV1(input);
      if (!profile.ok) return profile;
      if ((record.legacy.settings || record.legacy.shortcuts) && !choice && record.choice === null) {
        return { ok: false, reason: 'legacy-choice-required' };
      }
      return transact({ ...record, profile: profile.config, choice: choice ?? record.choice }, style, session);
    },
    patchUi(patch: ConfigLayers): Update {
      const result = validateConfigV1({
        version: 1,
        ...(patch.settings && { settings: { ...record.ui.settings, ...patch.settings } }),
        ...(patch.shortcuts && { shortcuts: { ...record.ui.shortcuts, ...patch.shortcuts } }),
      });
      if (!result.ok) return result;
      return transact({ ...record, ui: { ...record.ui, ...result.config } }, style, session);
    },
    clearUiOverride(group: keyof ConfigLayers, key: string): Update {
      return transact({ ...record, ui: removeOverrides(record.ui, group, key),
        legacy: removeOverrides(record.legacy, group, key) }, style, session);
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
