# Plan 009: Recover stalled executors and add an opt-in Rust adapter

**Status:** DONE (2026-12-01) · **Priority:** P1 · **Effort:** M · **Risk:** High (executor lifecycle and subprocess boundary) · **App baseline:** `eb13d22` (Plan 008)

Make a stalled executor recoverable without accepting its late replies or reusing its state. Prove the recovery without Rust first, then connect the headless Rust engine through an explicit opt-in. The existing React/SVG App and in-process TypeScript default stay in place. No changes to wire v1.

## Preflight

- Start from an authorized base containing Plan 008, including `9f5e8cf` (document replacement invalidates pending simulation when enqueued). Confirm current `SimulationSession` owns one execute-only instance and serializes dispatches. Do not mix in the unrelated wire gesture commit or local Plan 007 notes when delivering an isolated slice.
- Cut 1 needs only Plan 008. Cuts 2–3 also need an authorized, pinned Rust artifact from Plan 007. The observed headless reference is `rust-headless-parity` at `12e2511`; verify the exact source SHA and run its parity tests before using it. Branch availability is not approval to merge it.
- Use Node `>=24.22.1`. Record baseline session, contract, network reuse, fake App and fault test results. Do not fix unrelated baseline failures in this plan.

## Cut 1 — Recover with a managed fake; no Rust or App changes

Add a narrow managed-executor capability alongside the existing execute-only path: a factory that creates a fresh handle, `execute`, and `terminate` with a completion signal that means the executor has actually stopped. Use a unique opaque identity per handle. A stop request being acknowledged or a signal being sent is not confirmation of exit. Don't attach a pretend kill to the in-process TypeScript path.

### Lifecycle rules

1. Start a bounded deadline when a command is dispatched, not when it enters the serial queue. Inject time in tests. Report a timeout as a local transport failure, never an electrical fault, missing supply, or a new wire error. Settle the caller once, without waiting for termination.
2. Before exposing the failure or handing off the queue, retire the handle and invalidate its loaded snapshot and retained result. Request termination immediately and at most once per handle; observe its completion separately. A synchronous throw or rejected termination must not strand the queue or make a retired handle reusable.
3. Check handle identity as well as run epoch and the existing request correlation before applying a reply, successful or failed. Check identity at the point of acceptance: late completion must not populate the load cache, advance retained state, or settle another request. A queued command must not dispatch to a retired handle.
4. While termination is unconfirmed, an explicit `load` fails promptly without spawning or dispatching. Only independently enforced isolation of shared external state could relax this rule; **do not implement that exception in this plan**. Once exit is confirmed, the next explicit `load` creates a fresh handle, uses the current document and protections, and must succeed before any `simulate` can dispatch. Keep request IDs and revisions distinct across instances; never replay a timed-out command or resume simulation automatically.
5. Clear deadlines on settlement. Preserve existing Stop and document-replacement behavior. Keep the legacy execute-only path and default TypeScript behavior unchanged in this cut. Do not add a generic retry framework or change request/response DTOs.

### Acceptance

- Use deferred replies, deferred termination and controlled time; no elapsed-time sleeps. Prove a never-settling command returns a timeout and queued work settles rather than hanging. Cover a queued load, `simulate` before a fresh load, and a distinct successful replacement `load` → `simulate`.
- Prove termination is requested once, no replacement starts before exit confirmation, and rejected or never-settling termination fails closed. Release an old successful reply and an old error after retirement; neither may affect the replacement. Include a focused case that exercises the identity check independently of an epoch mismatch.
- Keep the existing Stop and document-replacement tests green. Run the focused recovery tests and existing v1 contract tests before proceeding.

## Cut 2 — Adapt the real Rust process outside the browser

- In a host-side adapter, start one explicitly configured, trusted binary without shell interpolation. Keep one process alive across `load` and `simulate`; send one v1 JSON request per line, read one v1 JSON response per line, and keep stderr separate. No process APIs or binary path selection in browser code. Do not expose a general command runner or add a production service.
- Normalize startup failure, invalid output, unexpected exit and broken pipes as local transport failures. Track actual process exit and clean up streams and pending requests. `terminate` must not report success merely because a signal was sent; use a bounded shutdown policy with escalation or remain fenced. An unexpected exit must not leave the old instance available for the next command.
- Prove framing and exit/termination using a controlled subprocess fixture, including a stalled command and confirmed exit before fresh spawn. Then run the identical supported v1 fixture sequences against the pinned Rust binary and `TypeScriptEngine`; compare response envelopes and values, including negative controls. Check the baseline Rust parity suite first rather than changing the solver to accommodate a mismatch. Do not claim general parity.

**Gate:** real subprocess recovery is demonstrated, v1 stays unchanged, and the adapter has no browser dependency. No App default change.

## Cut 3 — Prove opt-in from the actual App

- Plug the adapter into the existing App flow through an explicit development/test host binding. No silent fallback when Rust is selected; an error must not look like “no supply.” TypeScript remains the default with its existing network reuse. If no bounded host binding is authorized or available, stop after Cut 2 and report the blocker; do not choose a desktop shell, expose a public endpoint, or bundle a new transport to bypass the gate.
- With the real binary, start the App, render an accepted step for a supported fixture, and stop. Record host-side calls so the test cannot pass via a hidden TypeScript fallback. In the managed test path, also prove a timeout does not reactivate the old run and an explicit new start reloads before simulating. Assert the default App path independently, including fault behavior.

**Gate:** the actual App works in both explicitly selected modes; the managed Rust path cannot restart on its own or reuse a retired process.

## Checks and delivery

```sh
pnpm --filter electro-simulador exec node --test test/engine-contract.test.ts test/simulation-session.test.ts test/circuit-network-reuse.test.ts
pnpm --filter electro-simulador exec tsc --noEmit
pnpm --filter electro-simulador test
pnpm --filter electro-simulador exec playwright test e2e/app-engine-fake.spec.ts e2e/simulation-fault.spec.ts
cargo test --manifest-path crates/engine-headless/Cargo.toml --test parity
```

Run the new focused recovery, subprocess and App opt-in tests explicitly as each lands. Run the Cargo command in the pinned Rust checkout for Cuts 2–3. Record commands, exact results, fixture and binary SHAs, default behavior, and the rollback boundary per cut. Keep tests with the behavior they verify, report review-budget overage, and validate the content-bound receipt at delivery gates. No commit, push or PR without authorization.

**Non-goals:** renderer or native UI selection, packaging, automatic fallback/retry, broader Rust parity, new wire fields, and unrelated Plan 008 follow-ups.

## Result (2026-12-01)

Delivered as separate reviewable units, each with its tests; TypeScript remains the default and no wire field changed.

| Cut | Commit | Content |
|---|---|---|
| 1 | `04faaba` | Managed executor recovery: per-dispatch deadline, retirement with confirmed termination, fail-fast while unconfirmed, identity/epoch fences and late-reply discard. Tests use deferred promises and a manual clock. Approved receipt `review-9c885b7d7ff1fe04` (burned). |
| 2a | `35c7034` | Host adapter `engine/host/rust-process.ts`: explicit binary without a shell, v1 lines with stderr separate, startup failure as transport failure, unexpected exit retired immediately, terminate confirms real exit with bounded SIGKILL escalation. Controlled-subprocess tests. Size exception approved (491). Approved receipt `review-8791236153503d8a` (burned). |
| 2b | `6b16da1` | Pinned-binary parity test: PR1 (load, idle, energized), short-circuit and rotated fixtures plus `stale_revision`/`engine_not_loaded`, compared against TypeScript through the adapter. Env-gated by `ENGINE_HEADLESS_BIN`, 5/5 with 0 skips. |
| — | `1efe0b9` | Forward fix: the rotated parity fixture moved out of `test/fixtures` (corpus scan requires identity orientation); content unchanged. |
| 2c | `2c098dd` | Transport defenses: strict `requestId` correlation and `maxLineBytes` cap (also without a newline); a protocol violation fails the command as transport and retires the process through the observed exit path. |
| — | `e90e395` | `origin/main` merged without rebase. |
| 3 | `64eebde` | Playwright-only opt-in: the Node runner starts the pinned binary and bridges it to the App's dev managed injection through `page.exposeBinding`, restricted to the app frame. Transport failure stops the run without auto-resume; the next explicit start loads before simulating. TypeScript stays the default; a selected Rust failure does not fall back. |

### Pinned artifact

- Source: branch `rust-headless-parity` at `12e2511a019ef5e5364048368af201203a5b99f5`.
- Crate `crates/engine-headless`: `cargo test --test parity` → 3/3.
- Release binary sha256 `b840d5af1fcc3a798dbc827975d23576b202e04bec3b5a95f6867f44c6a6aff3` (built in a checkout outside this repository).

### Verification

- Engine/session/adapter focused suites green (contract, session, recovery, network reuse, adapter).
- Full app suite green except the timing-sensitive performance tests that are flaky under full-suite load and pass isolated.
- Rust parity against TypeScript: 5/5 with `ENGINE_HEADLESS_BIN` set, no skips.
- App opt-in: 4/4 with the pinned binary (real start/step/stop, default TypeScript, selected-Rust failure without fallback, timeout without auto-resume and next start loading first).

### Notes and limits

- Not delivered: broader Rust parity, stderr diagnostics, general retry, renderer/packaging choices, new wire fields.
- Rollback boundary: each cut is a separate commit; cuts 2b/2c/3 build on 2a, and cut 3 can be reverted without touching the TypeScript default.
