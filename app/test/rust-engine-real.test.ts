/**
 * Paridad v1 completa contra el binario Rust fijado (Plan 009, corte 2b).
 *
 * Corre sólo con `ENGINE_HEADLESS_BIN` apuntando al binario pinneado; sin esa
 * variable se saltea para no atar la suite a un artefacto de compilación.
 *
 * Escenarios del PR1: load, paso en reposo y paso energizado (conmutador 2 en
 * 1). Controles negativos: `stale_revision` y `engine_not_loaded`. Cada
 * respuesta completa (envelope y valores) se compara contra TypeScript.
 * Además prueba que una salida inesperada del proceso real retira el handle.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import process from 'node:process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../src/format/cade.ts';
import { buildProject } from '../src/model/project.ts';
import {
  SimulationSession,
  TypeScriptEngine,
  buildLoadRequest,
  buildSimulateRequest,
  circuitFrom,
  type EngineRequest,
  type EngineResponse,
  type ManagedHandle,
  type SimInputs,
} from '../src/engine/index.ts';
import { createRustProcessFactory } from '../src/engine/host/rust-process.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PR1 = buildProject(
  parse(readFileSync(join(HERE, '..', 'test_simu', 'PR1_Rodolfo_Giusti_03.cad'), 'latin1')),
);

const binary = process.env.ENGINE_HEADLESS_BIN;
const enabled = typeof binary === 'string' && binary.length > 0 && existsSync(binary);
const skip = enabled ? false : 'ENGINE_HEADLESS_BIN no está configurado';

const openProtections = (): Set<number> => new Set<number>([32, 63]);

const emptyInputs = (): SimInputs => ({
  pressed: [],
  protections: {},
  changeovers: {},
  timers: {},
  latched: [],
  reset: [],
  initialEnergized: [],
});

/** Normaliza al wire JSON: `undefined` desaparece y el orden de claves no cuenta. */
const wire = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

async function runSteps(
  engine: { execute(request: EngineRequest): Promise<EngineResponse> },
  steps: EngineRequest[],
): Promise<EngineResponse[]> {
  const responses: EngineResponse[] = [];
  for (const step of steps) responses.push(await engine.execute(step));
  return responses;
}

test('los tres escenarios y los controles negativos coinciden con TypeScript', { skip }, async () => {
  const rust = createRustProcessFactory({ binary: binary! }).create();
  const typescript = new TypeScriptEngine();
  const steps: EngineRequest[] = [
    buildLoadRequest({
      records: PR1.records,
      openRecords: openProtections(),
      projectRevision: 1,
      requestId: 'load-1',
    }),
    buildSimulateRequest({
      records: PR1.records,
      openRecords: openProtections(),
      inputs: emptyInputs(),
      projectRevision: 1,
      requestId: 'sim-idle',
    }),
    buildLoadRequest({
      records: PR1.records,
      openRecords: new Set<number>(),
      projectRevision: 1,
      requestId: 'load-1-closed',
    }),
    buildSimulateRequest({
      records: PR1.records,
      openRecords: new Set<number>(),
      inputs: { ...emptyInputs(), changeovers: { '2': 1 } },
      projectRevision: 1,
      requestId: 'sim-energized',
    }),
    buildLoadRequest({
      records: PR1.records,
      openRecords: openProtections(),
      projectRevision: 7,
      requestId: 'load-7',
    }),
    buildSimulateRequest({
      records: PR1.records,
      openRecords: openProtections(),
      inputs: emptyInputs(),
      projectRevision: 6,
      requestId: 'sim-stale',
    }),
  ];

  const rustResponses = await runSteps(rust, steps);
  const typescriptResponses = await runSteps(typescript, steps);
  assert.equal(rustResponses.length, steps.length);
  for (let index = 0; index < steps.length; index += 1) {
    assert.deepEqual(
      wire(rustResponses[index]),
      wire(typescriptResponses[index]),
      `la respuesta de ${steps[index]!.requestId} coincide con TypeScript`,
    );
  }

  // Discriminadores: el paso energizado no puede pasar por el de reposo.
  const idle = rustResponses[1]!;
  assert.equal(idle.ok, true);
  if (idle.ok && idle.result.op === 'simulate') {
    assert.equal(idle.result.data.loads.length, 0);
  }
  const energized = rustResponses[3]!;
  assert.equal(energized.ok, true);
  if (energized.ok && energized.result.op === 'simulate') {
    assert.equal(energized.result.data.loads.length, 1, 'el conmutador energiza una carga');
    assert.ok(energized.result.data.flow.reversed.length > 0, 'hay tramos con corriente invertida');
  }
  const stale = rustResponses[5]!;
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.error.code, 'stale_revision');

  await rust.terminate();
});

test('sin load previo, Rust y TypeScript devuelven engine_not_loaded', { skip }, async () => {
  const rust = createRustProcessFactory({ binary: binary! }).create();
  const typescript = new TypeScriptEngine();
  const request = buildSimulateRequest({
    records: PR1.records,
    openRecords: openProtections(),
    inputs: emptyInputs(),
    projectRevision: 1,
    requestId: 'sim-without-load',
  });

  const [rustResponse] = await runSteps(rust, [request]);
  const [typescriptResponse] = await runSteps(typescript, [request]);

  assert.deepEqual(wire(rustResponse), wire(typescriptResponse));
  assert.equal(rustResponse!.ok, false);
  if (!rustResponse!.ok) assert.equal(rustResponse!.error.code, 'engine_not_loaded');

  await rust.terminate();
});

test('el cortocircuito del fixture de cruce coincide con TypeScript', { skip }, async () => {
  const records = buildProject(
    parse(readFileSync(join(HERE, 'fixtures', 'short-cross-test.cad'), 'latin1')),
  ).records;
  const built = circuitFrom(records);
  assert.ok(built, 'el fixture de cruce arma circuito');
  const pressed = built.circuit.devices.filter((device) => device.kind === 'buttonNO').map((device) => device.id);
  assert.ok(pressed.length > 0, 'el fixture tiene pulsadores NA');

  const rust = createRustProcessFactory({ binary: binary! }).create();
  const typescript = new TypeScriptEngine();
  const steps: EngineRequest[] = [
    buildLoadRequest({ records, openRecords: new Set<number>(), projectRevision: 1, requestId: 'load-1' }),
    buildSimulateRequest({
      records,
      openRecords: new Set<number>(),
      inputs: { ...emptyInputs(), pressed },
      projectRevision: 1,
      requestId: 'sim-fault',
    }),
  ];

  const rustResponses = await runSteps(rust, steps);
  const typescriptResponses = await runSteps(typescript, steps);
  for (let index = 0; index < steps.length; index += 1) {
    assert.deepEqual(wire(rustResponses[index]), wire(typescriptResponses[index]), `paso ${steps[index]!.requestId}`);
  }

  const fault = rustResponses[1]!;
  assert.equal(fault.ok, true);
  if (fault.ok && fault.result.op === 'simulate') {
    assert.equal(fault.result.data.fault?.kind, 'short');
    assert.ok(fault.result.data.fault?.culprit, 'el corto identifica el culpable');
    assert.ok(fault.result.data.fault?.shortNode, 'el corto identifica el nodo');
  }

  await rust.terminate();
});

test('el símbolo girado del fixture de paridad coincide con TypeScript', { skip }, async () => {
  const records = buildProject(parse(readFileSync(join(HERE, '..', 'test-support', 'rotated-pin.cad'), 'latin1'))).records;

  const rust = createRustProcessFactory({ binary: binary! }).create();
  const typescript = new TypeScriptEngine();
  const steps: EngineRequest[] = [
    buildLoadRequest({ records, openRecords: new Set<number>(), projectRevision: 1, requestId: 'load-1' }),
    buildSimulateRequest({
      records,
      openRecords: new Set<number>(),
      inputs: emptyInputs(),
      projectRevision: 1,
      requestId: 'sim-idle',
    }),
  ];

  const rustResponses = await runSteps(rust, steps);
  const typescriptResponses = await runSteps(typescript, steps);
  for (let index = 0; index < steps.length; index += 1) {
    assert.deepEqual(wire(rustResponses[index]), wire(typescriptResponses[index]), `paso ${steps[index]!.requestId}`);
  }

  const load = rustResponses[0]!;
  assert.equal(load.ok, true);
  if (load.ok && load.result.op === 'load') {
    assert.equal(load.result.data.devices.length, 2, 'reconoce los dos aparatos del fixture girado');
  }

  await rust.terminate();
});

test('una salida inesperada del proceso real retira el handle sin esperar timeout', { skip }, async () => {
  const handles: Array<ManagedHandle & { pid?: number }> = [];
  const base = createRustProcessFactory({ binary: binary! });
  const factory = {
    create: () => {
      const handle = base.create() as ManagedHandle & { pid?: number };
      handles.push(handle);
      return handle;
    },
  };
  const session = new SimulationSession({ managed: factory, timeoutMs: 60_000 });

  const first = await session.load({ records: PR1.records, openRecords: openProtections() });
  assert.equal(first.ok, true);
  assert.ok(handles[0]!.pid, 'el proceso real tiene pid');

  process.kill(handles[0]!.pid, 'SIGKILL');
  await handles[0]!.exit;
  assert.equal(session.loadedRevision, null, 'se retiró sin vencer el deadline');

  const second = await session.load({ records: PR1.records, openRecords: openProtections() });
  assert.equal(second.ok, true);
  assert.equal(handles.length, 2, 'arrancó un proceso nuevo tras la salida confirmada');
  await handles[1]!.terminate();
});
