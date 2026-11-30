/**
 * Captura la referencia de TypeScript para la paridad del motor headless.
 *
 * Ejecuta el escenario PR1 contra `TypeScriptEngine` —carga, simulación en
 * reposo y un paso energizado, más los controles negativos— y escribe las
 * solicitudes y respuestas exactas del contrato v1 en un JSON determinista.
 * El test de paridad de Rust compara contra ese archivo; no se escriben a mano
 * valores eléctricos esperados.
 *
 * Regenerar:
 *   node app/test/engine-parity/capture-pr1.ts
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from '../../src/format/cade.ts';
import { buildProject } from '../../src/model/project.ts';
import {
  TypeScriptEngine,
  buildLoadRequest,
  buildSimulateRequest,
  type EngineRequest,
  type EngineResponse,
  type SimInputs,
} from '../../src/engine/index.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..', '..');
const FIXTURE = join(APP, 'test_simu', 'PR1_Rodolfo_Giusti_03.cad');
const OUT = join(HERE, 'pr1-reference.json');

const project = buildProject(parse(readFileSync(FIXTURE, 'latin1')));
const records = project.records;

const emptyInputs = (): SimInputs => ({
  pressed: [],
  protections: {},
  changeovers: {},
  timers: {},
  latched: [],
  reset: [],
  initialEnergized: [],
});

const protectionIds = records
  .filter((r) => r.kind === 'component' && (r.code === 6002 || r.code === 6009))
  .map((r) => r.id);

// Mismo criterio que `engine-contract.test.ts`: el automático y el disyuntor
// quedan cerrados, el resto de las protecciones abiertas.
const automator = records.find((r) => r.code === 6002)!;
const breaker = records.find((r) => r.code === 6009)!;
const openEnergized = new Set<number>(protectionIds.filter((id) => id !== automator.id && id !== breaker.id));
const GRUPO_Q1 = String(records.find((r) => r.code === 8018)!.id);

type Step = { name: string; request: EngineRequest; response: EngineResponse };

async function session(steps: Array<{ name: string; request: EngineRequest }>): Promise<Step[]> {
  const engine = new TypeScriptEngine();
  const out: Step[] = [];
  for (const step of steps) {
    out.push({ name: step.name, request: step.request, response: await engine.execute(step.request) });
  }
  return out;
}

const main = await session([
  {
    name: 'load',
    request: buildLoadRequest({
      records,
      openRecords: new Set<number>(protectionIds),
      projectRevision: 1,
      requestId: 'load-1',
    }),
  },
  {
    name: 'idle',
    request: buildSimulateRequest({
      records,
      openRecords: new Set<number>(protectionIds),
      inputs: emptyInputs(),
      projectRevision: 1,
      requestId: 'sim-idle',
    }),
  },
  // El motor simula con las protecciones abiertas que recibió en el `load`:
  // el escenario energizado recarga la revisión con el automático y el
  // disyuntor cerrados, igual que `runStep` en el test de contrato.
  {
    name: 'load-energized',
    request: buildLoadRequest({
      records,
      openRecords: openEnergized,
      projectRevision: 1,
      requestId: 'load-1-closed',
    }),
  },
  {
    name: 'energized',
    request: buildSimulateRequest({
      records,
      openRecords: openEnergized,
      inputs: { ...emptyInputs(), changeovers: { [GRUPO_Q1]: 1 } },
      projectRevision: 1,
      requestId: 'sim-energized',
    }),
  },
  {
    name: 'load-revision-7',
    request: buildLoadRequest({
      records,
      openRecords: new Set<number>(protectionIds),
      projectRevision: 7,
      requestId: 'load-7',
    }),
  },
  {
    name: 'stale',
    request: buildSimulateRequest({
      records,
      openRecords: new Set<number>(protectionIds),
      inputs: emptyInputs(),
      projectRevision: 6,
      requestId: 'sim-stale',
    }),
  },
]);

const withoutLoad = await session([
  {
    name: 'not-loaded',
    request: buildSimulateRequest({
      records,
      openRecords: new Set<number>(),
      inputs: emptyInputs(),
      projectRevision: 1,
      requestId: 'sim-without-load',
    }),
  },
]);

const reference = {
  schema: 'electro-simulador/engine-parity/v1',
  fixture: 'app/test_simu/PR1_Rodolfo_Giusti_03.cad',
  regeneratedBy: 'node app/test/engine-parity/capture-pr1.ts',
  sessions: { main, withoutLoad },
};

mkdirSync(HERE, { recursive: true });
writeFileSync(OUT, `${JSON.stringify(reference, null, 2)}\n`, 'utf8');

const ok = [...main, ...withoutLoad].filter((s) => s.response.ok).length;
console.log(`referencia escrita: ${OUT}`);
console.log(`  ${main.length + withoutLoad.length} pasos, ${ok} con respuesta ok`);
console.log(`  registros del fixture: ${records.length}`);
