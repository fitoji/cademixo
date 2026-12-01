/**
 * Recuperación de un ejecutor colgado (Plan 009, corte 1).
 *
 * El deadline corre por comando despachado, no por encolado: vence, libera la
 * cola, retira el handle y exige confirmar la terminación antes de aceptar un
 * reemplazo. Las pruebas usan promesas diferidas y un reloj controlado: no hay
 * sleeps de tiempo real.
 */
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
  type EngineRequest,
  type EngineResponse,
  type ManagedExecutorFactory,
  type ManagedHandle,
  type SessionClock,
  type SimInputs,
  type SimulationResult,
} from '../src/engine/index.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PR1 = buildProject(
  parse(readFileSync(join(HERE, '..', 'test_simu', 'PR1_Rodolfo_Giusti_03.cad'), 'latin1')),
);

const openRecords = (): Set<number> => new Set<number>();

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

/** Deja correr la cadena de microtareas de la sesión. */
const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Reloj manual: los deadlines sólo vencen cuando la prueba lo decide. */
class ManualClock implements SessionClock {
  private readonly timers = new Map<number, { at: number; callback: () => void }>();
  private time = 0;
  private sequence = 0;

  setTimeout(callback: () => void, ms: number): unknown {
    const id = ++this.sequence;
    this.timers.set(id, { at: this.time + ms, callback });
    return id;
  }

  clearTimeout(handle: unknown): void {
    this.timers.delete(handle as number);
  }

  advance(ms: number): void {
    this.time += ms;
    for (const [id, timer] of [...this.timers.entries()]) {
      if (timer.at <= this.time) {
        this.timers.delete(id);
        timer.callback();
      }
    }
  }

  get pending(): number {
    return this.timers.size;
  }
}

class FakeHandle implements ManagedHandle {
  readonly id: string;
  readonly calls: EngineRequest[] = [];
  readonly replies: Deferred<EngineResponse>[] = [];
  readonly termination = deferred<boolean>();
  terminateCalls = 0;

  constructor(id: string) {
    this.id = id;
  }

  execute(request: EngineRequest): Promise<EngineResponse> {
    this.calls.push(request);
    const reply = deferred<EngineResponse>();
    this.replies.push(reply);
    return reply.promise;
  }

  terminate(): Promise<boolean> {
    this.terminateCalls += 1;
    return this.termination.promise;
  }
}

class FakeFactory implements ManagedExecutorFactory {
  readonly handles: FakeHandle[] = [];

  create(): ManagedHandle {
    const handle = new FakeHandle(`handle-${this.handles.length + 1}`);
    this.handles.push(handle);
    return handle;
  }
}

function replyLoad(handle: FakeHandle, index = 0): void {
  const request = handle.calls[index]!;
  handle.replies[index]!.resolve({ ...request, ok: true, result: { op: 'load', data: snapshot() } });
}

function replySimulate(handle: FakeHandle, index = 0): void {
  const request = handle.calls[index]!;
  handle.replies[index]!.resolve({ ...request, ok: true, result: { op: 'simulate', data: emptyResult() } });
}

test('un comando que nunca responde vence el deadline y la cola no queda colgada', async () => {
  const factory = new FakeFactory();
  const clock = new ManualClock();
  const session = new SimulationSession({ managed: factory, timeoutMs: 1_000, clock });

  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  assert.equal(factory.handles.length, 1);

  const simPromise = session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  await flush();

  clock.advance(1_000);
  const loadOutcome = await loadPromise;
  assert.equal(loadOutcome.ok, false);
  if (!loadOutcome.ok) {
    assert.equal(loadOutcome.transportFailed, true, 'el timeout es un fallo local de transporte');
    assert.equal(loadOutcome.error, null, 'no inventa un error del wire');
  }

  // El trabajo encolado se resuelve en vez de colgarse, y no despacha nada.
  const simOutcome = await simPromise;
  assert.equal(simOutcome.ok, false);
  assert.equal(factory.handles[0]!.calls.length, 1);

  // Un simulate explícito antes de un load nuevo tampoco despacha.
  const earlySim = await session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  assert.equal(earlySim.ok, false);
  assert.equal(factory.handles[0]!.calls.length, 1);

  assert.equal(session.loadedRevision, null);
  assert.equal(session.lastAcceptedResult, null);
  assert.equal(factory.handles[0]!.terminateCalls, 1, 'pide la terminación una sola vez');
});

test('una carga encolada detrás del comando colgado también se resuelve', async () => {
  const factory = new FakeFactory();
  const clock = new ManualClock();
  const session = new SimulationSession({ managed: factory, timeoutMs: 1_000, clock });

  const first = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  // Segunda carga encolada: todavía no sale de la cola.
  const second = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  assert.equal(factory.handles[0]!.calls.length, 1);

  clock.advance(1_000);
  await first;
  const secondOutcome = await second;
  assert.equal(secondOutcome.ok, false, 'sin terminación confirmada no se despacha');
  assert.equal(factory.handles.length, 1);
  assert.equal(factory.handles[0]!.calls.length, 1, 'la carga encolada no llegó al ejecutor');
});

test('no arranca un reemplazo hasta confirmar la terminación; después carga y simula', async () => {
  const factory = new FakeFactory();
  const clock = new ManualClock();
  const session = new SimulationSession({ managed: factory, timeoutMs: 1_000, clock });

  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  const first = factory.handles[0]!;
  clock.advance(1_000);
  await loadPromise;

  // Terminación sin confirmar: el load explícito falla rápido y no crea nada.
  const blocked = await session.load({ records: PR1.records, openRecords: openRecords() });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.transportFailed, true);
  assert.equal(factory.handles.length, 1, 'no arranca otro ejecutor');
  assert.equal(first.terminateCalls, 1, 'no vuelve a pedir la terminación');

  // Confirmación real de salida: recién ahora se crea un handle nuevo.
  first.termination.resolve(true);
  await flush();
  const freshPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  assert.equal(factory.handles.length, 2);
  const second = factory.handles[1]!;
  assert.notEqual(second.id, first.id);
  assert.notEqual(second.calls[0]!.requestId, first.calls[0]!.requestId);
  assert.ok(second.calls[0]!.projectRevision > first.calls[0]!.projectRevision);

  replyLoad(second);
  const fresh = await freshPromise;
  assert.equal(fresh.ok, true);

  const simPromise = session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  await flush();
  assert.equal(second.calls.length, 2, 'el simulate recién despacha tras el load nuevo');
  replySimulate(second, 1);
  const simulated = await simPromise;
  assert.equal(simulated.ok, true);
});

test('una terminación rechazada deja el ejecutor retirado y falla cerrado', async () => {
  const factory = new FakeFactory();
  const clock = new ManualClock();
  const session = new SimulationSession({ managed: factory, timeoutMs: 1_000, clock });

  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  clock.advance(1_000);
  await loadPromise;

  factory.handles[0]!.termination.reject(new Error('no terminó'));
  await flush();

  const blocked = await session.load({ records: PR1.records, openRecords: openRecords() });
  assert.equal(blocked.ok, false);
  assert.equal(factory.handles.length, 1, 'no reutiliza ni reemplaza el handle');
});

test('una terminación que nunca confirma también falla cerrado', async () => {
  const factory = new FakeFactory();
  const clock = new ManualClock();
  const session = new SimulationSession({ managed: factory, timeoutMs: 1_000, clock });

  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  clock.advance(1_000);
  await loadPromise;

  // La promesa de terminación queda pendiente: no hay confirmación.
  const blocked = await session.load({ records: PR1.records, openRecords: openRecords() });
  assert.equal(blocked.ok, false);
  assert.equal(factory.handles.length, 1);
  assert.equal(factory.handles[0]!.terminateCalls, 1);
});

test('una respuesta vieja exitosa no puebla el estado aunque la época coincida', async () => {
  const factory = new FakeFactory();
  const clock = new ManualClock();
  const session = new SimulationSession({ managed: factory, timeoutMs: 1_000, clock });

  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  const first = factory.handles[0]!;
  clock.advance(1_000);
  await loadPromise;

  // La época no cambió al vencer el deadline: sólo la identidad del handle
  // puede descartar la respuesta vieja.
  const epochAfterTimeout = session.currentEpoch;
  replyLoad(first);
  await flush();

  assert.equal(session.currentEpoch, epochAfterTimeout);
  assert.equal(session.loadedRevision, null);
  assert.equal(session.lastAcceptedResult, null);

  // Control: la misma respuesta en un handle vigente sí se aplica.
  first.termination.resolve(true);
  await flush();
  const freshPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  const second = factory.handles[1]!;
  replyLoad(second);
  const fresh = await freshPromise;
  assert.equal(fresh.ok, true);
  assert.equal(session.loadedRevision, (fresh as { revision: number }).revision);
});

test('una respuesta vieja fallida no afecta al reemplazo', async () => {
  const factory = new FakeFactory();
  const clock = new ManualClock();
  const session = new SimulationSession({ managed: factory, timeoutMs: 1_000, clock });

  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  const first = factory.handles[0]!;
  clock.advance(1_000);
  await loadPromise;

  first.termination.resolve(true);
  await flush();
  const freshPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  const second = factory.handles[1]!;

  let freshSettled = false;
  void freshPromise.then(() => {
    freshSettled = true;
  });

  // El error del handle retirado llega con el reemplazo en vuelo.
  first.replies[0]!.reject(new Error('falló el ejecutor viejo'));
  await flush();
  assert.equal(freshSettled, false, 'no settlea el reemplazo');
  assert.equal(session.loadedRevision, null);

  replyLoad(second);
  const fresh = await freshPromise;
  assert.equal(fresh.ok, true);
});

test('el camino execute-only conserva su comportamiento sin deadline', async () => {
  const clock = new ManualClock();
  const pending: Deferred<EngineResponse>[] = [];
  const executor = {
    execute: (_request: EngineRequest): Promise<EngineResponse> => {
      const reply = deferred<EngineResponse>();
      pending.push(reply);
      return reply.promise;
    },
  };
  const session = new SimulationSession({ executor, timeoutMs: 1_000, clock });

  const loadPromise = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  clock.advance(10_000);
  let settled = false;
  void loadPromise.then(() => {
    settled = true;
  });
  await flush();
  assert.equal(settled, false, 'el camino legado no aplica deadline');
});

test('el motor TypeScript sigue siendo el ejecutor por defecto sin deadline', async () => {
  const session = new SimulationSession({ executor: new TypeScriptEngine() });
  const loaded = await session.load({ records: PR1.records, openRecords: openRecords() });
  assert.equal(loaded.ok, true);
  const simulated = await session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  assert.equal(simulated.ok, true);
});
