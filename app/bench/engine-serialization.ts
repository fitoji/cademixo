/**
 * Benchmark de serialización del contrato del motor (F4 del plan frontera
 * React ↔ motor Rust).
 *
 * Mide el costo de serializar/deserializar las respuestas del contrato sobre
 * circuitos representativos (el PR1 real y hojas cableadas generadas a escala).
 *
 * Qué mide: costo de JSON en el adaptador de contrato.
 * Qué NO mide: latencia de simulación, IPC real ni worker; eso es lo que el
 * benchmark debe decidir en F4.
 *
 * Uso:
 *   node --expose-gc bench/engine-serialization.ts
 *   node --expose-gc bench/engine-serialization.ts --json
 *   node --expose-gc bench/engine-serialization.ts --blocks=1,4,8,16
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../src/format/cade.ts';
import { buildProject } from '../src/model/project.ts';
import { wiredSheetText } from './wired-sheet.ts';
import { buildSimulateRequest } from '../src/engine/facade.ts';
import { TypeScriptEngine } from '../src/engine/runtime.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PR1 = buildProject(
  parse(readFileSync(join(HERE, '..', 'test_simu', 'PR1_Rodolfo_Giusti_03.cad'), 'latin1')),
);

const JSON_OUT = process.argv.includes('--json');
const blocksArg = process.argv.find((a) => a.startsWith('--blocks='));
const blocks = blocksArg ? blocksArg.slice('--blocks='.length).split(',').map(Number) : [1, 4, 8, 16];

function bytesOf(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value));
}

async function responseBytes(label: string, response: unknown): Promise<{ label: string; bytes: number; ms: number }> {
  const bytes = bytesOf(response);
  const runs = 25;
  let maxMs = 0;
  for (let i = 0; i < runs; i++) {
    const start = process.hrtime.bigint();
    const parsed = JSON.parse(JSON.stringify(response));
    const end = process.hrtime.bigint();
    if (JSON.stringify(parsed) !== JSON.stringify(response)) {
      throw new Error(`round-trip JSON distinto en ${label}`);
    }
    maxMs = Math.max(maxMs, Number(end - start) / 1e6);
  }
  return { label, bytes, ms: Math.round(maxMs * 100) / 100 };
}

const engine = new TypeScriptEngine();
const emptyInputs = {
  pressed: [] as string[],
  protections: {},
  changeovers: {},
  timers: {},
  latched: [] as string[],
  reset: [] as string[],
  initialEnergized: [] as string[],
};

const results: Array<{ label: string; bytes: number; ms: number }> = [];
for (const blockCount of blocks) {
  const sheet = wiredSheetText(blockCount);
  const project = buildProject(parse(sheet.text));
  const simulated = await engine.execute(
    buildSimulateRequest({
      records: project.records,
      openRecords: new Set<number>(),
      inputs: { ...emptyInputs },
      projectRevision: blockCount,
      requestId: `bench-sim-${blockCount}`,
    }),
  );
  results.push(await responseBytes(`wired-${blockCount}`, { ...simulated, requestId: `bench-sim-${blockCount}` }));
}

const pr1Simulated = await engine.execute(
  buildSimulateRequest({
    records: PR1.records,
    openRecords: new Set<number>(),
    inputs: { ...emptyInputs, pressed: [] },
    projectRevision: 1,
    requestId: 'bench-pr1-sim',
  }),
);
results.push(await responseBytes('pr1', { ...pr1Simulated, requestId: 'bench-pr1-sim' }));

if (JSON_OUT) {
  console.log(JSON.stringify(results, null, 2));
} else {
  for (const r of results) {
    console.log(`${r.label}: ~${r.bytes} bytes / max ${r.ms}ms`);
  }
}
