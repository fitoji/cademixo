import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import defaults from '../../contracts/config-defaults.json' with { type: 'json' };
import cases from '../../contracts/fixtures/config-v1/cases.json' with { type: 'json' };
import { validateConfigV1, type ConfigPatch } from '../src/config/validate.ts';
import { gridShapeForStyle, panelesForStyle, wireWidthForStyle, type StyleMode } from '../src/ui/appearance.ts';
import { DEFAULT_SETTINGS, type Settings } from '../src/ui/settings.ts';
import { BINDING_IDS, DEFAULT_BINDINGS, type Bindings } from '../src/ui/shortcut-bindings.ts';

function normalized(input: unknown) {
  const result = validateConfigV1(input);
  return result.ok ? result : { ok: false, diagnostics: result.diagnostics.map(({ code, path }) => ({ code, path })) };
}

for (const fixture of cases) {
  test(`Config v1 fixture: ${fixture.name}`, () => {
    if ('source' in fixture) {
      assert.ok(readFileSync(new URL(`../../contracts/fixtures/config-v1/${fixture.source}`, import.meta.url)).length);
    }
    assert.deepEqual(normalized(fixture.dto), fixture.expected);
  });
}

test('portable defaults match the application catalogs and all four style defaults', () => {
  const styles: StyleMode[] = ['clasico', 'moderno', 'neon', 'clara'];
  assert.deepEqual(defaults, {
    version: 1,
    settings: DEFAULT_SETTINGS,
    shortcuts: DEFAULT_BINDINGS,
    styleSettings: Object.fromEntries(styles.map((style) => [style, {
      paneles: panelesForStyle(style),
      wireWidth: wireWidthForStyle(style),
      gridShape: gridShapeForStyle(style),
    }])),
  });

  const { version, settings, shortcuts } = defaults;
  assert.deepEqual(validateConfigV1({ version, settings, shortcuts }), {
    ok: true,
    config: { version: 1, settings, shortcuts },
  });
  assert.deepEqual(Object.keys(shortcuts).sort(), [...BINDING_IDS].sort());

  type App = [Settings, Bindings];
  type Contract = [Required<NonNullable<ConfigPatch['settings']>>, Required<NonNullable<ConfigPatch['shortcuts']>>];
  const typeParity: App extends Contract ? Contract extends App ? true : never : never = true;
  assert.ok(typeParity);
});

test('validated values are detached; null-prototype maps normalize to plain objects', () => {
  const settings = { autoCierre: false };
  const shortcutMap: object = Object.create(null);
  const result = validateConfigV1({ version: 1, settings, shortcuts: shortcutMap });
  settings.autoCierre = true;
  assert.deepEqual(result, { ok: true, config: { version: 1, settings: { autoCierre: false }, shortcuts: {} } });
});

test('accessor, symbol, and inherited values cannot enter a DTO', () => {
  const settings = { get autoCierre(): never { return assert.fail('getter executed'); } };
  assert.deepEqual(normalized({ version: 1, settings }), {
    ok: false, diagnostics: [{ code: 'invalid_type', path: '/settings/autoCierre' }],
  });
  assert.equal(validateConfigV1({ version: 1, [Symbol('extra')]: true }).ok, false);
  assert.equal(validateConfigV1(Object.create({ version: 1 })).ok, false);
});

test('cycles and non-DTO values are rejected without recursively walking them', () => {
  const cycle: Record<string, unknown> = {};
  cycle.autoCierre = cycle;
  for (const bad of [cycle, { autoCierre: () => false }, { autoCierre: NaN }, { autoCierre: Infinity }]) {
    assert.deepEqual(normalized({ version: 1, settings: bad }), {
      ok: false, diagnostics: [{ code: 'invalid_type', path: '/settings/autoCierre' }],
    });
  }
});

test('invalid keys are deterministic and escaped in JSON Pointer diagnostics', () => {
  const failure = { ok: false, diagnostics: [{ code: 'unknown_key', path: '/settings/a~1b~0c' }] };
  assert.deepEqual(normalized({ version: 1, settings: { z: true, 'a/b~c': true } }), failure);
  assert.deepEqual(normalized({ version: 1, settings: { 'a/b~c': true, z: true } }), failure);
});

test('shortcut length counts Unicode code points, leaving key syntax for resolution', () => {
  assert.equal(validateConfigV1({ version: 1, shortcuts: { save: '🚦'.repeat(64) } }).ok, true);
  assert.deepEqual(normalized({ version: 1, shortcuts: { save: '🚦'.repeat(65) } }), {
    ok: false, diagnostics: [{ code: 'invalid_value', path: '/shortcuts/save' }],
  });
});
