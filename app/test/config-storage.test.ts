import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG_STORAGE_KEY, SETTINGS_KEY, SHORTCUT_STORAGE_KEY, readPreferences,
  writePreferences } from '../src/config/preference-storage.ts';

const web = { platform: 'web', apple: false } as const;
function storage(initial: Record<string, string>) {
  const items = new Map(Object.entries(initial));
  const access = () => ({
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); },
  });
  return { items, access };
}

test('legacy physical conflicts repair only unusable bindings and leave raw text and unrelated settings intact', () => {
  const raw = '{"version":1,"bindings":{"simulate":"ctrl+w","undo":"control+s","save":"mod+s","copy":"y"}}';
  const { access, items } = storage({ [SHORTCUT_STORAGE_KEY]: raw, [SETTINGS_KEY]: '{"pinSize":"chico"}' });
  const read = readPreferences(access, web);
  const { settings, shortcuts } = read.record.legacy;
  assert.equal(read.needsMigration, true);
  assert.equal(shortcuts?.save, 'mod+s');
  assert.equal(shortcuts?.copy, 'y');
  assert.equal(shortcuts?.simulate, 'space');
  assert.equal(shortcuts?.undo, 'mod+z');
  assert.equal(settings?.pinSize, 'chico');
  assert.equal(writePreferences(access, read.record), true);
  assert.equal(items.get(SHORTCUT_STORAGE_KEY), raw);
  assert.equal(JSON.parse(items.get(CONFIG_STORAGE_KEY)!).backup.shortcuts, raw);
  assert.equal(readPreferences(access, web).needsMigration, false);
});

test('a partial legacy map preserves the original catalog-order default fallbacks', () => {
  const raw = '{"version":1,"bindings":{"undo":"mod+s","copy":"y"}}';
  const { access } = storage({ [SHORTCUT_STORAGE_KEY]: raw });
  const { shortcuts } = readPreferences(access, web).record.legacy;
  assert.equal(shortcuts?.save, 'mod+s');
  assert.equal(shortcuts?.undo, 'mod+z');
  assert.equal(shortcuts?.copy, 'y');
});

test('denied reads block automatic writes and do not invent a backup', () => {
  const denied = () => { throw new Error('inaccessible storage'); };
  const read = readPreferences(denied, web);
  assert.equal(read.allowWrites, false);
  assert.equal(read.needsMigration, false);
  assert.deepEqual(read.record.backup, { settings: null, shortcuts: null });
});
