import wasm from './wasm-data.mjs'; // generated from the exact npm pin into scratch only
import { makeEvaluator } from './evaluate.mjs';
import { initializeWithCspProof } from './csp-proof.mjs';

const evaluator = await initializeWithCspProof(self, () => makeEvaluator(wasm),
  initCspDenial => self.postMessage({ initCspDenial }));
if (evaluator) {
  self.addEventListener('message', async ({ data: { source, platform } }) => {
    const networkDenied = await fetch('/network-control').then(() => false, () => true);
    self.postMessage({ ...evaluator(source, platform), networkDenied });
  }, { once: true });
  self.postMessage({ ready: true });
}
