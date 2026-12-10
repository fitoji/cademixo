# F03 boundary review — Lua/WASM evaluation boundary

Reviewed by the orchestrating agent as an outside view; this is a source review, not a formal security audit. Scope: `evaluate.mjs`, `worker-web.mjs`, `worker-node.mjs`, `watchdog.mjs`, `csp-proof.mjs`, `protocol.mjs`, and the Config v1 validation call.

## What the boundary enforces

- Text-only loading: `luaL_loadbufferx(..., 't')` rejects precompiled bytecode.
- Isolated environment: the untrusted chunk runs with `_ENV = { error, require }` set via `lua_setupvalue`; it cannot reach `_G` or the standard libraries.
- The code opens only `luaopen_base`; `os`, `io`, `package`, `debug`, `coroutine`, `string`, `math`, `table` and `utf8` are not opened, and `_ENV` isolation blocks any other global.
- Read-only context: `require('cademixo')` returns a table with `__index` to `{ platform, apiVersion }`, `__newindex` that raises, and `__metatable = false`; the chunk has no `rawset`/`setmetatable` to bypass it.
- One return value only: `lua_pcallk(0, LUA_MULTRET)` then `lua_gettop(L) !== env + 1` rejects zero or multiple returns.
- Decoder: rejects metatables (`lua_getmetatable`), cycles (`lua_topointer` ancestry), non-string keys and non-data types; reads exact UTF-8 bytes with a fatal decoder; bounds output at 64 KiB.
- Bounds: source and decoded JSON 64 KiB, depth 16, 256 table entries, 16 MiB tracked Lua allocator memory; 250 ms evaluation deadline after a 5 s initialization deadline.
- Lifecycle: one fresh `LuaGlobal` VM per evaluation (`vm.close()` in `finally`) and one fresh Worker per run (the watchdog terminates it).
- The returned DTO is validated by `validateConfigV1` before use; no profile is applied.

## Findings

No defect found in the JS/Lua boundary logic. Isolation, decoder rejections, limits and per-run teardown match their documented intent. The fixture manifest and `csp-proof.test.mjs` cover the negative paths (metatables, cycles, invalid UTF-8/type/length, timeout, memory_limit).

## Residual risks (not closed by this review)

- Containment of defects in the Wasmoon/WASM/Lua interpreter itself is not proven; this review covers the JS/Lua glue, not the runtime internals.
- `setMemoryMax` caps tracked Lua allocations, not WASM linear memory or the browser Worker process.
- The build-emitted Worker URL was checked on loopback (`http-check.test.mjs`), not on the intended hosting environment; the Windows target stays deferred.
- `worker-web.mjs` performs the network control (`fetch('/network-control')`) after initialization and reports it in each evaluation message.

## Verdict

Local boundary review: pass. This does not close the remaining F03 release gates (deployed hosting headers, Windows target, and interpreter containment).
