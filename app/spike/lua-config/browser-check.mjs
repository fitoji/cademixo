import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { cases, outcome } from './fixtures.mjs';
import { isWasmCspDenial } from './csp-proof.mjs';

const allowWasm = process.env.BLOCK_WASM !== '1';
const requests = [];
const mime = { html: 'text/html', js: 'application/javascript' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  requests.push(path);
  if (!/^\/(index\.html|assets\/[\w.-]+\.js)$/.test(path)) return res.writeHead(404).end();
  const worker = path.startsWith('/assets/worker-web-');
  const script = worker && allowWasm ? "'self' 'wasm-unsafe-eval'" : "'self'";
  const connect = worker ? 'data:' : "'none'";
  try {
    const body = await readFile(new URL(`./dist${path}`, import.meta.url));
    res.writeHead(200, { 'Content-Type': mime[path.split('.').at(-1)],
      'Content-Security-Policy': `default-src 'none'; script-src ${script}; worker-src 'self'; connect-src ${connect}` });
    res.end(body);
  } catch { res.writeHead(404).end(); }
});

let browser;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const channel = process.env.BUNDLED_CHROMIUM === '1' ? undefined : 'chrome';
  const executablePath = process.env.CHROME_PATH;
  browser = await chromium.launch({ channel: executablePath ? undefined : channel, executablePath, chromiumSandbox: true });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => typeof globalThis.runSpike === 'function');
  assert.ok(!requests.some(path => path.includes('worker-web')), 'disabled must not fetch runtime');
  let passed = 0;
  for (const { source, platform, expected, name } of allowWasm ? cases : cases.slice(0, 1)) {
    const { result, beats } = await page.evaluate(async ({ source, platform }) => {
      let beats = 0;
      const interval = setInterval(() => { beats++; }, 10);
      try { return { result: await globalThis.runSpike(source, platform), beats }; }
      finally { clearInterval(interval); }
    }, { source, platform });
    const expectedCode = expected.diagnostics?.[0].code;
    if (!allowWasm) {
      assert.equal(result.ok, false);
      assert.equal(result.diagnostics?.[0]?.code, 'wasm_csp_denied', 'initialization must fail due to enforced WASM CSP');
      assert.ok(isWasmCspDenial(result.cspViolation), 'browser must report an enforced script-src wasm-eval violation');
      assert.equal(result.cspViolation?.effectiveDirective, 'script-src');
      assert.equal(result.cspViolation?.blockedURI, 'wasm-eval');
      assert.equal(result.cspViolation?.disposition, 'enforce');
      assert.equal(result.initMs, null, 'the Worker must not become ready');
      assert.equal(result.evalMs, null, 'no source may be evaluated');
      console.log(JSON.stringify({ diagnostic: 'wasm_csp_denied', ...result.cspViolation }));
    } else {
      assert.deepEqual(outcome(result), expected);
      if (expectedCode === 'timeout') assert.ok(beats > 5);
      else if (expectedCode !== 'source_limit') assert.equal(result.networkDenied, true);
    }
    passed++;
    console.log(JSON.stringify({ case: name ?? expectedCode, initMs: result.initMs ?? null, evalMs: result.evalMs ?? null }));
  }
  assert.ok(!requests.includes('/network-control'), 'CSP control must not reach the server');
  console.log(`${passed} browser cases passed`);
} finally {
  await browser?.close();
  server.close();
}
