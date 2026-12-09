# F03: verify the Lua Worker on Windows

Run the positive and negative controls below on the **same build and browser**. They exercise only the checked-in fixtures on loopback. Do not import arbitrary Lua files, disable the browser sandbox, or relax the app's CSP to make a run pass.

## Run from the repository root in PowerShell

Use the repository's Node pin (24.22.1) and an installed Google Chrome. The commands copy the spike to a temporary directory, not into the app's build. `npm.cmd` is the Windows npm launcher. Keep the temporary directory and logs until the run has been reviewed.

If the default `chrome` channel or bundled Chromium aborts in `browserType.launch`, set `CHROME_PATH` to a Chrome or Chrome for Testing executable; the harness passes it to Playwright as `executablePath` and keeps Chromium's own sandbox enabled.

```powershell
$ErrorActionPreference = 'Stop'
function Invoke-Checked([string]$Log, [scriptblock]$Command) {
  & $Command 2>&1 | Tee-Object -FilePath $Log
  if ($LASTEXITCODE -ne 0) { throw "Command failed ($LASTEXITCODE); see $Log" }
}

if ((node --version) -ne 'v24.22.1') { throw 'Activate Node 24.22.1 first' }
git rev-parse HEAD
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('cademixo-lua-f03-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path "$scratch/app/spike/lua-config", "$scratch/app/src/config", "$scratch/contracts/fixtures" -Force | Out-Null
Copy-Item app/spike/lua-config/*.mjs, app/spike/lua-config/index.html "$scratch/app/spike/lua-config/"
Copy-Item app/src/config/validate.ts "$scratch/app/src/config/"
Copy-Item contracts/config-v1.schema.json "$scratch/contracts/"
Copy-Item contracts/fixtures/config-v1 "$scratch/contracts/fixtures/" -Recurse

Push-Location $scratch
try {
  Invoke-Checked npm-init.log { npm.cmd init -y }
  Invoke-Checked npm-module.log { npm.cmd pkg set type=module }
  Invoke-Checked npm-install.log { npm.cmd install --ignore-scripts --save-exact wasmoon@1.16.0 vite@8.3.8 playwright@1.65.1 }
  Invoke-Checked wasmoon-pin.log { node -e "const got=require('./package-lock.json').packages['node_modules/wasmoon'].integrity; const want='sha512-FlRLb15WwAOz1A9OQDbf6oOKKSiefi5VK0ZRF2wgH9xk3o5SnU11tNPaOnQuAh1Ucr66cwwvVXaeVRaFdRBt5g=='; if(got!==want) throw Error('Wasmoon integrity mismatch'); console.log(got)" }
  Invoke-Checked wasm-embed.log { node -e "const fs=require('node:fs');const b64=fs.readFileSync(require.resolve('wasmoon/dist/glue.wasm')).toString('base64');fs.writeFileSync('app/spike/lua-config/wasm-data.mjs','export default '+JSON.stringify('data:application/octet-stream;base64,'+b64)+';')" }
  Invoke-Checked node-worker.log { node --test app/spike/lua-config/node-check.mjs app/spike/lua-config/csp-proof.test.mjs }
  Invoke-Checked build.log { node node_modules/vite/bin/vite.js build app/spike/lua-config }
  # When the default chrome channel or bundled Chromium aborts in browserType.launch:
  # $env:CHROME_PATH = 'C:\path\to\chrome.exe'
  $previous = $env:BLOCK_WASM
  try {
    $env:BLOCK_WASM = '0'
    Invoke-Checked chrome-allow-wasm.log { node app/spike/lua-config/browser-check.mjs }
    $env:BLOCK_WASM = '1'
    Invoke-Checked chrome-block-wasm.log { node app/spike/lua-config/browser-check.mjs }
  } finally { $env:BLOCK_WASM = $previous }
} finally {
  Pop-Location
  Write-Host "Evidence directory: $scratch"
}
```

For bundled Chromium instead, install it with `npm.cmd exec -- playwright install chromium` in the scratch directory and set `$env:BUNDLED_CHROMIUM = '1'` before running both browser controls. If neither installed Chrome nor bundled Chromium launches, point `$env:CHROME_PATH` at a Chrome or Chrome for Testing executable and rerun both controls with it. Use the same browser for the pair; if a browser does not launch, record that failure rather than counting it as the negative control.

## Return these results

| Check | Expected evidence |
| --- | --- |
| Node Worker | `node-worker.log`: 27 runtime fixtures and 6 CSP harness tests pass (33 total), but this alone does not close the browser gate. |
| Browser with WASM permission | `chrome-allow-wasm.log`: `27 browser cases passed`. The harness checks that the runtime is not loaded on startup, the loop times out without freezing the page, the next Worker works, and the network control does not reach the server. |
| Same browser without WASM permission | `chrome-block-wasm.log`: `1 browser cases passed` and a JSON record with `diagnostic: wasm_csp_denied`, `effectiveDirective: script-src`, `blockedURI: wasm-eval`, and `disposition: enforce`. A generic error or browser launch failure does not count. Read this together with the positive run. |

Send the commit SHA, Windows version, Chrome or bundled Chromium version, and both browser logs. If a browser cannot launch or a control fails, keep profiles disabled. A passing loopback run is evidence for integration review, not proof of the deployed Worker headers. See [the spike report](README.md) for the remaining release gates.
