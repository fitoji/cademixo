import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG_STORAGE_KEY, SETTINGS_KEY, SHORTCUT_STORAGE_KEY } from '../src/config/preference-storage.ts';
import { createConfigStore } from '../src/config/store.ts';

const policy = { platform: 'web', apple: true } as const;
const source = '-- Accepted profile with comments\nreturn { version = 1 }\n';

function harness(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  let quota = false;
  return {
    items,
    exhaustQuota: () => { quota = true; },
    open: () => createConfigStore('clara', policy, () => ({
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => {
        if (quota) throw new Error('test quota');
        items.set(key, value);
      },
    })),
  };
}

test('equal values retain ordinary identity and publish only their immutable origin changes', () => {
  const store = harness().open();
  const original = store.getSnapshot();
  const defaults = store.getProvenance();
  assert.equal(defaults.settings.sonidoMotor, 'default');
  assert.equal(defaults.settings.wireWidth, 'style-default');
  assert.equal(defaults.shortcuts.save, 'default');
  assert.ok([defaults, defaults.settings, defaults.shortcuts].every(Object.isFrozen));

  let values = 0;
  let origins = 0;
  const offValues = store.subscribe(() => { values++; });
  const offOrigins = store.subscribeProvenance(() => { origins++; });
  assert.equal(store.applyProfile({
    version: 1, settings: { sonidoMotor: true }, shortcuts: { save: 'MOD+S' },
  }).ok, true);
  const decoded = store.getProvenance();
  assert.equal(decoded.settings.sonidoMotor, 'profile');
  assert.equal(decoded.shortcuts.save, 'profile');
  assert.equal(store.patchUi({ settings: { sonidoMotor: true } }).ok, true);
  const manual = store.getProvenance();
  assert.equal(manual.settings.sonidoMotor, 'ui');
  assert.equal(manual.shortcuts, decoded.shortcuts);
  assert.equal(store.getSnapshot(), original);
  assert.deepEqual([values, origins], [0, 2]);

  assert.equal(store.patchUi({ settings: { sonidoMotor: false } }).ok, true);
  assert.equal(store.getProvenance(), manual);
  assert.deepEqual([values, origins], [1, 2]);
  offValues();
  offOrigins();
});

test('keep/adopt, session, disable, and restore report the layer that actually won', () => {
  const store = harness({
    [SETTINGS_KEY]: '{"pinSize":"chico"}',
    [SHORTCUT_STORAGE_KEY]: '{"version":1,"bindings":{"save":"k"}}',
  }).open();
  const profile = { version: 1, settings: { pinSize: 'grande', wireWidth: 'fino' }, shortcuts: { save: 'q' } };
  assert.equal(store.applyLuaProfile(source, profile, 'keep').ok, true);
  let origin = store.getProvenance();
  assert.equal(origin.settings.pinSize, 'legacy');
  assert.equal(origin.settings.wireWidth, 'lua');
  assert.equal(origin.shortcuts.save, 'legacy');
  assert.equal(store.applyLuaProfile(source, profile, 'adopt').ok, true);
  origin = store.getProvenance();
  assert.equal(origin.settings.pinSize, 'lua');
  assert.equal(origin.shortcuts.save, 'lua');
  assert.equal(store.patchUi({ settings: { pinSize: 'grande' } }).ok, true);
  assert.equal(store.setSession({ version: 1, settings: { pinSize: 'grande' } }).ok, true);
  assert.equal(store.disableLuaProfile().ok, true);
  origin = store.getProvenance();
  assert.equal(origin.settings.pinSize, 'session');
  assert.equal(origin.settings.wireWidth, 'style-default');
  assert.equal(origin.shortcuts.save, 'legacy');
  assert.equal(store.restoreLastValidLuaProfile().ok, true);
  assert.equal(store.getProvenance().shortcuts.save, 'lua');
  assert.equal(store.getProvenance().settings.pinSize, 'session');
  assert.equal(store.setSession(null).ok, true);
  assert.equal(store.getProvenance().settings.pinSize, 'ui');
});

test('removing a visible manual layer affects just one key and does not change the source or backup', () => {
  const data = harness({ [SETTINGS_KEY]: '{"wireWidth":"fino","pinSize":"chico"}' });
  const store = data.open();
  assert.equal(store.applyLuaProfile(source, { version: 1, settings: { wireWidth: 'grueso' } }, 'keep').ok, true);
  assert.equal(store.patchUi({ settings: { wireWidth: 'normal', pinSize: 'grande' } }).ok, true);
  const before = JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!);

  assert.equal(store.clearUiOverride('settings', 'wireWidth', 'ui').ok, true);
  assert.equal(store.getSnapshot().settings.wireWidth, 'fino');
  assert.equal(store.getProvenance().settings.wireWidth, 'legacy');
  assert.equal(store.clearUiOverride('settings', 'wireWidth', 'legacy').ok, true);
  assert.equal(store.getSnapshot().settings.wireWidth, 'grueso');
  assert.equal(store.getProvenance().settings.wireWidth, 'lua');
  const after = JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!);
  assert.deepEqual(after, { ...before, ui: { version: 1, settings: { pinSize: 'grande' } },
    legacy: { version: 1, settings: { pinSize: 'chico' } } });

  assert.equal(store.clearUiOverride('settings', 'pinSize', 'ui').ok, true);
  assert.equal(store.clearUiOverride('settings', 'pinSize', 'legacy').ok, true);
  assert.equal(store.getSnapshot().settings.pinSize, 'normal');
  assert.equal(store.getProvenance().settings.pinSize, 'default');
  assert.equal(store.getActiveLuaSource(), source);
});

test('shortcut reset rejects collisions without publication, and a quota failure reports memory-only', () => {
  const data = harness();
  const store = data.open();
  assert.equal(store.applyLuaProfile(source, { version: 1, shortcuts: { save: 'q' } }).ok, true);
  assert.equal(store.patchUi({ shortcuts: { save: 'j', redo: 'q' } }).ok, true);
  const before = store.getSnapshot();
  const origin = store.getProvenance();
  const durable = data.items.get(CONFIG_STORAGE_KEY);
  assert.deepEqual(store.clearUiOverride('shortcuts', 'save', 'ui'), {
    ok: false, reason: 'shortcuts', issue: { reason: 'conflict', id: 'redo', conflictWith: 'save' },
  });
  assert.equal(store.getSnapshot(), before);
  assert.equal(store.getProvenance(), origin);
  assert.equal(data.items.get(CONFIG_STORAGE_KEY), durable);

  data.exhaustQuota();
  assert.deepEqual(store.clearUiOverride('shortcuts', 'redo', 'ui'), { ok: true, persistence: 'memory-only' });
  assert.equal(store.getProvenance().shortcuts.redo, 'default');
  assert.equal(store.getProvenance().shortcuts.save, 'ui');
  assert.equal(store.getSnapshot().shortcuts.redo, 'mod+shift+z');
  assert.equal(data.open().getSnapshot().shortcuts.redo, 'q');
  assert.equal(data.items.get(CONFIG_STORAGE_KEY), durable);
});
