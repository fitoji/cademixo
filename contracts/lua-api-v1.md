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

Legacy snapshots cannot tell defaults from user choices. Keep all valid stored settings, even those equal to a default, and leave the old keys untouched. The initial browser migration puts both raw strings, the normalized legacy layer, and the explicit overrides into one versioned `simuelectro:config` record. Reading this record again does not migrate or overwrite the backup. The old shortcut reader retains catalog-order fallbacks; migration changes only bindings rejected by the stricter physical-key policy (reserved or duplicates), without dropping other preferences or raw data.

The store requires a deliberate `keep` or `adopt` choice when first applying a validated profile over legacy values. `keep` places those values above the profile, `adopt` stops using them without deleting the backup. New explicit UI overrides survive either choice; clearing one reveals the lower active layer, and disabling the profile is a separate operation. The user-facing controls come later.

Both preference facades read one immutable effective snapshot. Invalid updates leave it unchanged. An unavailable or failed storage write is reported as `memory-only`; the coherent new snapshot is available this session, while the durable value stays unchanged. Corrupt or unknown-version records are not overwritten. Temporary session overrides are not persisted. Source text and draft handling are out of scope here; persist source separately from UI overrides and never rewrite it from the GUI.

## Runtime requirements, not implemented here

`require("cademixo")` is the only permitted module and exposes only read-only `platform` (`"web"` or `"native"`) and `apiVersion` (`1`). Imported source is not executed without explicit permission. A future adapter must reject bytecode, unsafe libraries, host bridges and arbitrary modules; use bounded raw conversion that cannot invoke metamethods; and reject cycles, mixed keys, metatables, unsupported Lua values and non-finite numbers. The DTO validator is not an interpreter sandbox. Interpreter initialization, cancellation, limits, and Web/Rust parity require their own gates.

The [fixture manifest](fixtures/config-v1/cases.json) pairs representative Lua sources and contexts with decoded DTOs and stable outcomes. The current TypeScript tests only check the decoded DTOs; runtime conformance must evaluate those sources in each runtime separately.
