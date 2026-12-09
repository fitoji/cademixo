import { MAX_BYTES, fail } from './protocol.mjs';
import { isWasmCspDenial } from './csp-proof.mjs';

/** One Worker per fixed-fixture evaluation, never reuse a timed-out VM. */
export function run(create, source, platform = 'web') {
  if (source.length > MAX_BYTES || new TextEncoder().encode(source).length > MAX_BYTES) {
    return Promise.resolve(fail('source_limit'));
  }
  const start = performance.now();
  return new Promise(resolve => {
    let worker;
    let timer;
    let settled = false;
    let ready;
    async function finish(result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { await worker?.terminate(); }
      catch { result = fail('terminate_failed'); }
      const end = performance.now();
      resolve({ ...result, initMs: ready === undefined ? null : ready - start,
        evalMs: ready === undefined ? null : end - ready });
    }
    try {
      worker = create(message => {
        if (settled) return;
        if (message.ready && ready === undefined) {
          ready = performance.now();
          clearTimeout(timer);
          timer = setTimeout(() => finish(fail('timeout')), 250);
          worker.postMessage({ source, platform });
        } else if (ready !== undefined) void finish(message);
        else if (isWasmCspDenial(message.initCspDenial)) {
          void finish({ ...fail('wasm_csp_denied'), cspViolation: {
            effectiveDirective: message.initCspDenial.effectiveDirective,
            blockedURI: message.initCspDenial.blockedURI,
            disposition: message.initCspDenial.disposition,
          } });
        }
      }, () => finish(fail('worker_error')));
      timer = setTimeout(() => finish(fail('init_timeout')), 5_000);
    } catch { void finish(fail('worker_error')); }
  });
}
