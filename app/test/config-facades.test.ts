import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getBrowserConfig } from '../src/config/browser.ts';
import { getSettings, setSettings, setStyleDefaults, subscribeSettings } from '../src/ui/settings.ts';
import { getBinding, getBindings, setBinding, subscribeBindings } from '../src/ui/shortcut-bindings.ts';

test('settings and shortcut facades see the same transaction and retain unchanged projections', () => {
  const store = getBrowserConfig();
  const initialBindings = getBindings();
  let settingsNotifications = 0;
  let bindingNotifications = 0;
  const offSettings = subscribeSettings(() => { settingsNotifications++; });
  const offBindings = subscribeBindings(() => { bindingNotifications++; });
  setStyleDefaults('neon');
  assert.equal(getSettings().wireWidth, 'grueso');
  assert.equal(getBindings(), initialBindings);
  assert.equal(settingsNotifications, 1);
  assert.equal(bindingNotifications, 0);

  const offAtomic = subscribeSettings(() => {
    assert.equal(getSettings().sonidoMotor, false);
    assert.equal(getBinding('save'), 'mod+z');
  });
  assert.equal(store.applyProfile({ version: 1, settings: { sonidoMotor: false },
    shortcuts: { save: 'mod+z', undo: 'mod+s' } }).ok, true);
  assert.equal(settingsNotifications, 2);
  assert.equal(bindingNotifications, 1);
  offAtomic();
  offSettings();
  offBindings();

  setSettings({ wireWidth: 'grueso' }); // Explicit, even though it equals the current style default.
  setStyleDefaults('moderno');
  assert.equal(getSettings().wireWidth, 'grueso');
});

test('shortcut capture reports the existing owner regardless of catalog position', () => {
  assert.deepEqual(setBinding('copy', 'mod+v'), { ok: false, reason: 'conflict', conflictWith: 'paste' });
  assert.deepEqual(setBinding('paste', 'mod+c'), { ok: false, reason: 'conflict', conflictWith: 'copy' });
});
