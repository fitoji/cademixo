/** Compare a persistent Rust v1 subprocess with the in-process TypeScript engine. */
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { buildLoadRequest, buildSimulateRequest, TypeScriptEngine } from '../src/engine/index.ts';
import type { EngineRequest, EngineResponse, SimInputs } from '../src/engine/index.ts';
import { createRustProcessFactory } from '../src/engine/host/rust-process.ts';
import { parse } from '../src/format/cade.ts';
import { buildProject } from '../src/model/project.ts';

const [binary, fixture, count = '30', inputOverrides = '{}'] = process.argv.slice(2);
assert.ok(binary && fixture, 'Usage: node app/bench/rust-engine-ab.ts <Rust binary or --emit-requests> <.cad fixture> [samples] [JSON simulation inputs]');
const samples = Number(count);
assert.ok(Number.isSafeInteger(samples) && samples > 0);
const warmup = 5;
const project = buildProject(parse(readFileSync(fixture, 'latin1')));
assert.ok(project.records.some((r) => r.kind === 'connection'), 'Expected a wired circuit');
const inputs: SimInputs = {
  pressed: [], protections: {}, changeovers: {}, timers: {}, latched: [], reset: [], initialEnergized: [],
  ...JSON.parse(inputOverrides) as Partial<SimInputs>,
};
const loadAt = (projectRevision: number, requestId: string): EngineRequest => buildLoadRequest({
  records: project.records, openRecords: new Set(), projectRevision, requestId,
});
const sim = (projectRevision: number, requestId: string): EngineRequest => buildSimulateRequest({
  records: project.records, openRecords: new Set(), inputs, projectRevision, requestId,
});

// Emit the same workload for optional isolated profiling of a pinned binary.
if (binary === '--emit-requests') {
  for (let i = 0; i < samples + warmup; i++) {
    writeFileSync(1, JSON.stringify(loadAt(i + 1, `load-${i}`)) + '\n');
    writeFileSync(1, JSON.stringify(sim(i + 1, `simulate-${i}`)) + '\n');
  }
  process.exit(0);
}

const ts = new TypeScriptEngine();
const rs = createRustProcessFactory({ binary: resolve(binary) }).create();
const engines = { ts, rs };
const timings = { ts: { load: [] as number[], simulate: [] as number[] }, rs: { load: [] as number[], simulate: [] as number[] } };
const parity = { load: true, simulate: true, stale: true, unloaded: true };
const differences: Partial<Record<keyof typeof parity, string[]>> = {};
let loadBytes = 0;
let simulateBytes = 0;
let expectedOutcome: unknown = null;

// Compare the v1 JSON value (object key order is immaterial, array order is not).
const wire = (v: EngineResponse): unknown => JSON.parse(JSON.stringify(v));
function mismatchPaths(a: unknown, b: unknown, path = '$', out: string[] = []): string[] {
  if (out.length >= 8 || isDeepStrictEqual(a, b)) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
    if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) out.push(`${path}.length: ${a.length} vs ${b.length}`);
    for (const key of keys) mismatchPaths(left[key], right[key], `${path}.${key}`, out);
  } else {
    out.push(`${path}: ${String(a)} vs ${String(b)}`);
  }
  return out;
}
function compare(op: keyof typeof parity, a: EngineResponse, b: EngineResponse): void {
  const left = wire(a);
  const right = wire(b);
  if (isDeepStrictEqual(left, right)) return;
  parity[op] = false;
  differences[op] ??= mismatchPaths(left, right);
}

const bytesOf = (v: unknown) => Buffer.byteLength(JSON.stringify(v));
const summarize = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return { p50: (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.ceil((sorted.length - 1) / 2)]!) / 2, p95: sorted[Math.ceil(sorted.length * 0.95) - 1]! };
};
try {
  const unloaded = sim(1, 'unloaded');
  compare('unloaded', await ts.execute(unloaded), await rs.execute(unloaded));
  for (let i = 0; i < samples + warmup; i++) {
    const projectRevision = i + 1;
    const load = loadAt(projectRevision, `load-${i}`);
    const simulate = sim(projectRevision, `simulate-${i}`);
    loadBytes = bytesOf(load);
    simulateBytes = bytesOf(simulate);
    const responses = {} as Record<keyof typeof engines, { load: EngineResponse; simulate: EngineResponse }>;
    for (const name of (i % 2 === 0 ? (['ts', 'rs'] as const) : (['rs', 'ts'] as const))) {
      const start = performance.now();
      const loaded = await engines[name].execute(load);
      const loadMs = performance.now() - start;
      assert.equal(loaded.ok, true, `${name}: load failed: ${JSON.stringify(loaded.ok ? '' : loaded.error)}`);
      const simStart = performance.now();
      const simulated = await engines[name].execute(simulate);
      const simMs = performance.now() - simStart;
      assert.equal(simulated.ok, true, `${name}: simulate failed: ${JSON.stringify(simulated.ok ? '' : simulated.error)}`);
      if (i >= warmup) {
        timings[name].load.push(loadMs);
        timings[name].simulate.push(simMs);
      }
      responses[name] = { load: loaded, simulate: simulated };
    }
    compare('load', responses.ts.load, responses.rs.load);
    compare('simulate', responses.ts.simulate, responses.rs.simulate);
    const reference = responses.ts.simulate;
    if (reference.ok && reference.result.op === 'simulate') {
      expectedOutcome = { energized: reference.result.data.energized, fault: reference.result.data.fault };
    }
  }
  const stale = sim(1, 'stale');
  compare('stale', await ts.execute(stale), await rs.execute(stale));
  console.log(JSON.stringify({
    fixture: basename(fixture), records: project.records.length,
    components: project.records.filter((r) => r.kind === 'component').length,
    cables: project.records.filter((r) => r.kind === 'connection').length,
    sheets: project.sheets.length, node: process.version, samples, warmup, requestBytes: { load: loadBytes, simulate: simulateBytes },
    milliseconds: {
      tsInProcess: { load: summarize(timings.ts.load), simulate: summarize(timings.ts.simulate) },
      rustHostRoundTrip: { load: summarize(timings.rs.load), simulate: summarize(timings.rs.simulate) },
    },
    inputs, expectedOutcome, parity, differences,
  }, null, 2));
  if (Object.values(parity).includes(false)) process.exitCode = 1;
} finally {
  assert.equal(await rs.terminate(), true, 'Rust process did not terminate');
}
