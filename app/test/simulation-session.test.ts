import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../src/format/cade.ts';
import { buildProject } from '../src/model/project.ts';
import {
  SimulationSession,
  TypeScriptEngine,
  type CircuitSnapshot,
  type Engine,
  type EngineRequest,
  type EngineResponse,
  type SimInputs,
  type SimulationResult,
} from '../src/engine/index.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PR1 = buildProject(
  parse(readFileSync(join(HERE, '..', 'test_simu', 'PR1_Rodolfo_Giusti_03.cad'), 'latin1')),
);

const protectionIds = PR1.records
  .filter((r) => r.kind === 'component' && (r.code === 6002 || r.code === 6009))
  .map((r) => r.id);

const openRecords = (): Set<number> => new Set<number>(protectionIds);

const emptyInputs = (): SimInputs => ({
  pressed: [],
  protections: {},
  changeovers: {},
  timers: {},
  latched: [],
  reset: [],
  initialEnergized: [],
});

const emptyResult = (): SimulationResult => ({
  energized: [],
  closed: [],
  loads: [],
  iterations: 0,
  stable: true,
  oscillating: null,
  fault: null,
  motorDirections: [],
  flow: { carrying: [], reversed: [] },
});

const snapshot = (): CircuitSnapshot => ({ devices: [], supply: [0, 1] });

/** Espera a que la cadena de microtareas de la sesión entregue el comando al executor. */
const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

interface Gate {
  promise: Promise<EngineResponse>;
  resolve: (response: EngineResponse) => void;
  reject: (reason: unknown) => void;
}

function createGate(): Gate {
  let resolve!: (response: EngineResponse) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<EngineResponse>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Executor fake que sólo implementa el puerto usado por la sesión: `execute`. */
class FakeExecutor {
  readonly calls: EngineRequest[] = [];
  readonly gates: Gate[] = [];

  async execute(request: EngineRequest): Promise<EngineResponse> {
    this.calls.push(request);
    const gate = this.gates.shift();
    assert.ok(gate, `Unexpected ${request.command.op} request`);
    return gate.promise;
  }
}

test('la sesión ejecuta load → simulate en orden y responde ok', async () => {
  const executor = new FakeExecutor();
  const session = new SimulationSession({ executor });

  const loadGate = createGate();
  executor.gates.push(loadGate);
  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  const loadRequest = executor.calls[0]!;
  assert.equal(loadRequest.command.op, 'load');
  assert.equal(loadRequest.projectRevision, 1);
  loadGate.resolve({ ...loadRequest, ok: true, result: { op: 'load', data: snapshot() } });
  const loadOutcome = await loadPromise;
  assert.equal(loadOutcome.ok, true);
  assert.equal(session.loadedRevision, 1);

  const simGate = createGate();
  executor.gates.push(simGate);
  const simPromise = session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  await flush();
  const simRequest = executor.calls[1]!;
  assert.equal(simRequest.command.op, 'simulate');
  assert.equal(simRequest.projectRevision, 1);
  simGate.resolve({ ...simRequest, ok: true, result: { op: 'simulate', data: emptyResult() } });
  const simOutcome = await simPromise;
  assert.equal(simOutcome.ok, true);
});

test('la sesión serializa load y simulate aunque se lancen juntos', async () => {
  const executor = new FakeExecutor();
  const session = new SimulationSession({ executor });
  const loadGate = createGate();
  const simGate = createGate();
  executor.gates.push(loadGate, simGate);
  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  const simPromise = session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  await flush();
  assert.deepEqual(executor.calls.map((request) => request.command.op), ['load']);
  const loadRequest = executor.calls[0]!;
  loadGate.resolve({ ...loadRequest, ok: true, result: { op: 'load', data: snapshot() } });
  const loadOutcome = await loadPromise;
  assert.equal(loadOutcome.ok, true);
  await flush();
  assert.deepEqual(executor.calls.map((request) => request.command.op), ['load', 'simulate']);
  const simRequest = executor.calls[1]!;
  simGate.resolve({ ...simRequest, ok: true, result: { op: 'simulate', data: emptyResult() } });
  const simOutcome = await simPromise;
  assert.equal(simOutcome.ok, true);
});

test('la sesión no permite un simulate antes de un load exitoso', async () => {
  const executor = new FakeExecutor();
  const session = new SimulationSession({ executor });
  const outcome = await session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  assert.equal(outcome.ok, false);
  if (!outcome.ok) assert.equal(outcome.error?.code, 'engine_not_loaded');
  assert.equal(executor.calls.length, 0);
});

test('una respuesta tardía tras un paro no reactiva la simulación detenida', async () => {
  const executor = new FakeExecutor();
  const session = new SimulationSession({ executor });
  const loadGate = createGate();
  executor.gates.push(loadGate);
  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  const loadRequest = executor.calls[0]!;
  loadGate.resolve({ ...loadRequest, ok: true, result: { op: 'load', data: snapshot() } });
  const loadOutcome = await loadPromise;
  assert.equal(loadOutcome.ok, true);

  const simGate = createGate();
  executor.gates.push(simGate);
  const simPromise = session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  await flush();
  const simRequest = executor.calls[1]!;
  session.stop();
  simGate.resolve({ ...simRequest, ok: true, result: { op: 'simulate', data: emptyResult() } });
  const simOutcome = await simPromise;
  assert.equal(simOutcome.ok, false);
  assert.equal(session.loadedRevision, null);

  const afterStop = await session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  assert.equal(afterStop.ok, false);
  assert.equal(executor.calls.length, 2);
});

test('un cambio de documento invalida el simulate en vuelo aunque la carga todavía no salió de la cola', async () => {
  const executor = new FakeExecutor();
  const session = new SimulationSession({ executor });
  const changedRecords = PR1.records.map((record) => ({ ...record, designator: `${record.designator}-edit` }));

  const loadGate = createGate();
  executor.gates.push(loadGate);
  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  const loadRequest = executor.calls[0]!;
  loadGate.resolve({ ...loadRequest, ok: true, result: { op: 'load', data: snapshot() } });
  const loadOutcome = await loadPromise;
  assert.equal(loadOutcome.ok, true);

  // Simulate en vuelo: la respuesta queda retenida.
  const simGate = createGate();
  executor.gates.push(simGate);
  const simPromise = session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  await flush();
  const simRequest = executor.calls[1]!;

  // Cambio de documento: la carga queda ENCOLADA detrás del simulate en vuelo.
  const reloadGate = createGate();
  executor.gates.push(reloadGate);
  const reloadPromise = session.load({ records: changedRecords, openRecords: openRecords() });
  assert.equal(executor.calls.length, 2, 'la carga nueva todavía no salió de la cola');

  // La respuesta VIEJA llega antes de que arranque el load nuevo.
  simGate.resolve({ ...simRequest, ok: true, result: { op: 'simulate', data: emptyResult() } });
  const simOutcome = await simPromise;
  assert.equal(simOutcome.ok, false, 'la generación se invalida al encolar, no recién al despachar');
  assert.equal(session.lastAcceptedResult, null);

  // Recién ahora corre la carga nueva y queda como revisión activa.
  await flush();
  const reloadRequest = executor.calls[2]!;
  assert.equal(reloadRequest.command.op, 'load');
  reloadGate.resolve({ ...reloadRequest, ok: true, result: { op: 'load', data: snapshot() } });
  const reloadOutcome = await reloadPromise;
  assert.equal(reloadOutcome.ok, true);
  assert.equal(session.loadedRevision, reloadOutcome.ok ? reloadOutcome.revision : null);
});

test('una carga posterior invalida la corrida anterior y no reusa el circuito viejo', async () => {
  const executor = new FakeExecutor();
  const session = new SimulationSession({ executor });
  const changedRecords = PR1.records.map((record) => ({ ...record, designator: `${record.designator}-edit` }));

  const firstGate = createGate();
  executor.gates.push(firstGate);
  const firstPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  const firstRequest = executor.calls[0]!;
  firstGate.resolve({ ...firstRequest, ok: true, result: { op: 'load', data: snapshot() } });
  const firstOutcome = await firstPromise;
  assert.equal(firstOutcome.ok, true);

  const secondGate = createGate();
  executor.gates.push(secondGate);
  const secondPromise = session.load({ records: changedRecords, openRecords: openRecords() });
  await flush();
  const secondRequest = executor.calls[1]!;
  assert.equal(secondRequest.projectRevision, 2);
  secondGate.resolve({ ...secondRequest, ok: true, result: { op: 'load', data: snapshot() } });
  const secondOutcome = await secondPromise;
  assert.equal(secondOutcome.ok, true);
  assert.equal(session.loadedRevision, 2);

  const simGate = createGate();
  executor.gates.push(simGate);
  const simPromise = session.simulate({ records: changedRecords, openRecords: openRecords(), inputs: emptyInputs() });
  await flush();
  const simRequest = executor.calls[2]!;
  assert.equal(simRequest.projectRevision, 2);
  simGate.resolve({ ...simRequest, ok: true, result: { op: 'simulate', data: emptyResult() } });
  const simOutcome = await simPromise;
  assert.equal(simOutcome.ok, true);
});

test('la sesión rechaza un simulate de una revisión que no es la cargada', async () => {
  const executor = new FakeExecutor();
  const session = new SimulationSession({ executor });
  const gate = createGate();
  executor.gates.push(gate);
  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords(), projectRevision: 5 });
  await flush();
  const loadRequest = executor.calls[0]!;
  gate.resolve({ ...loadRequest, ok: true, result: { op: 'load', data: snapshot() } });
  const loadOutcome = await loadPromise;
  assert.equal(loadOutcome.ok, true);

  const stale = await session.simulate({
    records: PR1.records,
    openRecords: openRecords(),
    inputs: emptyInputs(),
    projectRevision: 4,
  });
  assert.equal(stale.ok, false);
  const future = await session.simulate({
    records: PR1.records,
    openRecords: openRecords(),
    inputs: emptyInputs(),
    projectRevision: 9,
  });
  assert.equal(future.ok, false);
  assert.equal(executor.calls.length, 1);
});

test('una carga fallida no habilita un paso contra el circuito anterior', async () => {
  const executor = new FakeExecutor();
  const session = new SimulationSession({ executor });
  const okGate = createGate();
  executor.gates.push(okGate);
  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  const loadRequest = executor.calls[0]!;
  okGate.resolve({ ...loadRequest, ok: true, result: { op: 'load', data: snapshot() } });
  const loadOutcome = await loadPromise;
  assert.equal(loadOutcome.ok, true);

  const failGate = createGate();
  executor.gates.push(failGate);
  const failPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  const failRequest = executor.calls[1]!;
  failGate.resolve({
    ...failRequest,
    ok: false,
    error: { code: 'circuit_build_failed', message: 'el circuito no armó' },
  });
  const failOutcome = await failPromise;
  assert.equal(failOutcome.ok, false);
  if (!failOutcome.ok) assert.equal(failOutcome.error?.code, 'circuit_build_failed');
  assert.equal(session.loadedRevision, null);

  const afterFail = await session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  assert.equal(afterFail.ok, false);
  assert.equal(executor.calls.length, 2);
});

test('un fallo de transporte no se traduce en un claim de sin suministro', async () => {
  const executor: Pick<Engine, 'execute'> = {
    execute: async () => {
      throw new Error('fallo de transporte');
    },
  };
  const session = new SimulationSession({ executor });
  const outcome = await session.load({ records: PR1.records, openRecords: openRecords() });
  assert.equal(outcome.ok, false);
  if (!outcome.ok) {
    assert.equal(outcome.transportFailed, true);
    assert.equal(outcome.error, null);
  }
});

test('ensureLoad reusa el load vigente con la misma clave y recarga con otra', async () => {
  const executor = new FakeExecutor();
  const session = new SimulationSession({ executor });
  const gate = createGate();
  executor.gates.push(gate);
  const firstPromise = session.ensureLoad({ records: PR1.records, openRecords: openRecords() });
  await flush();
  const firstRequest = executor.calls[0]!;
  gate.resolve({ ...firstRequest, ok: true, result: { op: 'load', data: snapshot() } });
  const firstOutcome = await firstPromise;
  assert.equal(firstOutcome.ok, true);
  if (firstOutcome.ok) assert.equal(firstOutcome.cached, false);

  const second = await session.ensureLoad({ records: PR1.records, openRecords: openRecords() });
  assert.equal(second.ok, true);
  if (second.ok) assert.equal(second.cached, true);
  assert.equal(executor.calls.length, 1);

  const thirdGate = createGate();
  executor.gates.push(thirdGate);
  const thirdPromise = session.ensureLoad({ records: PR1.records, openRecords: new Set<number>([6002]) });
  await flush();
  const thirdRequest = executor.calls[1]!;
  thirdGate.resolve({ ...thirdRequest, ok: true, result: { op: 'load', data: snapshot() } });
  const thirdOutcome = await thirdPromise;
  assert.equal(thirdOutcome.ok, true);
  if (thirdOutcome.ok) assert.equal(thirdOutcome.cached, false);
  assert.equal(executor.calls.length, 2);
});

test('el motor TypeScript sigue siendo la implementación por defecto de la sesión', async () => {
  const session = new SimulationSession({ executor: new TypeScriptEngine() });
  const loaded = await session.load({ records: PR1.records, openRecords: openRecords() });
  assert.equal(loaded.ok, true);
  const simulated = await session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  assert.equal(simulated.ok, true);
});
