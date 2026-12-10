import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLazyLuaProfileWorkflow, createLuaProfileWorkflow, type LuaConfigRuntimeResult } from '../src/config/lua-profile-workflow.ts';
import { CONFIG_STORAGE_KEY, SETTINGS_KEY, SHORTCUT_STORAGE_KEY } from '../src/config/preference-storage.ts';
import { createConfigStore } from '../src/config/store.ts';
import { validateConfigV1 } from '../src/config/validate.ts';

const web = { platform: 'web', apple: true } as const;
const source = '-- My profile\nreturn { version = 1 }\n';
const config = { version: 1, settings: { sonidoMotor: false } };

function harness(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  const writes: string[] = [];
  let quota = false;
  return {
    items, writes,
    exhaustQuota: () => { quota = true; },
    open: () => createConfigStore('clara', web, () => ({
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => {
        if (quota) throw new Error('test quota');
        writes.push(key);
        items.set(key, value);
      },
    })),
  };
}

test('active source and decoded DTO are written and published together, then reload as data', () => {
  const data = harness();
  const store = data.open();
  let notifications = 0;
  store.subscribe(() => {
    notifications++;
    assert.equal(store.getActiveLuaSource(), source);
    assert.equal(store.getSnapshot().settings.sonidoMotor, false);
    assert.deepEqual(JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!).profile, { source, config });
  });
  assert.deepEqual(store.applyLuaProfile(source, config), { ok: true, persistence: 'saved' });
  assert.equal(notifications, 1);
  assert.deepEqual(data.writes, [CONFIG_STORAGE_KEY]);
  const reopened = data.open();
  assert.equal(reopened.getActiveLuaSource(), source);
  assert.deepEqual(reopened.getSnapshot(), store.getSnapshot());
  assert.equal(data.writes.length, 1);
});

test('data-only F02 records stay readable and replace an accepted source without mismatching data', () => {
  const data = harness();
  const old = data.open();
  assert.equal(old.applyProfile(config).ok, true);
  assert.deepEqual(JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!).profile, config);
  const store = data.open();
  assert.equal(store.getActiveLuaSource(), null);
  assert.equal(store.getSnapshot().settings.sonidoMotor, false);
  assert.equal(store.applyLuaProfile(source, config).ok, true);
  // F02 parsed the profile field directly with this DTO validator.
  assert.equal(validateConfigV1(JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!).profile).ok, false);
  assert.equal(store.applyProfile({ version: 1 }).ok, true);
  assert.equal(store.getActiveLuaSource(), null);
  assert.deepEqual(JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!).profile, { version: 1 });
});

test('malformed accepted profiles are not activated or overwritten', () => {
  const data = harness();
  assert.equal(data.open().applyLuaProfile(source, config).ok, true);
  const record = JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!);
  for (const profile of [{ source, config: null }, { source, config, disabled: false }, { source, config, disabled: 'true' }]) {
    const malformed = JSON.stringify({ ...record, profile });
    data.items.set(CONFIG_STORAGE_KEY, malformed);
    const store = data.open();
    assert.equal(store.getActiveLuaSource(), null);
    assert.equal(store.getLastAcceptedLuaSource(), null);
    assert.equal(store.getSnapshot().settings.sonidoMotor, true);
    assert.deepEqual(store.applyLuaProfile(source, config), { ok: true, persistence: 'memory-only' });
    assert.equal(data.items.get(CONFIG_STORAGE_KEY), malformed);
  }
});

test('a failed storage write preserves both durable values and reports the accepted pair as memory-only', () => {
  const data = harness();
  const store = data.open();
  assert.equal(store.applyLuaProfile(source, config).ok, true);
  const original = data.items.get(CONFIG_STORAGE_KEY);
  data.exhaustQuota();
  const next = '-- Changed source';
  assert.deepEqual(store.applyLuaProfile(next, { version: 1 }), { ok: true, persistence: 'memory-only' });
  assert.equal(store.getActiveLuaSource(), next);
  assert.notDeepEqual(store.getSnapshot(), data.open().getSnapshot());
  assert.equal(data.open().getActiveLuaSource(), source);
  assert.equal(data.items.get(CONFIG_STORAGE_KEY), original);
});

test('draft edits are inert; explicit validation leaves state alone and apply honors keep or adopt', async () => {
  const data = harness({ [SETTINGS_KEY]: '{"sonidoMotor":true}' });
  const store = data.open();
  let evaluations = 0;
  const workflow = createLuaProfileWorkflow(store, {
    evaluate: async (text, context) => {
      evaluations++;
      assert.equal(text, source);
      assert.deepEqual(context, { platform: 'web', apiVersion: 1 });
      return { ok: true, config };
    },
    dispose() {},
  }, 'web');
  const before = store.getSnapshot();
  assert.deepEqual(await workflow.validate(), { ok: false, reason: 'no-draft' });
  workflow.setDraft(source);
  assert.equal(workflow.getDraft(), source);
  assert.equal(evaluations, 0);
  assert.deepEqual(await workflow.validate('adopt'), { ok: true, persistence: 'unchanged' });
  assert.equal(store.getSnapshot(), before);
  assert.equal(store.getActiveLuaSource(), null);
  assert.equal(data.writes.length, 1); // The only write was the original F02 migration.
  assert.deepEqual(await workflow.apply(), { ok: false, reason: 'legacy-choice-required' });
  assert.equal((await workflow.apply('keep')).ok, true);
  assert.equal(store.getActiveLuaSource(), source);
  assert.equal(store.getSnapshot().settings.sonidoMotor, true);
  assert.equal((await workflow.apply('adopt')).ok, true);
  assert.equal(store.getSnapshot().settings.sonidoMotor, false);
});

test('rejects runtime, schema and effective shortcut errors without changing the last accepted pair', async () => {
  const data = harness();
  const store = data.open();
  assert.equal(store.applyLuaProfile(source, config).ok, true);
  const snapshot = store.getSnapshot();
  const diagnostics = [{ code: 'syntax_error', message: 'Unexpected token', line: 2 }];
  const replies: LuaConfigRuntimeResult[] = [
    { ok: false, diagnostics },
    { ok: true, config: { version: 999 } },
    { ok: true, config: { version: 1, shortcuts: { undo: 'meta+s' } } },
    { ok: true, config: { version: 1, shortcuts: { undo: 'meta+s' } } },
  ];
  const workflow = createLuaProfileWorkflow(store, {
    evaluate: async () => {
      if (replies.length === 0) throw new Error('Runtime rejected');
      return replies.shift()!;
    },
    dispose() {},
  }, 'web');
  workflow.setDraft('-- invalid candidates');
  assert.deepEqual(await workflow.apply(), { ok: false, reason: 'runtime', diagnostics });
  assert.equal((await workflow.apply()).ok, false);
  assert.equal((await workflow.validate()).ok, false);
  assert.equal((await workflow.apply()).ok, false);
  assert.deepEqual(await workflow.apply(), { ok: false, reason: 'runtime-unavailable' });
  assert.equal(store.getSnapshot(), snapshot);
  assert.equal(store.getActiveLuaSource(), source);
  assert.equal(data.writes.length, 1);
});

test('stale applies cannot publish after another edit, request or disposal', async () => {
  const data = harness();
  const store = data.open();
  const pending: Array<{
    resolve: (result: LuaConfigRuntimeResult) => void;
    reject: (error: Error) => void;
  }> = [];
  let disposals = 0;
  const workflow = createLuaProfileWorkflow(store, {
    evaluate: () => new Promise((resolve, reject) => { pending.push({ resolve, reject }); }),
    dispose: () => { disposals++; },
  }, 'web');
  workflow.setDraft(source);
  const edited = workflow.apply();
  workflow.setDraft('-- newest');
  const superseded = workflow.apply();
  const newest = workflow.apply();
  pending[2].resolve({ ok: true, config });
  assert.equal((await newest).ok, true);
  pending[0].resolve({ ok: true, config: { version: 1 } });
  pending[1].reject(new Error('stale runtime failure'));
  assert.deepEqual(await edited, { ok: false, reason: 'superseded' });
  assert.deepEqual(await superseded, { ok: false, reason: 'superseded' });
  const disposed = workflow.apply();
  workflow.dispose();
  workflow.dispose();
  pending[3].resolve({ ok: true, config: { version: 1 } });
  assert.equal(disposals, 1);
  assert.deepEqual(await disposed, { ok: false, reason: 'superseded' });
  assert.deepEqual(await workflow.apply(), { ok: false, reason: 'disposed' });
  assert.equal(store.getActiveLuaSource(), '-- newest');
  assert.equal(data.writes.length, 1);
});

test('enforces the UTF-8 byte limit before evaluating or accepting a source', async () => {
  const store = harness().open();
  let evaluations = 0;
  const workflow = createLuaProfileWorkflow(store, {
    evaluate: async () => { evaluations++; return { ok: true, config }; },
    dispose() {},
  }, 'web');
  const boundary = '\u00e9'.repeat(32 * 1024);
  workflow.setDraft(boundary + 'x');
  assert.deepEqual(await workflow.apply(), { ok: false, reason: 'invalid-source' });
  assert.deepEqual(store.applyLuaProfile(boundary + 'x', config), { ok: false, reason: 'invalid-source' });
  assert.equal(evaluations, 0);
  workflow.setDraft(boundary);
  assert.equal((await workflow.apply()).ok, true);
  assert.equal(evaluations, 1);
});

test('disable and restore preserve one accepted pair across reloads without running it or replacing drafts', () => {
  const data = harness({ [SETTINGS_KEY]: '{"wireWidth":"fino"}' });
  const accepted = { version: 1, settings: { wireWidth: 'grueso' } };
  let evaluations = 0;
  const runtime = {
    evaluate: async () => { evaluations++; throw new Error('Transition must not evaluate Lua'); },
    dispose() {},
  };
  const store = data.open();
  assert.equal(store.applyLuaProfile(source, accepted, 'adopt').ok, true);
  assert.equal(store.patchUi({ settings: { sonidoMotor: false } }).ok, true);
  assert.equal(store.setSession({ version: 1, settings: { pinSize: 'grande' } }).ok, true);
  assert.equal(store.getSnapshot().settings.wireWidth, 'grueso');
  const workflow = createLuaProfileWorkflow(store, runtime, 'web');
  workflow.setDraft('-- Editing a different profile');
  const active = JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!);
  const writes = data.writes.length;
  const publications: Array<[string | null, string]> = [];
  store.subscribe(() => publications.push([store.getActiveLuaSource(), store.getSnapshot().settings.wireWidth]));
  assert.deepEqual(workflow.disable(), { ok: true, persistence: 'saved' });
  assert.deepEqual(publications, [[null, 'fino']]);
  assert.equal(workflow.getDraft(), '-- Editing a different profile');
  assert.equal(store.getLastAcceptedLuaSource(), source);
  assert.equal(store.getSnapshot().settings.wireWidth, 'fino');
  assert.equal(store.getSnapshot().settings.sonidoMotor, false);
  assert.equal(store.getSnapshot().settings.pinSize, 'grande');
  assert.equal(data.writes.length, writes + 1);
  const record = JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!);
  assert.deepEqual(record.profile, { source, config: accepted, disabled: true });
  assert.equal(record.choice, 'adopt');

  const reopened = data.open();
  assert.equal(reopened.getActiveLuaSource(), null);
  assert.equal(reopened.getLastAcceptedLuaSource(), source);
  assert.equal(reopened.getSnapshot().settings.wireWidth, 'fino');
  assert.equal(reopened.getSnapshot().settings.sonidoMotor, false);
  const next = createLuaProfileWorkflow(reopened, runtime, 'web');
  next.setDraft('-- New unapplied work');
  assert.deepEqual(next.disable(), { ok: true, persistence: 'unchanged' });
  assert.equal(data.writes.length, writes + 1);
  assert.equal(reopened.setSession({ version: 1, settings: { pinSize: 'chico' } }).ok, true);
  assert.deepEqual(next.restoreLastValid(), { ok: true, persistence: 'saved' });
  assert.equal(next.getDraft(), '-- New unapplied work');
  assert.equal(reopened.getSnapshot().settings.sonidoMotor, false);
  assert.equal(reopened.getSnapshot().settings.pinSize, 'chico');
  assert.deepEqual(next.restoreLastValid(), { ok: true, persistence: 'unchanged' });
  assert.equal(data.writes.length, writes + 2);
  assert.deepEqual(JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!), active);
  const restored = data.open();
  createLuaProfileWorkflow(restored, runtime, 'web');
  assert.equal(restored.getActiveLuaSource(), source);
  assert.equal(restored.getSnapshot().settings.wireWidth, 'grueso');
  assert.equal(evaluations, 0);
});

test('disable and restore invalidate in-flight applies without evaluating during either transition', async () => {
  const data = harness();
  const store = data.open();
  const pending: Array<(result: LuaConfigRuntimeResult) => void> = [];
  const workflow = createLuaProfileWorkflow(store, {
    evaluate: () => new Promise((resolve) => { pending.push(resolve); }),
    dispose() {},
  }, 'web');
  workflow.setDraft('-- Unaccepted draft');
  const beforeFirstProfile = workflow.apply();
  assert.deepEqual(workflow.disable(), { ok: true, persistence: 'unchanged' });
  pending[0]({ ok: true, config });
  assert.deepEqual(await beforeFirstProfile, { ok: false, reason: 'superseded' });
  assert.deepEqual(workflow.restoreLastValid(), { ok: false, reason: 'no-accepted-profile' });
  assert.deepEqual(data.writes, []);

  assert.equal(store.applyLuaProfile(source, config).ok, true);
  const beforeDisable = workflow.apply();
  assert.equal(workflow.disable().ok, true);
  pending[1]({ ok: true, config: { version: 1 } });
  assert.deepEqual(await beforeDisable, { ok: false, reason: 'superseded' });
  assert.equal(store.getActiveLuaSource(), null);
  assert.equal(store.getLastAcceptedLuaSource(), source);

  const beforeRestore = workflow.apply();
  assert.equal(workflow.restoreLastValid().ok, true);
  pending[2]({ ok: true, config: { version: 1 } });
  assert.deepEqual(await beforeRestore, { ok: false, reason: 'superseded' });
  assert.equal(store.getActiveLuaSource(), source);
  assert.equal(workflow.getDraft(), '-- Unaccepted draft');
  assert.equal(store.getSnapshot().settings.sonidoMotor, false);
  assert.equal(pending.length, 3);
  assert.equal(data.writes.length, 3);
});

test('disable rejects a durable fallback shortcut collision and restore rejects an effective session collision', () => {
  const data = harness({ [SHORTCUT_STORAGE_KEY]: '{"version":1,"bindings":{"save":"k"}}' });
  const store = data.open();
  assert.equal(store.applyLuaProfile(source, { version: 1, shortcuts: { save: 'q' } }, 'adopt').ok, true);
  assert.equal(store.patchUi({ shortcuts: { copy: 'k' } }).ok, true);
  assert.equal(store.setSession({ version: 1, shortcuts: { copy: 'w' } }).ok, true);
  const active = data.items.get(CONFIG_STORAGE_KEY);
  const activeSnapshot = store.getSnapshot();
  const conflict = { ok: false, reason: 'shortcuts', issue: { reason: 'conflict', id: 'copy', conflictWith: 'save' } };
  assert.deepEqual(store.disableLuaProfile(), conflict);
  assert.equal(store.getSnapshot(), activeSnapshot);
  assert.equal(store.getActiveLuaSource(), source);
  assert.equal(data.items.get(CONFIG_STORAGE_KEY), active);

  assert.equal(store.clearUiOverride('shortcuts', 'copy').ok, true);
  assert.equal(store.disableLuaProfile().ok, true);
  assert.equal(store.getSnapshot().shortcuts.save, 'k');
  assert.equal(store.setSession({ version: 1, shortcuts: { copy: 'q' } }).ok, true);
  const disabled = data.items.get(CONFIG_STORAGE_KEY);
  const disabledSnapshot = store.getSnapshot();
  assert.deepEqual(store.restoreLastValidLuaProfile(), conflict);
  assert.equal(store.getSnapshot(), disabledSnapshot);
  assert.equal(store.getActiveLuaSource(), null);
  assert.equal(data.items.get(CONFIG_STORAGE_KEY), disabled);

  assert.equal(store.setSession(null).ok, true);
  assert.equal(store.restoreLastValidLuaProfile().ok, true);
  assert.equal(store.getSnapshot().shortcuts.save, 'q');
});

test('Lua actions do not disable or restore a data-only F02 profile', () => {
  const data = harness({ [SETTINGS_KEY]: '{"wireWidth":"fino"}' });
  assert.equal(data.open().applyProfile({ version: 1, settings: { wireWidth: 'grueso' } }, 'adopt').ok, true);
  const original = data.items.get(CONFIG_STORAGE_KEY);
  const store = data.open();
  assert.deepEqual(store.disableLuaProfile(), { ok: true, persistence: 'unchanged' });
  assert.deepEqual(store.restoreLastValidLuaProfile(), { ok: false, reason: 'no-accepted-profile' });
  assert.equal(store.getSnapshot().settings.wireWidth, 'grueso');
  assert.equal(store.getLastAcceptedLuaSource(), null);
  assert.equal(data.items.get(CONFIG_STORAGE_KEY), original);

  assert.equal(store.applyProfile(null).ok, true);
  assert.equal(store.getSnapshot().settings.wireWidth, 'normal');
  assert.equal(JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!).choice, 'adopt');
});

test('a disable that cannot persist is memory-only and the durable pair remains active', () => {
  const data = harness();
  const store = data.open();
  assert.equal(store.applyLuaProfile(source, config).ok, true);
  const active = data.items.get(CONFIG_STORAGE_KEY);
  data.exhaustQuota();
  assert.deepEqual(store.disableLuaProfile(), { ok: true, persistence: 'memory-only' });
  assert.equal(store.getActiveLuaSource(), null);
  assert.equal(store.getLastAcceptedLuaSource(), source);
  assert.equal(data.open().getActiveLuaSource(), source);
  assert.equal(data.items.get(CONFIG_STORAGE_KEY), active);
});

test('keep continues to layer legacy preferences, and only the latest accepted pair is retained', () => {
  const data = harness({ [SETTINGS_KEY]: '{"wireWidth":"fino"}' });
  const store = data.open();
  const previous = { version: 1, settings: { wireWidth: 'grueso', sonidoMotor: false } };
  assert.equal(store.applyLuaProfile(source, previous, 'keep').ok, true);
  assert.equal(store.disableLuaProfile().ok, true);
  assert.equal(store.getSnapshot().settings.wireWidth, 'fino');
  assert.equal(store.getSnapshot().settings.sonidoMotor, true);
  assert.equal(store.restoreLastValidLuaProfile().ok, true);
  assert.equal(store.getSnapshot().settings.wireWidth, 'fino');
  assert.equal(store.getSnapshot().settings.sonidoMotor, false);

  assert.equal(store.disableLuaProfile().ok, true);
  const replacement = '-- Replacement';
  assert.equal(store.applyLuaProfile(replacement, config).ok, true);
  assert.equal(store.getActiveLuaSource(), replacement);
  assert.equal(store.getLastAcceptedLuaSource(), replacement);
  assert.deepEqual(JSON.parse(data.items.get(CONFIG_STORAGE_KEY)!).profile, { source: replacement, config });
});

test('the settings host can read the legacy choice and defer runtime initialization to an explicit action', async () => {
  const store = harness({ [SETTINGS_KEY]: '{"sonidoMotor":true}' }).open();
  assert.equal(store.getLegacyProfileChoice(), 'required');
  let created = 0;
  let evaluated = 0;
  let disposed = 0;
  const factory = () => {
    created++;
    return {
      evaluate: async () => { evaluated++; return { ok: true, config } as const; },
      dispose: () => { disposed++; },
    };
  };
  const unused = createLazyLuaProfileWorkflow(store, factory, 'web');
  unused.setDraft(source);
  assert.equal(unused.disable().ok, true);
  assert.equal(unused.restoreLastValid().ok, false);
  unused.dispose();
  assert.deepEqual([created, evaluated, disposed], [0, 0, 0]);

  const selected = createLazyLuaProfileWorkflow(store, factory, 'web');
  selected.setDraft(source);
  assert.equal((await selected.validate('adopt')).ok, true);
  assert.equal(store.getLegacyProfileChoice(), 'required');
  assert.equal((await selected.apply('keep')).ok, true);
  assert.equal(store.getLegacyProfileChoice(), 'keep');
  selected.dispose();
  assert.deepEqual([created, evaluated, disposed], [1, 2, 1]);
});
