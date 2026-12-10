import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, join } from 'node:path';

const MIME = { '.html': 'text/html', '.js': 'application/javascript' };

function relFile(pathname) {
  return pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
}

export function cspFor(pathname, workerPath, allowWasm) {
  if (pathname === workerPath) {
    return allowWasm
      ? "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src data:"
      : "default-src 'none'; script-src 'self'; worker-src 'self'; connect-src data:";
  }
  return "default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'none'";
}

export async function loadSpikeBuild(dist) {
  let dir;
  try {
    dir = fileURLToPath(dist);
  } catch {
    throw new Error('Build the Lua spike first: invalid build URL');
  }
  let names;
  try {
    names = (await readdir(dir)).sort();
  } catch {
    throw new Error(`Build the Lua spike first: ${dir}`);
  }
  const unexpected = names.filter(name => name !== 'index.html' && name !== 'assets');
  if (unexpected.length) {
    throw new Error(`Unexpected Lua spike build output: ${unexpected.join(', ')}`);
  }
  const html = await readFile(join(dir, 'index.html'), 'utf8').catch(() => {
    throw new Error(`Build the Lua spike first: ${dir}`);
  });
  const entries = [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map(match => match[1]);
  if (entries.length !== 1) {
    throw new Error(`Expected exactly one HTML entry script, found ${entries.length}`);
  }
  const entryPath = entries[0].startsWith('/') ? entries[0] : `/${entries[0]}`;
  const entrySource = await readFile(join(dir, relFile(entryPath)), 'utf8').catch(() => {
    throw new Error(`referenced HTML entry ${entryPath} is missing`);
  });
  const workers = [...entrySource.matchAll(/new\s+Worker\(\s*(?:new\s+URL\(\s*)?["'\x60]([^"'\x60]+)["'\x60]/g)].map(match => match[1]);
  if (workers.length !== 1) {
    throw new Error(`Expected exactly one Lua Worker reference, found ${workers.length}`);
  }
  const workerPath = workers[0].startsWith('/') ? workers[0] : `/${workers[0]}`;
  try {
    await stat(join(dir, relFile(workerPath)));
  } catch {
    throw new Error(`referenced Lua Worker ${workerPath} is missing`);
  }
  return { dist, entryPath, workerPath };
}

export async function startSpikeServer(build, { allowWasm }) {
  const dir = fileURLToPath(build.dist);
  const requests = [];
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://127.0.0.1');
    requests.push(pathname);
    const file = relFile(pathname);
    try {
      const body = await readFile(join(dir, file));
      const type = MIME[extname(file)] ?? 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Security-Policy': cspFor(pathname, build.workerPath, allowWasm),
      });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise(resolve => {
      server.close(() => resolve());
      server.closeAllConnections?.();
    }),
  };
}
