# F03 spike: evaluate Config v1 in an isolated Worker

**Do not integrate yet.** The pinned Wasmoon artifact can run the contract fixtures with a bounded Lua allocator and external cancellation in Node Workers. The Vite production Worker bundle builds. The default `channel: 'chrome'` and bundled Chromium abort in `browserType.launch` under this machine's sandbox; a Chrome for Testing binary passed both browser controls through `CHROME_PATH` (see the measured table). The Windows target and the deployed Worker header behavior remain unverified, so the browser CSP and host-isolation gate stays open. This directory is not imported by the app and runs only fixed fixtures in a scratch directory. It does not activate or save profiles.

## Reproduce from the repository root

With Node 24.22.1 and npm available:

```sh
scratch=$(mktemp -d)
mkdir -p "$scratch/app/spike/lua-config" "$scratch/app/src/config" "$scratch/contracts/fixtures"
cp app/spike/lua-config/*.mjs app/spike/lua-config/index.html "$scratch/app/spike/lua-config/"
cp app/src/config/validate.ts "$scratch/app/src/config/"
cp contracts/config-v1.schema.json "$scratch/contracts/"
cp -R contracts/fixtures/config-v1 "$scratch/contracts/fixtures/"
cd "$scratch"
npm init -y
npm pkg set type=module
npm install --ignore-scripts --save-exact wasmoon@1.16.0 vite@8.3.8 playwright@1.65.1
node -e "const fs=require('node:fs');const b64=fs.readFileSync(require.resolve('wasmoon/dist/glue.wasm')).toString('base64');fs.writeFileSync('app/spike/lua-config/wasm-data.mjs','export default '+JSON.stringify('data:application/octet-stream;base64,'+b64)+';')"
node --test app/spike/lua-config/node-check.mjs app/spike/lua-config/csp-proof.test.mjs app/spike/lua-config/http-check.test.mjs
node node_modules/vite/bin/vite.js build app/spike/lua-config
node app/spike/lua-config/browser-check.mjs
BLOCK_WASM=1 node app/spike/lua-config/browser-check.mjs
```

The browser test uses installed Chrome by default. To use Playwright's installed Chromium, prefix the last two commands with `BUNDLED_CHROMIUM=1` (also pass `BLOCK_WASM=1` for the negative control). When neither can launch (for example, `browserType.launch` aborting under the current sandbox), set `CHROME_PATH` to a Chrome or Chrome for Testing executable; the harness passes it to Playwright as `executablePath`. Chromium's own sandbox stays enabled. The harness binds a temporary loopback HTTP server and exits after testing. No npm dependencies, lockfile, generated WASM artifact, or CSP changes land in the app.

The tested npm lockfile reports Wasmoon's integrity as `sha512-FlRLb15WwAOz1A9OQDbf6oOKKSiefi5VK0ZRF2wgH9xk3o5SnU11tNPaOnQuAh1Ucr66cwwvVXaeVRaFdRBt5g==`; its Lua C API reports `504` (Lua 5.4).

## Measured versus pending

| Check | Result |
| --- | --- |
| Node real Worker | 27/27 fixtures passed. Cold Worker starts were 28–46 ms; ordinary evaluation plus Worker shutdown took 4–6 ms (24 cases). The loop ended at ~253 ms; the following fresh Worker succeeded. The allocator pressure fixture returned `memory_limit` in ~37 ms after readiness. |
| Vite 8.3.8 production spike | Built. WASM is 271,581 bytes (110,854 bytes gzip); the generated Worker, including its inline WASM, is 477,251 bytes (183,294 bytes gzip). The entry chunk is 1,591 bytes and constructs no Worker until requested. Artifact sizes can vary with bundler dependencies. |
| Chrome / packaged Chromium | The automated runner aborted in `browserType.launch` before any assertions: Chrome reported `SIGABRT`/`kill EPERM`; packaged Chromium printed Mach bootstrap `Permission denied (1100)`. A separately reported macOS run on `7ed370e` used Chrome for Testing 158.0.8127.36 with `executablePath` (now `CHROME_PATH`) and the browser sandbox enabled: positive `27 browser cases passed`; negative `1 browser cases passed` with `diagnostic: wasm_csp_denied`, `effectiveDirective: script-src`, `blockedURI: wasm-eval`, `disposition: enforce`. The automated runner did not reproduce that launch. |
| macOS loopback HTTP headers | On `fd2b4db`, a fresh spike build and the harness's loopback server returned the expected enforcing CSP on all 12 inspected responses across both modes. The page, entry and helper scripts kept `script-src 'self'` and `connect-src 'none'`. Only the emitted Worker response gained `'wasm-unsafe-eval'` in the positive mode, and its `connect-src data:` was unchanged in both modes. This checked headers, not browser execution or hosting. |

## Design and limits

- `evaluate.mjs` directly instantiates Wasmoon's exported `LuaGlobal` with tracked allocations. Its constructor does not register LuaEngine's JavaScript type extensions. Lua's base library is initialized for a trusted setup chunk only. The profile runs in a separate checked `_ENV` containing only `error` and a Lua-native `require` for one read-only platform context. No JS objects, host functions or arbitrary Wasmoon converters cross the Lua boundary. Text-only loading uses `luaL_loadbufferx` mode `t`.
- The boundary reads one return value via Lua's raw stack/type APIs. It rejects multiple returns, metatables, non-string keys, cycles, and non-data types; reads exact UTF-8 bytes before applying Config v1; and never applies a profile. Initial limits: 64 KiB source and decoded JSON, depth 16, 256 table entries, and 16 MiB tracked **Lua allocator** memory. This is not a cap on WASM linear memory or the browser Worker process.
- Each run creates and terminates a distinct Worker and VM; a 5 s initialization deadline is separate from the 250 ms evaluation deadline. Only the evaluator inside the Worker blocks. In the browser test the harness also checks the page heartbeat during the loop and that startup does not fetch the runtime until requested.
- The artifact is served in the Worker bundle, with no CDN. The **Worker response only** allows `script-src 'self' 'wasm-unsafe-eval'` and `connect-src data:` for bootstrapping its inlined artifact; the page has `connect-src 'none'`. Neither policy grants JavaScript `'unsafe-eval'`. The positive browser run requires the Worker `fetch('/network-control')` to be rejected by CSP (it must never reach the server) while the Lua fixtures still pass inside the Worker. The negative run removes `'wasm-unsafe-eval'` and requires both failed initialization and an enforced browser `securitypolicyviolation` for `script-src` + `wasm-eval` (`disposition: enforce`), in either order. A generic Worker error, a timeout, or a report-only event cannot pass the control. See [CSP3 WebAssembly controls](https://www.w3.org/TR/CSP3/#can-compile-wasm-bytes).

Windows testing is deferred for this cut. Before exposing this to imported profiles, verify the CSP on the exact build-emitted Worker URL in the intended hosting environment, run both browser controls on the target browsers, and independently review the VM boundary (see [BOUNDARY-REVIEW.md](BOUNDARY-REVIEW.md)). The local spike does not prove deployment behavior, containment of interpreter bugs, or a hard total-memory bound. If the gate fails, prefer a declarative Config v1 input while evaluating another runtime; do not broaden CSP or add app imports to force the spike through.
