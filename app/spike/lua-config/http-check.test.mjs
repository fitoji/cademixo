import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { checkAssetResponse, checkSpikeHeaders } from './http-check.mjs';
import { loadSpikeBuild, startSpikeServer } from './loopback-server.mjs';

const workerPath = '/assets/worker-web-lua.js';
const entryPath = '/assets/index-spike.js';
const workerLookalike = '/assets/worker-web-helper.js';
const pageEntry = `<script type="module" src="${entryPath}"></script>`;
const workerDeclaration = `new Worker(new URL("${workerPath}", import.meta.url), {type: "module"})`;
const strictPage = "default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'none'";
const strictWorker = "default-src 'none'; script-src 'self'; worker-src 'self'; connect-src data:";
const allowedWorker = strictWorker.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'");

async function fixtures(t) {
  const dir = await mkdtemp(join(tmpdir(), 'lua-spike-http-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'assets'));
  await Promise.all([
    writeFile(join(dir, 'index.html'), pageEntry),
    writeFile(join(dir, entryPath), workerDeclaration),
    writeFile(join(dir, workerPath), '/* fixture worker */'),
    writeFile(join(dir, workerLookalike), '/* fixture helper */'),
  ]);
  return { dir, dist: pathToFileURL(dir + '/') };
}

for (const allowWasm of [true, false]) {
  test(`checks all loopback responses, including a Worker lookalike (allowWasm=${allowWasm})`, async t => {
    const { dist } = await fixtures(t);
    const build = await loadSpikeBuild(dist);
    const server = await startSpikeServer(build, { allowWasm });
    t.after(() => server.close());

    assert.equal(build.workerPath, workerPath);
    assert.equal(await checkSpikeHeaders(server.origin, build, { allowWasm }), 5);
    assert.deepEqual(server.requests, ['/', '/index.html', entryPath, workerLookalike, workerPath]);
  });
}

test('rejects a missing build and a missing Worker named by the page entry', async t => {
  const { dir, dist } = await fixtures(t);
  await assert.rejects(loadSpikeBuild(new URL('./not-built/', dist)), /Build the Lua spike/);
  await rm(join(dir, workerPath));
  await assert.rejects(loadSpikeBuild(dist), /referenced Lua Worker.*is missing/);
});

test('rejects a page entry that no longer names a Worker URL', async t => {
  const { dir, dist } = await fixtures(t);
  await writeFile(join(dir, entryPath), `console.log('${workerPath}')`);
  await assert.rejects(loadSpikeBuild(dist), /exactly one.*Lua Worker.*found 0/);
});

test('rejects duplicate emitted entry and Worker references', async t => {
  const { dir, dist } = await fixtures(t);
  await writeFile(join(dir, 'index.html'), pageEntry + pageEntry);
  await assert.rejects(loadSpikeBuild(dist), /exactly one.*HTML entry.*found 2/);
  await writeFile(join(dir, 'index.html'), pageEntry);
  await writeFile(join(dir, entryPath), workerDeclaration + ';' + workerDeclaration);
  await assert.rejects(loadSpikeBuild(dist), /exactly one.*Lua Worker.*found 2/);
});

test('fails closed on an unsupported emitted asset layout', async t => {
  const { dir, dist } = await fixtures(t);
  await writeFile(join(dir, 'other.html'), '<p>Unexpected</p>');
  await assert.rejects(loadSpikeBuild(dist), /Unexpected Lua spike build output.*other\.html/);
});

const responseBody = '/* expected */';
const testAsset = { mime: 'application/javascript', body: Buffer.from(responseBody) };
const responseCases = [
  { name: 'missing CSP', path: entryPath, allowWasm: true, error: /Content-Security-Policy/ },
  { name: 'report-only CSP', path: entryPath, allowWasm: true, reportOnly: strictPage, error: /Report-Only/ },
  { name: 'WASM on another script', path: workerLookalike, allowWasm: true, csp: allowedWorker, error: /Content-Security-Policy/ },
  { name: 'JavaScript eval on the Worker', path: workerPath, allowWasm: true,
    csp: allowedWorker.replace("'wasm-unsafe-eval'", "'wasm-unsafe-eval' 'unsafe-eval'"), error: /Content-Security-Policy/ },
  { name: 'extra Worker connection source', path: workerPath, allowWasm: true,
    csp: allowedWorker.replace('connect-src data:', "connect-src data: 'self'"), error: /Content-Security-Policy/ },
  { name: 'WASM still enabled in the negative mode', path: workerPath, allowWasm: false, csp: allowedWorker, error: /Content-Security-Policy/ },
  { name: 'WASM missing in the positive mode', path: workerPath, allowWasm: true, csp: strictWorker, error: /Content-Security-Policy/ },
  { name: 'redirect', path: entryPath, allowWasm: true, csp: strictPage, status: 302, error: /expected HTTP 200/ },
  { name: 'wrong media type', path: entryPath, allowWasm: true, csp: strictPage, mime: 'text/html', error: /Content-Type/ },
  { name: 'wrong bytes', path: entryPath, allowWasm: true, csp: strictPage, body: '/* wrong artifact */', error: /bytes.*do not match/ },
];

for (const { name, path, allowWasm, csp, reportOnly, status, mime = testAsset.mime, body = responseBody, error } of responseCases) {
  test(`rejects ${name}`, async () => {
    const headers = { 'Content-Type': mime };
    if (csp) headers['Content-Security-Policy'] = csp;
    if (reportOnly) headers['Content-Security-Policy-Report-Only'] = reportOnly;
    const response = new Response(body, { status, headers });
    await assert.rejects(checkAssetResponse(response, path, testAsset, { workerPath, allowWasm }), error);
  });
}
