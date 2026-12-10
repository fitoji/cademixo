import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, join } from 'node:path';
import { cspFor } from './loopback-server.mjs';

const MIME = { '.html': 'text/html', '.js': 'application/javascript' };

function relFile(pathname) {
  return pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
}

export async function checkAssetResponse(response, pathname, expectedAsset, { workerPath, allowWasm }) {
  if (response.status !== 200) throw new Error(`expected HTTP 200, got ${response.status}`);
  const type = response.headers.get('content-type');
  if (type !== expectedAsset.mime) {
    throw new Error(`expected Content-Type ${expectedAsset.mime}, got ${type}`);
  }
  if (response.headers.get('content-security-policy-report-only')) {
    throw new Error('CSP must be enforcing, not Report-Only');
  }
  const csp = response.headers.get('content-security-policy');
  if (!csp) throw new Error('missing Content-Security-Policy header');
  const expected = cspFor(pathname, workerPath, allowWasm);
  if (csp !== expected) {
    throw new Error(`Content-Security-Policy does not match for ${pathname}`);
  }
  const actual = Buffer.from(await response.arrayBuffer());
  if (!actual.equals(Buffer.from(expectedAsset.body))) {
    throw new Error(`response bytes do not match for ${pathname}`);
  }
}

export async function checkSpikeHeaders(origin, build, { allowWasm }) {
  const dir = fileURLToPath(build.dist);
  const assets = (await readdir(join(dir, 'assets')).catch(() => [])).sort().map(name => `/assets/${name}`);
  const paths = ['/', '/index.html', ...assets];
  let count = 0;
  for (const pathname of paths) {
    const response = await fetch(origin + pathname);
    const file = relFile(pathname);
    const body = await readFile(join(dir, file));
    const mime = MIME[extname(file)] ?? 'application/octet-stream';
    await checkAssetResponse(response, pathname, { mime, body }, { workerPath: build.workerPath, allowWasm });
    count++;
  }
  return count;
}
