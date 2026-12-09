import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG_STORAGE_KEY, SETTINGS_KEY, SHORTCUT_STORAGE_KEY } from '../src/config/preference-storage.ts';
import { createConfigStore } from '../src/config/store.ts';

const web = { platform: 'web', apple: false } as const;
const profile = { version: 1, settings: { sonidoMotor: false, wireWidth: 'grueso' },
  shortcuts: { save: 'mod+z', undo: 'mod+s' } } as const;

function harness(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  const writes: string[] = [];
  return {
    items, writes,
    open: () => createConfigStore('clara', web, () => ({
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => { writes.push(key); items.set(key, value); },
    })),
  };
}

test('one synchronous publication sees both new maps, and no-op snapshots retain identity', () => {
  const { open, writes } = harness();
  const store = open();
  let notifications = 0;
  const off = store.subscribe(() => {
    notifications++;
    assert.equal(store.getSnapshot().settings.sonidoMotor, false);
    assert.equal(store.getSnapshot().shortcuts.save, 'mod+z');
    assert.equal(writes.length, 1);
  });
  assert.deepEqual(store.applyProfile(profile), { ok: true, persistence: 'saved' });
  const snapshot = store.getSnapshot();
  assert.equal(store.applyProfile(profile).ok, true);
  assert.equal(store.getSnapshot(), snapshot);
  assert.equal(notifications, 1);
  off();
  assert.deepEqual(writes, [CONFIG_STORAGE_KEY]);
});

test('legacy needs an explicit keep/adopt decision; equal-to-default preferences are not guessed', () => {
  const rawSettings = '{"sonidoMotor":true,"paneles":"horizontal","wireWidth":"fino"}';
  const rawBindings = '{"version":1,"bindings":{"save":"mod+s"}}';
  const data = harness({ [SETTINGS_KEY]: rawSettings, [SHORTCUT_STORAGE_KEY]: rawBindings });
  const store = data.open();
  const migratedBytes = data.items.get(CONFIG_STORAGE_KEY);
  assert.ok(migratedBytes);
  assert.equal(store.getSnapshot().settings.wireWidth, 'fino');
  assert.deepEqual(store.applyProfile(profile), { ok: false, reason: 'legacy-choice-required' });
  assert.equal(store.applyProfile(profile, 'keep').ok, true);
  assert.equal(store.getSnapshot().settings.sonidoMotor, true);
  assert.equal(store.getSnapshot().shortcuts.save, 'mod+s');
  assert.equal(store.applyProfile(profile, 'adopt').ok, true);
  assert.equal(store.getSnapshot().settings.sonidoMotor, false);
  assert.equal(store.getSnapshot().shortcuts.save, 'mod+z');
  assert.equal(data.items.get(SETTINGS_KEY), rawSettings);
  assert.equal(data.items.get(SHORTCUT_STORAGE_KEY), rawBindings);
  assert.deepEqual(JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!).backup, { settings: rawSettings, shortcuts: rawBindings });
  const committedBytes = data.items.get(CONFIG_STORAGE_KEY);
  const writes = data.writes.length;
  assert.deepEqual(data.open().getSnapshot(), store.getSnapshot());
  assert.equal(data.items.get(CONFIG_STORAGE_KEY), committedBytes);
  assert.equal(data.writes.length, writes);
});

test('style defaults stay below profile and overrides across a reload; session values do not persist', () => {
  const { open } = harness();
  const store = open();
  store.applyProfile(profile);
  store.patchUi({ settings: { paneles: 'horizontal', wireWidth: 'fino' } });
  store.setStyle('neon');
  assert.equal(store.getSnapshot().settings.paneles, 'horizontal');
  assert.equal(store.getSnapshot().settings.wireWidth, 'fino');
  store.setSession({ version: 1, settings: { wireWidth: 'normal' } });
  assert.equal(store.getSnapshot().settings.wireWidth, 'normal');

  const reloaded = open();
  assert.equal(reloaded.getSnapshot().settings.wireWidth, 'fino');
  reloaded.clearUiOverride('settings', 'wireWidth');
  assert.equal(reloaded.getSnapshot().settings.wireWidth, 'grueso');
  reloaded.applyProfile(null);
  assert.equal(reloaded.getSnapshot().settings.wireWidth, 'normal');
});

test('malformed DTO and ambiguous final shortcuts cannot publish or write', () => {
  const { open, writes } = harness();
  const store = open();
  const before = store.getSnapshot();
  assert.equal(store.applyProfile({ version: 999 }).ok, false);
  assert.equal(store.applyProfile({ version: 1, settings: { silenciado: true },
    shortcuts: { undo: 'CTRL+S' } }).ok, false);
  assert.equal(store.getSnapshot(), before);
  assert.deepEqual(writes, []);
});

test('quota failures are observable, update both in-memory projections together and preserve durable bytes', () => {
  let durable: string | null = null;
  let quota = false;
  const store = createConfigStore('moderno', web, () => ({
    getItem: (key) => key === CONFIG_STORAGE_KEY ? durable : null,
    setItem: (_key, value) => {
      if (quota) throw new Error('simulated quota');
      durable = value;
    },
  }));
  assert.equal(store.patchUi({ settings: { pinSize: 'grande' } }).ok, true);
  const before = durable;
  assert.ok(before);
  quota = true;
  assert.deepEqual(store.applyProfile(profile), { ok: true, persistence: 'memory-only' });
  assert.equal(store.getPersistence(), 'memory-only');
  assert.equal(store.getSnapshot().settings.sonidoMotor, false);
  assert.equal(store.getSnapshot().shortcuts.undo, 'mod+s');
  assert.equal(durable, before);
});

test('unknown stored versions are never overwritten, even while using legacy recovery', () => {
  const unknown = '{"version":99,"future":true}';
  const { open, writes, items } = harness({
    [CONFIG_STORAGE_KEY]: unknown, [SETTINGS_KEY]: '{"pinSize":"chico"}',
  });
  const store = open();
  assert.equal(store.getSnapshot().settings.pinSize, 'chico');
  assert.deepEqual(store.patchUi({ settings: { sonidoMotor: false } }), { ok: true, persistence: 'memory-only' });
  assert.deepEqual(writes, []);
  assert.equal(items.get(CONFIG_STORAGE_KEY), unknown);
});
