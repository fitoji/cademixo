import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveConfig, type ConfigLayer, type ConfigLayers } from '../src/config/resolve.ts';
import { canonicalKeys } from '../src/ui/shortcut-bindings.ts';

const web = { platform: 'web', apple: false } as const;
const apple = { platform: 'web', apple: true } as const;
const native = { platform: 'native', apple: false } as const;
const ui = (values: ConfigLayers): ConfigLayer => ({ origin: 'ui', values });

test('merges style defaults, profile, explicit UI and session by field without losing false', () => {
  const result = resolveConfig('neon', web,
    { origin: 'profile', values: { settings: { wireWidth: 'fino', sonidosInterfaz: false } } },
    ui({ settings: { paneles: 'horizontal', autoCierre: true } }),
    { origin: 'session', values: { settings: { wireWidth: 'normal' } } },
  );
  assert.ok(result.ok);
  assert.equal(result.snapshot.settings.paneles, 'horizontal');
  assert.equal(result.snapshot.settings.wireWidth, 'normal');
  assert.equal(result.snapshot.settings.sonidosInterfaz, false);
  assert.equal(result.snapshot.settings.autoCierre, true);
  assert.equal(result.snapshot.settings.sonidoMotor, true);
  assert.equal(Object.isFrozen(result.snapshot), true);
  assert.equal(Object.isFrozen(result.snapshot.settings), true);
  assert.equal(Object.isFrozen(result.snapshot.shortcuts), true);
});

test('the effective shortcut map supports a swap, and rejects a collision with an untouched default', () => {
  const swap = resolveConfig('clara', web, ui({ shortcuts: { save: 'MOD+Z', undo: 'mod+s' } }));
  assert.ok(swap.ok);
  assert.equal(swap.snapshot.shortcuts.save, 'mod+z');
  assert.equal(swap.snapshot.shortcuts.undo, 'mod+s');
  const conflict = resolveConfig('clara', web, ui({ shortcuts: { save: 'mod+z' } }));
  assert.deepEqual(conflict, { ok: false, issue: { reason: 'conflict', id: 'undo', conflictWith: 'save' } });
});

test('mod is portable while equivalent physical chords conflict for the chosen platform', () => {
  const ctrl = ui({ shortcuts: { undo: 'ctrl+s' } });
  const cmd = ui({ shortcuts: { undo: 'cmd+s' } });
  assert.equal(resolveConfig('clasico', web, ctrl).ok, false);
  assert.equal(resolveConfig('clasico', apple, ctrl).ok, true);
  assert.equal(resolveConfig('clasico', web, cmd).ok, true);
  assert.equal(resolveConfig('clasico', apple, cmd).ok, false);
});

test('browser reservations recognize physical aliases; Escape is universal', () => {
  const browserReserved = ui({ shortcuts: { simulate: 'ctrl+w' } });
  assert.deepEqual(resolveConfig('clasico', web, browserReserved), {
    ok: false, issue: { reason: 'reserved', id: 'simulate' },
  });
  assert.equal(resolveConfig('clasico', native, browserReserved).ok, true);
  assert.deepEqual(resolveConfig('clasico', native, ui({ shortcuts: { simulate: 'shift+Escape' } })), {
    ok: false, issue: { reason: 'reserved', id: 'simulate' },
  });
});

test('legacy modifier syntax rejects inherited property names rather than shortening the binding', () => {
  assert.equal(canonicalKeys('constructor+r'), null);
  assert.equal(canonicalKeys('__proto__+r'), null);
  assert.equal(canonicalKeys('toString+r'), null);
});
