# Rust engine A/B: PR2 circuit

**Result:** identical v1 responses for the tested circuit and inputs. The persistent Rust subprocess loads this circuit more slowly end to end; steady-state simulation is comparable at sub-millisecond scale. This evidence does not justify replacing the default TypeScript engine.

| Measurement (ms, p50 / p95) | TypeScript, in process | Rust, host round trip | Rust, internal execution |
| --- | ---: | ---: | ---: |
| Idle workload: load | 0.339 / 0.470 | 0.862 / 1.012 | 0.412 / 0.442 |
| Idle workload: simulate | 0.205 / 0.332 | 0.223 / 0.272 | 0.183 / 0.199 |
| Energized workload: load | 0.387 / 0.522 | 0.942 / 1.079 | 0.403 / 0.440 |
| Energized workload: simulate | 0.249 / 0.375 | 0.261 / 0.305 | 0.193 / 0.209 |

**Scope:** `app/test_simu/PR2_Rodolfo_Giusti.cad` (113 parsed records, 22 components, 90 connection records, one sheet) is the largest real circuit by record count in the tracked `app/test_simu` corpus. It is not representative of the earlier synthetic 9,577-record sheet. App baseline `d892a1d`; Rust `12e2511`, release build; Apple M4 arm64, macOS 27.2.1, Node 24.22.1, rustc 1.100.1.

Each scenario had 5 warm-up pairs and 60 measured pairs, alternating which engine ran first. Each pair loaded a fresh revision and then simulated it. The Rust host measurement includes JSON request/response transport and validation through the existing adapter; it excludes spawning the already-warm process and parsing the original CAD file. Rust internal execution was separately sampled around `Engine::execute`, after JSON input decode and before output encoding. Do not subtract these independent runs as an exact estimate of IPC overhead.

The full v1 responses matched (JSON object key order ignored, array order preserved), including connectivity as represented by the load snapshot, result data, and unloaded/stale revision controls. With `3:0-1` pressed and changeover `2` at position 1, both engines energized `K1M` without a fault. This does not establish parity beyond the tested fixture and states.

## Edit confirmation is a separate baseline

Production build, TypeScript default, Chrome 158.0.8127.108, same PR2 file: dragging the connected motor (record 29) in the editor's **Actual** cable-handling mode gave **15.05 ms median** and **6.4–15.9 ms range** over 10 measured releases. Start is the `pointerup` handler; finish is the DOM observation that Undo became enabled—not confirmed display presentation. The trace counted three network builds per release and zero during movement. There is no Rust browser A/B here: the production app uses TypeScript, and this one relatively small circuit does not establish the cost for much larger real projects.

## Reproduce

From the repository root, build the existing Rust worktree pinned to `12e2511`, then run the benchmark on the real fixture:

```sh
CARGO_TARGET_DIR=/tmp/cademixo-rust-ab-target cargo build --locked --release \
  --manifest-path "$RUST_CHECKOUT/crates/engine-headless/Cargo.toml"
BIN=/tmp/cademixo-rust-ab-target/release/engine-headless
CAD=app/test_simu/PR2_Rodolfo_Giusti.cad
node app/bench/rust-engine-ab.ts "$BIN" "$CAD" 60
node app/bench/rust-engine-ab.ts "$BIN" "$CAD" 60 \
  '{"pressed":["3:0-1"],"changeovers":{"2":1}}'
```

For the internal Rust timing, build a **disposable copy** of the same Rust revision with a `std::time::Instant` immediately before `engine.execute(&request)` and log elapsed nanoseconds and the command name to stderr immediately after it returns. Use the same release profile; do not time the diagnostic write. Emit the same input sequence with `node app/bench/rust-engine-ab.ts --emit-requests "$CAD" 60` (append the same JSON for the energized scenario). Pipe that NDJSON to the instrumented binary; discard the first five samples per command. Use the unmodified binary for host timings.

For the browser baseline, run the existing `app/e2e/preview-trace.spec.ts` in a disposable copy against a production preview (`PREVIEW_TRACE_URL`, `PREVIEW_TRACE_PROFILE=0`, `PREVIEW_TRACE_MODE=actual`, `PREVIEW_TRACE_RUNS=10`, `PREVIEW_TRACE=1`, and `CHROME_PATH` when needed). Replace only the generated fixture in the test with the PR2 bytes and target record 29; pass the bytes unchanged to the browser. The run used 1440×900, zoom 4.854, and 12 vertical steps of 4 px. Undo restored the start state between samples; the harness requires the drag to change the drawing before timing release.
