/**
 * Captura la referencia del símbolo rotado.
 *
 * El fixture `rotated-pin.cad` es `luz-con-interruptor.cade` con el pulsador
 * girado 90° y un extremo de cable dentro de la caja dibujada pero fuera de la
 * declarada. El original reconoce ese borne; el prototipo Rust todavía no.
 *
 * Regenerar:
 *   node app/test/engine-parity/capture-rotated.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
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
const FIXTURE = join(APP, 'test', 'fixtures', 'rotated-pin.cad');
const OUT = join(HERE, 'rotated-reference.json');

const records = buildProject(parse(readFileSync(FIXTURE, 'latin1'))).records;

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

const load = buildLoadRequest({ records, openRecords: new Set<number>(), projectRevision: 1, requestId: 'load-1' });
steps.push({ name: 'load', request: load, response: await engine.execute(load) });

const simulate = buildSimulateRequest({
  records,
  openRecords: new Set<number>(),
  inputs: emptyInputs(),
  projectRevision: 1,
  requestId: 'sim-idle',
});
steps.push({ name: 'idle', request: simulate, response: await engine.execute(simulate) });

const reference = {
  schema: 'electro-simulador/engine-parity/v1',
  fixture: 'app/test/fixtures/rotated-pin.cad',
  regeneratedBy: 'node app/test/engine-parity/capture-rotated.ts',
  sessions: { main: steps },
};

writeFileSync(OUT, `${JSON.stringify(reference, null, 2)}\n`, 'utf8');
console.log(`referencia escrita: ${OUT}`);
console.log(`  registros del fixture: ${records.length}`);
