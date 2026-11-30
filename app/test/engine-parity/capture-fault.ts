/**
 * Captura la referencia de un fallo real (corto por cruce de cableado).
 *
 * El PR1 no llega a un fallo: esta segunda referencia ejercita `culprit` y
 * `shortNode`, que son los campos que el caso en reposo nunca llena.
 *
 * Regenerar:
 *   node app/test/engine-parity/capture-fault.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from '../../src/format/cade.ts';
import { buildProject } from '../../src/model/project.ts';
import { circuitFrom } from '../../src/sim/circuit.ts';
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
const FIXTURE = join(APP, 'test', 'fixtures', 'short-cross-test.cad');
const OUT = join(HERE, 'fault-reference.json');

const records = buildProject(parse(readFileSync(FIXTURE, 'latin1'))).records;

// Los pulsadores NA del dibujo son los que cierran el cruce: el mismo criterio
// que `faults.test.ts` usa para `short-test.cad`.
const built = circuitFrom(records);
if (built === null) throw new Error('el fixture debe armar circuito');
const pressed = built.circuit.devices.filter((device) => device.kind === 'buttonNO').map((device) => device.id);

const emptyInputs = (): SimInputs => ({
  pressed: [],
  protections: {},
  changeovers: {},
  timers: {},
  latched: [],
  reset: [],
  initialEnergized: [],
});

const engine = new TypeScriptEngine();
const steps: { name: string; request: EngineRequest; response: EngineResponse }[] = [];

const load = buildLoadRequest({
  records,
  openRecords: new Set<number>(),
  projectRevision: 1,
  requestId: 'load-1',
});
steps.push({ name: 'load', request: load, response: await engine.execute(load) });

const simulate = buildSimulateRequest({
  records,
  openRecords: new Set<number>(),
  inputs: { ...emptyInputs(), pressed },
  projectRevision: 1,
  requestId: 'sim-fault',
});
steps.push({ name: 'fault', request: simulate, response: await engine.execute(simulate) });

const reference = {
  schema: 'electro-simulador/engine-parity/v1',
  fixture: 'app/test/fixtures/short-cross-test.cad',
  pressed,
  regeneratedBy: 'node app/test/engine-parity/capture-fault.ts',
  sessions: { main: steps },
};

writeFileSync(OUT, `${JSON.stringify(reference, null, 2)}\n`, 'utf8');
console.log(`referencia escrita: ${OUT}`);
console.log(`  pulsadores: ${pressed.join(', ')}`);
console.log(`  registros del fixture: ${records.length}`);
