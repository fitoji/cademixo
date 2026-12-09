import { readFileSync } from 'node:fs';

const root = new URL('../../../contracts/fixtures/config-v1/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('cases.json', root), 'utf8'));
export const contract = manifest.filter(item => item.source).map(item => ({
  ...item, source: readFileSync(new URL(item.source, root), 'utf8'),
}));

const error = (source, code, path = '') => ({ source, expected: { ok: false, diagnostics: [{ code, path }] } });
export const cases = [
  ...contract,
  { name: 'host capabilities absent', source: `
    if io or os or debug or package or load or loadfile or dofile or _G or
       Promise or Error or js or globalThis or fetch or localStorage or indexedDB or
       rawset or getmetatable or setmetatable then error('unexpected capability') end
    return { version = require('cademixo').apiVersion }
  `, expected: { ok: true, config: { version: 1 } } },
  error("return require('unknown')", 'runtime'),
  error("require('cademixo').platform = 'native'", 'runtime'),
  error('return { version=1, settings=require("cademixo") }', 'invalid_type'),
  error('return { version=1, settings={true} }', 'invalid_type'),
  error('return { version=1, settings={foo=function() end} }', 'invalid_type'),
  error('return { version=1, settings={foo=0/0} }', 'invalid_type'),
  error('local t = {}; t.a = t; return t', 'invalid_type'),
  error('local t = {}; for i=1,17 do t = {nest=t} end; return t', 'output_limit'),
  error('local t = {}; local s=""; for i=1,260 do s=s.."a"; t[s]=true end; return t', 'output_limit'),
  error('local s="xx"; for i=1,16 do s=s..s end; return {version=1,shortcuts={save=s}}', 'output_limit'),
  error('return { version=1, settings={ ["wireWidth\\0ignored"]="fino" } }', 'unknown_key', '/settings/wireWidth\0ignored'),
  error('return { version=1, settings={ __proto__=true } }', 'unknown_key', '/settings/__proto__'),
  error('return { version=1, settings={ ["\\255"]=true } }', 'invalid_type'),
  error('return nil', 'invalid_type'),
  error('return { version=1 }, false', 'invalid_type'),
  error('return {', 'syntax'),
  error('\x1bLua', 'syntax'),
  error(' '.repeat(64 * 1024 + 1), 'source_limit'),
  error('local t = {}; for i=1,350000 do t[i]={} end; return t', 'memory_limit'),
  error('while true do end', 'timeout'),
  { name: 'fresh worker after timeout', source: 'return { version = 1 }', expected: { ok: true, config: { version: 1 } } },
];

export function outcome(result) {
  return result.ok ? { ok: true, config: result.config } : {
    ok: false, diagnostics: result.diagnostics.map(({ code, path }) => ({ code, path })),
  };
}
