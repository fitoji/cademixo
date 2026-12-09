import wasm from './wasm-data.mjs'; // generated from the exact npm pin into scratch only
import { makeEvaluator } from './evaluate.mjs';

const evaluator = await makeEvaluator(wasm);
self.addEventListener('message', async ({ data: { source, platform } }) => {
  const networkDenied = await fetch('/network-control').then(() => false, () => true);
  self.postMessage({ ...evaluator(source, platform), networkDenied });
}, { once: true });
self.postMessage({ ready: true });
