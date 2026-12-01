/**
 * Adaptador host-side del proceso Rust (Plan 009, corte 2).
 *
 * Prueba el ciclo de vida del proceso con un fixture controlado: fallo de
 * arranque como fallo de transporte, salida inesperada retirada en el acto,
 * framing por líneas con stderr separado y terminación confirmada con escalada.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { parse } from '../src/format/cade.ts';
import { buildProject } from '../src/model/project.ts';
import {
  SimulationSession,
  buildLoadRequest,
  type ManagedHandle,
  type SessionClock,
  type SimInputs,
} from '../src/engine/index.ts';
import { createRustProcessFactory } from '../src/engine/host/rust-process.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, '..', 'test-support', 'fake-engine-host.mjs');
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

const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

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
}

test('un fallo de arranque se reporta como transportFailed', async () => {
  const factory = createRustProcessFactory({ binary: join(HERE, 'fixtures', 'no-existe-engine-headless') });
  const session = new SimulationSession({ managed: factory, timeoutMs: 5_000 });

  const outcome = await session.load({ records: PR1.records, openRecords: openRecords() });

  assert.equal(outcome.ok, false);
  if (!outcome.ok) {
    assert.equal(outcome.transportFailed, true, 'el arranque fallido es un fallo local de transporte');
    assert.equal(outcome.error, null, 'no inventa un error del wire');
  }
  assert.equal(session.loadedRevision, null);
});

test('una salida inesperada retira el proceso sin esperar otro timeout', async () => {
  const handles: ManagedHandle[] = [];
  const base = createRustProcessFactory({ binary: process.execPath, args: [FIXTURE, '--exit-after=1'] });
  const factory = {
    create: (): ManagedHandle => {
      const handle = base.create();
      handles.push(handle);
      return handle;
    },
  };
  const session = new SimulationSession({ managed: factory, timeoutMs: 60_000 });

  const first = await session.load({ records: PR1.records, openRecords: openRecords() });
  assert.equal(first.ok, true);
  assert.notEqual(session.loadedRevision, null);

  // El fixture se cierra solo después de la primera respuesta.
  assert.ok(handles[0]!.exit);
  await handles[0]!.exit;

  // Retiro inmediato: no hizo falta vencer ningún deadline.
  assert.equal(session.loadedRevision, null);
  assert.equal(session.lastAcceptedResult, null);

  const second = await session.load({ records: PR1.records, openRecords: openRecords() });
  assert.equal(second.ok, true);
  assert.equal(handles.length, 2, 'con la salida confirmada arranca un proceso nuevo');
});

test('el framing respeta una respuesta por línea y stderr no contamina', async () => {
  const factory = createRustProcessFactory({
    binary: process.execPath,
    args: [FIXTURE, '--stderr', '--exit-after=2'],
  });
  const session = new SimulationSession({ managed: factory, timeoutMs: 5_000 });

  const loaded = await session.load({ records: PR1.records, openRecords: openRecords() });
  assert.equal(loaded.ok, true);
  const simulated = await session.simulate({ records: PR1.records, openRecords: openRecords(), inputs: emptyInputs() });
  assert.equal(simulated.ok, true);
});

test('terminate confirma la salida real y escala si el proceso ignora SIGTERM', async () => {
  const request = buildLoadRequest({
    records: PR1.records,
    openRecords: openRecords(),
    projectRevision: 1,
    requestId: 'req-1',
  });

  const graceful = createRustProcessFactory({
    binary: process.execPath,
    args: [FIXTURE],
    shutdownTimeoutMs: 500,
  }).create();
  assert.equal((await graceful.execute(request)).ok, true);
  assert.equal(await graceful.terminate(), true);
  await graceful.exit;

  const stubborn = createRustProcessFactory({
    binary: process.execPath,
    args: [FIXTURE, '--stubborn'],
    shutdownTimeoutMs: 150,
  }).create();
  assert.equal((await stubborn.execute({ ...request, requestId: 'req-2' })).ok, true);

  const started = Date.now();
  assert.equal(await stubborn.terminate(), true, 'escala a SIGKILL y confirma la salida');
  assert.ok(Date.now() - started >= 150, 'esperó el presupuesto antes de escalar');
});

test('un comando colgado vence el deadline y el proceso se retira al confirmarse la salida', async () => {
  const handles: ManagedHandle[] = [];
  const clock = new ManualClock();
  const base = createRustProcessFactory({ binary: process.execPath, args: [FIXTURE, '--stall'] });
  const factory = {
    create: (): ManagedHandle => {
      const handle = base.create();
      handles.push(handle);
      return handle;
    },
  };
  const session = new SimulationSession({ managed: factory, timeoutMs: 1_000, clock });

  const load = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  clock.advance(1_000);
  const outcome = await load;
  assert.equal(outcome.ok, false);

  assert.ok(handles[0]!.exit);
  await handles[0]!.exit;
  assert.equal(session.loadedRevision, null);

  // Con la salida confirmada, el próximo load arranca otro proceso.
  const again = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  assert.equal(handles.length, 2);
  await handles[1]!.terminate();
  const againOutcome = await again;
  assert.equal(againOutcome.ok, false);
});

test('una respuesta con requestId ajeno es fallo de transporte y retira el proceso', async () => {
  const handles: ManagedHandle[] = [];
  const base = createRustProcessFactory({ binary: process.execPath, args: [FIXTURE, '--wrong-id'] });
  const factory = {
    create: (): ManagedHandle => {
      const handle = base.create();
      handles.push(handle);
      return handle;
    },
  };
  const session = new SimulationSession({ managed: factory, timeoutMs: 5_000 });

  const outcome = await session.load({ records: PR1.records, openRecords: openRecords() });
  assert.equal(outcome.ok, false);
  if (!outcome.ok) assert.equal(outcome.transportFailed, true);

  assert.ok(handles[0]!.exit);
  await handles[0]!.exit;
  assert.equal(session.loadedRevision, null, 'el proceso se retiró');

  const again = session.load({ records: PR1.records, openRecords: openRecords() });
  await flush();
  assert.equal(handles.length, 2, 'arranca un proceso nuevo tras la salida confirmada');
  await handles[1]!.terminate();
  const againOutcome = await again;
  assert.equal(againOutcome.ok, false);
});

test('una respuesta no solicitada es fallo de protocolo y retira el proceso', async () => {
  const handles: ManagedHandle[] = [];
  const base = createRustProcessFactory({ binary: process.execPath, args: [FIXTURE, '--unsolicited'] });
  const factory = {
    create: (): ManagedHandle => {
      const handle = base.create();
      handles.push(handle);
      return handle;
    },
  };
  const session = new SimulationSession({ managed: factory, timeoutMs: 5_000 });

  const first = await session.load({ records: PR1.records, openRecords: openRecords() });
  assert.equal(first.ok, true, 'la respuesta válida se aplicó');

  assert.ok(handles[0]!.exit);
  await handles[0]!.exit;
  assert.equal(session.loadedRevision, null, 'la línea extra retiró el proceso');
});

test('una línea que supera el tope sin salto es fallo de protocolo', async () => {
  const handles: ManagedHandle[] = [];
  const base = createRustProcessFactory({
    binary: process.execPath,
    args: [FIXTURE, '--overflow=4096'],
    maxLineBytes: 128,
  });
  const factory = {
    create: (): ManagedHandle => {
      const handle = base.create();
      handles.push(handle);
      return handle;
    },
  };
  const session = new SimulationSession({ managed: factory, timeoutMs: 5_000 });

  const outcome = await session.load({ records: PR1.records, openRecords: openRecords() });
  assert.equal(outcome.ok, false);
  if (!outcome.ok) assert.equal(outcome.transportFailed, true);

  assert.ok(handles[0]!.exit);
  await handles[0]!.exit;
  assert.equal(session.loadedRevision, null);
});
