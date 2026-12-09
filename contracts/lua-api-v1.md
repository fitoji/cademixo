# cadeMixo Lua Config v1

Lua configures application preferences, not documents, the editor, or the simulation engine. This contract and its fixtures do not load or execute Lua.

```lua
return { version = 1, settings = { sonidosInterfaz = false }, shortcuts = { simulate = "shift+space" } }
```

## Decoded patch

- The [schema](config-v1.schema.json) defines the patch shape and allowed keys. `version` is required; `settings` and `shortcuts` are optional partial maps. Empty tables in these positions become empty objects, never arrays. `false` is explicit; Lua `nil` means the key is absent. Reject unknown keys, invalid types, and unsupported versions without coercing or partially applying them.
- The DTO validator checks shortcut action names and string length only (1–64 Unicode code points). During resolution, canonicalize and validate the **entire effective map** for syntax, reserved keys, and conflicts. Modifier aliases must be own keys of the alias table. Keep `mod` portable; do not make browser-only reservations native. Reserve `escape` on every platform and keep valid simultaneous swaps; do not validate each change against the old effective map.
- Validation returns a detached patch or a diagnostic. Conformance compares the normalized config, or the first `code` and `path` (JSON Pointer; `""` names the root), not localized text or serialized key order. Check root shape and keys before version; check settings before shortcuts and order field names by UTF-16 code unit.

## Defaults and preference ownership

Resolve per key, lowest to highest: [base defaults and selected style defaults](config-defaults.json) → validated Lua → explicit UI override → temporary session. A style change must not replace an explicit `paneles` or `wireWidth` value. Editor-specific and component shortcuts do not enter this contract.

Legacy snapshots cannot tell defaults from user choices. The later migration must preserve and back up the effective preferences, then offer a deliberate choice between keeping them as overrides or adopting Lua. Make migration idempotent. Persist Lua source separately from UI overrides; never rewrite it from the GUI. A failed candidate must leave the last valid snapshot intact.

## Runtime requirements, not implemented here

`require("cademixo")` is the only permitted module and exposes only read-only `platform` (`"web"` or `"native"`) and `apiVersion` (`1`). Imported source is not executed without explicit permission. A future adapter must reject bytecode, unsafe libraries, host bridges and arbitrary modules; use bounded raw conversion that cannot invoke metamethods; and reject cycles, mixed keys, metatables, unsupported Lua values and non-finite numbers. The DTO validator is not an interpreter sandbox. Interpreter initialization, cancellation, limits, and Web/Rust parity require their own gates.

The [fixture manifest](fixtures/config-v1/cases.json) pairs representative Lua sources and contexts with decoded DTOs and stable outcomes. The current TypeScript tests only check the decoded DTOs; runtime conformance must evaluate those sources in each runtime separately.
