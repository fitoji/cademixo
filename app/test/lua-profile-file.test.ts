import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeLuaDraft, readLuaDraftFile } from '../src/config/lua-profile-file.ts';

test('a .lua draft round-trips UTF-8 bytes, including BOM, CRLF and comments', async () => {
  const source = '\uFEFF-- Configuración\r\nreturn { version = 1 }\r\n';
  const bytes = new TextEncoder().encode(source);
  const file = new File([bytes], 'template.LUA', { type: 'application/octet-stream' });
  assert.deepEqual(await readLuaDraftFile(file), { ok: true, source });
  assert.deepEqual(encodeLuaDraft(source), { ok: true, bytes });
});

test('extension and byte limit are checked before reading, even if MIME looks valid', async () => {
  let reads = 0;
  const arrayBuffer = async () => {
    reads++;
    return new ArrayBuffer(0);
  };
  const renamed = { name: 'profile.lua.txt', size: 2, type: 'text/x-lua', arrayBuffer };
  assert.deepEqual(await readLuaDraftFile(renamed),
    { ok: false, reason: 'extension' });
  assert.deepEqual(await readLuaDraftFile({ name: 'profile.lua', size: 65_537, arrayBuffer }),
    { ok: false, reason: 'too-large' });
  assert.equal(reads, 0);
});

test('invalid UTF-8 and rejected file reads produce distinct non-throwing failures', async () => {
  const malformed = new File([Uint8Array.of(0xc3, 0x28)], 'broken.lua');
  assert.deepEqual(await readLuaDraftFile(malformed), { ok: false, reason: 'invalid-utf8' });
  assert.deepEqual(await readLuaDraftFile({
    name: 'missing.lua', size: 8, async arrayBuffer() { throw new Error('test read failed'); },
  }), { ok: false, reason: 'read-failed' });
});

test('both directions enforce the limit in bytes, and export never replaces an unpaired surrogate', async () => {
  const exact = '\u00e9'.repeat(32_768);
  const encoded = encodeLuaDraft(exact);
  assert.ok(encoded.ok);
  assert.equal(encoded.bytes.byteLength, 65_536);
  assert.deepEqual(await readLuaDraftFile(new File([exact], 'exact.lua')), { ok: true, source: exact });
  assert.deepEqual(encodeLuaDraft(exact + 'a'), { ok: false, reason: 'too-large' });
  assert.deepEqual(encodeLuaDraft('\ud800'), { ok: false, reason: 'invalid-utf8' });
  assert.deepEqual(await readLuaDraftFile({
    name: 'larger-than-reported.lua', size: 1, arrayBuffer: async () => new ArrayBuffer(65_537),
  }), { ok: false, reason: 'too-large' });
});
