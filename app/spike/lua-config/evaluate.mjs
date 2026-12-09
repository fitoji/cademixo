import { LUA_MULTRET, LuaGlobal, LuaReturn, LuaType, LuaWasm } from 'wasmoon';
import { validateConfigV1 } from '../../src/config/validate.ts';
import { MAX_BYTES, fail } from './protocol.mjs';

const MAX_DEPTH = 16;
const MAX_ENTRIES = 256;
const LUA_MEMORY = 16 * 1024 * 1024;
const utf8 = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const bootstrap = `
  local platform, raise, setmeta = ..., error, setmetatable
  local values = { platform = platform, apiVersion = 1 }
  local context = setmeta({}, { __index = values, __metatable = false,
    __newindex = function() raise('read-only context') end })
  return { error = raise, require = function(name)
    if name ~= 'cademixo' then raise('module not allowed') end
    return context
  end }
`;

class Rejected extends Error {}

// Select text-only mode and supply the actual byte count (not UTF-16 length).
function loadText(lua, L, bytes) {
  const { module } = lua;
  const ptr = module._malloc(Math.max(1, bytes.length));
  if (!ptr) throw new Rejected('memory_limit');
  try {
    module.HEAPU8.set(bytes, ptr);
    const status = lua.luaL_loadbufferx(L, ptr, bytes.length, '=config', 't');
    if (status !== LuaReturn.Ok) throw new Rejected(status === LuaReturn.ErrorMem ? 'memory_limit' : 'syntax');
  } finally { module._free(ptr); }
}

function decodeResult(lua, L) {
  const { module } = lua;
  const len = module._malloc(4);
  if (!len) throw new Rejected('memory_limit');
  const ancestry = new Set();
  let bytes = 0;
  let entries = 0;
  const reject = code => { throw new Rejected(code); };
  function readString(index) {
    // The exported convenience string wrapper is NUL-terminated; read raw bytes.
    const ptr = module.ccall('lua_tolstring', 'number', ['number', 'number', 'number'], [L, index, len]);
    const size = module.getValue(len, 'i32') >>> 0;
    bytes += size;
    if (bytes > MAX_BYTES) reject('output_limit');
    try { return decoder.decode(module.HEAPU8.subarray(ptr, ptr + size)); }
    catch { return reject('invalid_type'); }
  }
  function read(index, depth) {
    switch (lua.lua_type(L, index)) {
      case LuaType.Boolean: return Boolean(lua.lua_toboolean(L, index));
      case LuaType.String: return readString(index);
      case LuaType.Number: {
        const n = lua.lua_tonumberx(L, index, null);
        if (!Number.isFinite(n)) reject('invalid_type');
        return n;
      }
      case LuaType.Table: break;
      default: return reject('invalid_type');
    }
    if (depth >= MAX_DEPTH || !lua.lua_checkstack(L, 4)) reject('output_limit');
    const abs = lua.lua_absindex(L, index);
    const identity = lua.lua_topointer(L, abs);
    if (lua.lua_getmetatable(L, abs) || ancestry.has(identity)) reject('invalid_type');
    ancestry.add(identity);
    const object = Object.create(null);
    lua.lua_pushnil(L);
    while (lua.lua_next(L, abs)) {
      if (++entries > MAX_ENTRIES) reject('output_limit');
      if (lua.lua_type(L, -2) !== LuaType.String) reject('invalid_type');
      object[readString(-2)] = read(-1, depth + 1);
      lua.lua_settop(L, -2);
    }
    ancestry.delete(identity);
    return object;
  }
  try { return read(-1, 0); } finally { module._free(len); }
}

export async function makeEvaluator(wasm) {
  const lua = await LuaWasm.initialize(wasm);
  return (source, platform = 'web') => {
    if (source.length > MAX_BYTES) return fail('source_limit');
    const bytes = utf8.encode(source);
    if (bytes.length > MAX_BYTES) return fail('source_limit');
    // LuaGlobal alone does not install LuaEngine's JS type extensions or callbacks.
    const vm = new LuaGlobal(lua, true);
    const L = vm.address;
    try {
      vm.setMemoryMax(LUA_MEMORY);
      lua.luaopen_base(L); // trusted bootstrap only; source gets a separate environment
      loadText(lua, L, utf8.encode(bootstrap));
      lua.lua_pushstring(L, platform === 'native' ? 'native' : 'web');
      if (lua.lua_pcallk(L, 1, 1, 0, 0, null) !== LuaReturn.Ok) throw new Rejected('bootstrap');
      const env = lua.lua_gettop(L);
      loadText(lua, L, bytes);
      lua.lua_pushvalue(L, env);
      if (lua.lua_setupvalue(L, -2, 1) !== '_ENV') throw new Rejected('bootstrap');
      const status = lua.lua_pcallk(L, 0, LUA_MULTRET, 0, 0, null);
      if (status !== LuaReturn.Ok) return fail(status === LuaReturn.ErrorMem ? 'memory_limit' : 'runtime');
      if (lua.lua_gettop(L) !== env + 1) return fail('invalid_type');
      const dto = decodeResult(lua, L);
      if (utf8.encode(JSON.stringify(dto)).length > MAX_BYTES) return fail('output_limit');
      return validateConfigV1(dto);
    } catch (error) {
      if (error instanceof Rejected) return fail(error.message);
      throw error;
    } finally { vm.close(); }
  };
}
