import { createRequire } from 'node:module';
import { parentPort } from 'node:worker_threads';
import { makeEvaluator } from './evaluate.mjs';

const evaluator = await makeEvaluator(createRequire(import.meta.url).resolve('wasmoon/dist/glue.wasm'));
parentPort.once('message', ({ source, platform }) => parentPort.postMessage(evaluator(source, platform)));
parentPort.postMessage({ ready: true });
