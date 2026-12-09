export function isWasmCspDenial(violation) {
  return violation?.effectiveDirective === 'script-src' && violation?.blockedURI === 'wasm-eval' &&
    violation?.disposition === 'enforce';
}

/** Prove both the failed initialization and the enforced violation, in either order. */
export async function initializeWithCspProof(scope, initialize, report) {
  let failed = false;
  let violation;
  function reportIfProven() {
    if (!failed || !violation) return;
    scope.removeEventListener('securitypolicyviolation', onViolation);
    report(violation);
  }
  function onViolation(event) {
    if (!isWasmCspDenial(event)) return;
    const { effectiveDirective, blockedURI, disposition } = event;
    violation = { effectiveDirective, blockedURI, disposition };
    reportIfProven();
  }
  scope.addEventListener('securitypolicyviolation', onViolation);
  try {
    const initialized = await initialize();
    scope.removeEventListener('securitypolicyviolation', onViolation);
    return initialized;
  } catch {
    // Keep listening if rejection arrived first. With no matching event, the
    // owner's existing initialization deadline terminates this Worker instead.
    failed = true;
    reportIfProven();
    return undefined;
  }
}
