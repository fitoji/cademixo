import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initializeWithCspProof, isWasmCspDenial } from './csp-proof.mjs';
import { run } from './watchdog.mjs';

const violation = { effectiveDirective: 'script-src', blockedURI: 'wasm-eval', disposition: 'enforce' };
const emit = (scope, detail = violation) =>
  scope.dispatchEvent(Object.assign(new Event('securitypolicyviolation'), detail));

test('requires enforced script-src denial of WASM compilation specifically', () => {
  assert.equal(isWasmCspDenial(undefined), false);
  assert.equal(isWasmCspDenial(violation), true);
  for (const change of [{ disposition: 'report' }, { effectiveDirective: 'connect-src' },
    { blockedURI: 'eval' }, { blockedURI: '/missing-worker.mjs' }]) {
    assert.equal(isWasmCspDenial({ ...violation, ...change }), false);
  }
});

for (const eventFirst of [true, false]) {
  test(`proves initialization failure with the event ${eventFirst ? 'before' : 'after'} the rejection`, async () => {
    const scope = new EventTarget();
    const reports = [];
    let reject;
    const started = initializeWithCspProof(scope, () => new Promise((_, no) => { reject = no; }),
      proof => reports.push(proof));
    if (eventFirst) emit(scope);
    assert.deepEqual(reports, []);
    reject(new Error('initialization failed'));
    assert.equal(await started, undefined);
    if (!eventFirst) {
      assert.deepEqual(reports, []);
      emit(scope);
    }
    emit(scope);
    assert.deepEqual(reports, [violation]);
  });
}

test('a different violation or successful initialization does not prove a denial', async () => {
  const scope = new EventTarget();
  const reports = [];
  await initializeWithCspProof(scope, async () => { throw new Error('ordinary boot error'); },
    proof => reports.push(proof));
  emit(scope, { ...violation, disposition: 'report' });
  emit(scope, { ...violation, effectiveDirective: 'connect-src' });
  assert.deepEqual(reports, []);

  const healthy = new EventTarget();
  const value = await initializeWithCspProof(healthy, async () => {
    emit(healthy);
    return 42;
  }, proof => reports.push(proof));
  assert.equal(value, 42);
  assert.deepEqual(reports, []);
});

test('negative control returns the proof and terminates before sending the source', async () => {
  let terminations = 0;
  const result = await run(onMessage => {
    queueMicrotask(() => onMessage({ initCspDenial: violation }));
    return { postMessage: () => assert.fail('source must not be sent'), terminate: () => { terminations++; } };
  }, 'return { version = 1 }');
  assert.equal(result.diagnostics[0].code, 'wasm_csp_denied');
  assert.deepEqual(result.cspViolation, violation);
  assert.equal(result.initMs, null);
  assert.equal(terminations, 1);
});

test('a generic Worker error has no CSP proof', async () => {
  const result = await run((_, onError) => {
    queueMicrotask(onError);
    return { postMessage: () => assert.fail('source must not be sent'), terminate() {} };
  }, 'return { version = 1 }');
  assert.equal(result.diagnostics[0].code, 'worker_error');
  assert.equal(isWasmCspDenial(result.cspViolation), false);
});
