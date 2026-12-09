import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { cases, outcome } from './fixtures.mjs';
import { run } from './watchdog.mjs';

for (const item of cases) {
  test(item.name ?? item.expected.diagnostics[0].code, async () => {
    let beats = 0;
    const timer = setInterval(() => { beats++; }, 10);
    try {
      const result = await run((onMessage, onError) => new Worker(new URL('./worker-node.mjs', import.meta.url))
        .on('message', onMessage).on('error', onError), item.source, item.platform);
      assert.deepEqual(outcome(result), item.expected);
      if (item.expected.diagnostics?.[0].code === 'timeout') assert.ok(beats > 5);
      console.log(JSON.stringify({ case: item.name ?? item.expected.diagnostics[0].code,
        initMs: result.initMs ?? null, evalMs: result.evalMs ?? null }));
    } finally { clearInterval(timer); }
  });
}
