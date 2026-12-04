import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DocumentSessions,
  TIMER_DELAY_MS,
  advanceClock,
  activeRun,
  beginRun,
  clearAccepted,
  closeOwner,
  dispatchKeyOf,
  emptySimulation,
  endRun,
  frameAccepted,
  frameFailed,
  isCurrentRun,
  loadAccepted,
  openProtectionsOf,
  runOf,
  retainedFaultOf,
  setRunRecords,
  simulationInputsOf,
  timerPlanOf,
  updateRun,
  withDispatchKey,
  type DocumentSimulationState,
} from '../src/ui/document-simulation.ts';
import type { CadeRecordModel } from '../src/model/project.ts';
import type {
  CircuitSnapshot,
  FaultResult,
  SimDeviceWire,
  SimulationResult,
} from '../src/engine/index.ts';
import type { Network } from '../src/editor/network.ts';

/**
 * Simulación por documento (plan 010, corte 3).
 *
 * Lo que se prueba, en términos del contrato observable del módulo:
 *
 *  - un arranque pertenece a UN documento y no se reemplaza por otro;
 *  - un frame se acepta por identidad (documento + token + revisión), no por el
 *    número de revisión, que dos sesiones pueden compartir;
 *  - una respuesta vieja —exitosa o fallida— es un no-op y nunca detiene la
 *    corrida nueva;
 *  - el reloj, los temporizadores, las entradas y los controles de una corrida
 *    no cruzan de documento;
 *  - cada dueño recibe su sesión y su red bajo demanda, y cerrar uno invalida
 *    sólo la suya.
 */

const record = (id: number, code: number, designator = ''): CadeRecordModel => ({
  id,
  code,
  kind: code === 4000 ? 'connection' : 'component',
  designator,
  pins: [],
  pinVisible: [],
  pinLabelsVisible: true,
  lampColor: null,
  transform: { rotation: 0, mirror: false },
  geometry: [],
  text: '',
  raw: '',
  sheet: 0,
});

const recordsA: CadeRecordModel[] = [record(1, 6002, 'Q1'), record(2, 8000, '-S')];
const recordsB: CadeRecordModel[] = [record(1, 6002, 'Q1'), record(3, 9000, 'H1')];

const device = (id: string, part: string, timer = false): SimDeviceWire => ({
  id,
  kind: 'coil',
  a: 1,
  b: 2,
  part,
  ...(timer ? { timer: 'on' as const } : {}),
});

const snapshotOf = (...devices: SimDeviceWire[]): CircuitSnapshot => ({ devices, supply: [0, 1] });

const resultOf = (energized: string[], fault: FaultResult | null = null): SimulationResult => ({
  energized,
  closed: [],
  loads: [],
  iterations: 1,
  stable: true,
  oscillating: null,
  fault,
  motorDirections: [],
  flow: { carrying: [], reversed: [] },
});

/** Cortocircuito tal como lo devuelve el contrato del motor. */
const shortFault = (): FaultResult => ({
  kind: 'short',
  nets: [0, 1],
  recordIds: [2],
  culprit: null,
  tags: ['+', 'N'],
  shortNode: null,
});

/** Corre el arranque completo de un documento y devuelve el estado listo. */
function started(
  state: DocumentSimulationState,
  documentId: string,
  records: CadeRecordModel[],
): { state: DocumentSimulationState; token: number } {
  const begun = beginRun(state, { documentId, records });
  const run = runOf(begun, documentId);
  assert.notEqual(run, null, 'el arranque debía quedar en la ranura del dueño');
  return { state: begun, token: run!.token };
}

function loaded(
  state: DocumentSimulationState,
  documentId: string,
  token: number,
  revision: number,
  snapshot: CircuitSnapshot,
): DocumentSimulationState {
  return loadAccepted(state, { documentId, token, revision, snapshot });
}

test('sin corrida no hay dueño, ni run, ni corte retenido', () => {
  const state = emptySimulation();
  assert.equal(state.ownerId, null);
  assert.equal(activeRun(state), null);
  assert.equal(runOf(state, 'doc-a'), null);
  assert.equal(retainedFaultOf(state, 'doc-a'), null);
  assert.equal(isCurrentRun(state, 'doc-a', 1), false);
});

test('un arranque pertenece al documento elegido y lleva sus registros', () => {
  const { state } = started(emptySimulation(), 'doc-a', recordsA);
  const run = activeRun(state);
  assert.notEqual(run, null);
  assert.equal(state.ownerId, 'doc-a');
  assert.equal(run!.documentId, 'doc-a');
  assert.equal(run!.records, recordsA, 'la corrida simula los registros del dueño');
  assert.equal(run!.running, false, 'sin load aceptado todavía no hay paso');
  assert.equal(run!.snapshot, null);
  assert.equal(run!.accepted, null);
  assert.equal(run!.revision, null);
  assert.equal(run!.tick, 0);
  assert.equal(run!.fault, null);
  assert.ok(run!.token > 0);
  assert.equal(runOf(state, 'doc-b'), null, 'el otro documento no recibió nada');
});

test('una sola corrida activa: arrancar otro documento no desplaza al dueño', () => {
  const first = started(emptySimulation(), 'doc-a', recordsA);
  const second = beginRun(first.state, { documentId: 'doc-b', records: recordsB });
  assert.equal(second, first.state, 'arrancar otro no cambia nada');
  assert.equal(second.ownerId, 'doc-a');
  assert.equal(runOf(second, 'doc-b'), null);
});

test('un load aceptado habilita el paso con su revisión y su snapshot', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const snapshot = snapshotOf();
  const state = loaded(startedA.state, 'doc-a', startedA.token, 7, snapshot);
  const run = activeRun(state)!;
  assert.equal(run.running, true);
  assert.equal(run.revision, 7);
  assert.equal(run.snapshot, snapshot);
});

test('un frame se aplica sólo si coinciden documento, token y revisión', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const state = loaded(startedA.state, 'doc-a', startedA.token, 3, snapshotOf(device('2:0', 'Q1')));
  const result = resultOf(['Q1']);

  // Mismo número de revisión en otro documento: no aplica.
  const foreign = frameAccepted(state, { documentId: 'doc-b', token: startedA.token, revision: 3, result });
  assert.equal(foreign, state, 'un frame de otro dueño no toca nada');
  assert.equal(activeRun(foreign)!.accepted, null);

  // Token que no es el vigente: no aplica.
  const stale = frameAccepted(state, { documentId: 'doc-a', token: startedA.token + 1, revision: 3, result });
  assert.equal(stale, state, 'un token viejo no toca nada');
  assert.equal(activeRun(stale)!.accepted, null);

  // Revisión que no es la cargada: no aplica.
  const wrongRevision = frameAccepted(state, { documentId: 'doc-a', token: startedA.token, revision: 4, result });
  assert.equal(wrongRevision, state, 'una revisión distinta no toca nada');
  assert.equal(activeRun(wrongRevision)!.accepted, null);

  // La identidad completa: aplica.
  const accepted = frameAccepted(state, { documentId: 'doc-a', token: startedA.token, revision: 3, result });
  assert.equal(activeRun(accepted)!.accepted, result);
});

test('dos documentos pueden compartir el número de revisión sin aceptar el frame ajeno', () => {
  // La sesión de A y la de B numeran sus revisiones por su cuenta: el 3 de una
  // es el 3 de la otra. Aceptar sólo por revisión publicaría el estado de A en B.
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const withLoad = loaded(startedA.state, 'doc-a', startedA.token, 3, snapshotOf());
  const stopped = endRun(withLoad, 'doc-a');
  const startedB = started(stopped, 'doc-b', recordsB);
  const bothLoaded = loaded(startedB.state, 'doc-b', startedB.token, 3, snapshotOf());

  const foreign = frameAccepted(bothLoaded, {
    documentId: 'doc-a',
    token: startedA.token,
    revision: 3,
    result: resultOf(['Q1']),
  });
  assert.equal(foreign, bothLoaded);
  assert.equal(activeRun(foreign)!.documentId, 'doc-b');
  assert.equal(activeRun(foreign)!.accepted, null);
});

test('una respuesta exitosa de una corrida anterior no escribe en la nueva', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const loadedA = loaded(startedA.state, 'doc-a', startedA.token, 5, snapshotOf());
  const stopped = endRun(loadedA, 'doc-a');
  const restarted = started(stopped, 'doc-a', recordsA);
  const reloaded = loaded(restarted.state, 'doc-a', restarted.token, 6, snapshotOf());

  const late = frameAccepted(reloaded, {
    documentId: 'doc-a',
    token: startedA.token,
    revision: 5,
    result: resultOf(['Q1']),
  });
  assert.equal(late, reloaded, 'la respuesta vieja es un no-op');
  const run = activeRun(late)!;
  assert.equal(run.accepted, null);
  assert.equal(run.running, true, 'la corrida nueva sigue viva');
  assert.equal(isCurrentRun(late, 'doc-a', restarted.token), true);
});

test('una respuesta fallida vieja no detiene la corrida nueva', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const stopped = endRun(loaded(startedA.state, 'doc-a', startedA.token, 5, snapshotOf()), 'doc-a');
  const restarted = started(stopped, 'doc-a', recordsA);
  const reloaded = loaded(restarted.state, 'doc-a', restarted.token, 5, snapshotOf());

  const lateFailure = frameFailed(reloaded, {
    documentId: 'doc-a',
    token: startedA.token,
    transportFailed: true,
  });
  assert.equal(lateFailure, reloaded, 'el fallo viejo es un no-op');
  assert.equal(activeRun(lateFailure)!.running, true);
  assert.equal(activeRun(lateFailure)!.token, restarted.token);
});

test('un fallo de transporte de la corrida vigente termina la corrida', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const state = loaded(startedA.state, 'doc-a', startedA.token, 2, snapshotOf());
  const failed = frameFailed(state, { documentId: 'doc-a', token: startedA.token, transportFailed: true });
  assert.equal(failed.ownerId, null, 'el transporte caído no deja una corrida a medias');
  assert.equal(runOf(failed, 'doc-a'), null);
});

test('un rechazo del motor sin caída de transporte deja la corrida viva y sin paso', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  let state = loaded(startedA.state, 'doc-a', startedA.token, 2, snapshotOf());
  state = frameAccepted(state, {
    documentId: 'doc-a',
    token: startedA.token,
    revision: 2,
    result: resultOf(['Q1']),
  });
  const rejected = frameFailed(state, { documentId: 'doc-a', token: startedA.token, transportFailed: false });
  const run = activeRun(rejected)!;
  assert.equal(run.running, true);
  assert.equal(run.accepted, null, 'un error no publica el paso anterior como vigente');
});

test('el frame aceptado guarda el estado energizado y abre los temporizadores', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  let state = loaded(
    startedA.state,
    'doc-a',
    startedA.token,
    1,
    snapshotOf(device('2:0', 'KT1', true)),
  );
  state = advanceClock(state, TIMER_DELAY_MS * 2);
  state = frameAccepted(state, {
    documentId: 'doc-a',
    token: startedA.token,
    revision: 1,
    result: resultOf(['KT1']),
  });
  const run = activeRun(state)!;
  assert.deepEqual(run.latched, ['KT1']);
  // El temporizador arranca en el paso en que su bobina se energiza.
  assert.equal(run.timerStarts.KT1, TIMER_DELAY_MS * 2);
  assert.deepEqual(timerPlanOf(run).timers.KT1, { onReady: false, offReady: false });

  const later = advanceClock(state, TIMER_DELAY_MS);
  const plan = timerPlanOf(activeRun(later)!);
  assert.deepEqual(plan.timers.KT1, { onReady: true, offReady: false });
  assert.deepEqual([...plan.timerReady], [2], 'el registro del temporizador ya cumplió');
});

test('el reloj avanza sólo para el dueño de una corrida viva', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const idle = advanceClock(startedA.state, 500);
  assert.equal(idle, startedA.state, 'sin load aceptado no corre el reloj');

  const running = advanceClock(loaded(startedA.state, 'doc-a', startedA.token, 1, snapshotOf()), 500);
  assert.equal(activeRun(running)!.tick, 500);
  assert.equal(advanceClock(running, 500).ownerId, 'doc-a');
  assert.equal(activeRun(advanceClock(running, 500))!.tick, 1000);
});

test('detener conserva el corte retenido del dueño; cerrarlo lo olvida', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const withFault = frameAccepted(
    loaded(startedA.state, 'doc-a', startedA.token, 1, snapshotOf()),
    { documentId: 'doc-a', token: startedA.token, revision: 1, result: resultOf([], shortFault()) },
  );
  assert.notEqual(retainedFaultOf(withFault, 'doc-a'), null);

  const stopped = endRun(withFault, 'doc-a');
  assert.equal(stopped.ownerId, null);
  assert.equal(runOf(stopped, 'doc-a'), null);
  assert.notEqual(retainedFaultOf(stopped, 'doc-a'), null, 'el aviso sigue hasta editar o rearmar');
  assert.equal(retainedFaultOf(stopped, 'doc-b'), null, 'el corte de A no es de B');

  const closed = closeOwner(stopped, 'doc-a');
  assert.equal(retainedFaultOf(closed, 'doc-a'), null);
});

test('el corte del paso vigente se lee del dueño, no del documento visible', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const state = frameAccepted(loaded(startedA.state, 'doc-a', startedA.token, 1, snapshotOf()), {
    documentId: 'doc-a',
    token: startedA.token,
    revision: 1,
    result: resultOf([], shortFault()),
  });
  assert.equal(activeRun(state)!.fault?.kind, 'short');
  assert.equal(retainedFaultOf(state, 'doc-a')?.kind, 'short');
});

test('un arranque nuevo olvida el corte retenido del dueño', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const faulted = frameAccepted(loaded(startedA.state, 'doc-a', startedA.token, 1, snapshotOf()), {
    documentId: 'doc-a',
    token: startedA.token,
    revision: 1,
    result: resultOf([], shortFault()),
  });
  const restarted = beginRun(endRun(faulted, 'doc-a'), { documentId: 'doc-a', records: recordsA });
  assert.equal(retainedFaultOf(restarted, 'doc-a'), null);
});

test('los controles de la corrida no cruzan de documento ni sobreviven al paro', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const pressed = updateRun(startedA.state, 'doc-a', (run) => ({ ...run, pressed: [2] }));
  assert.deepEqual(activeRun(pressed)!.pressed, [2]);

  const foreign = updateRun(pressed, 'doc-b', (run) => ({ ...run, pressed: [99] }));
  assert.equal(foreign, pressed, 'accionar otro documento no toca la corrida del dueño');
  assert.deepEqual(activeRun(foreign)!.pressed, [2]);

  const stopped = endRun(pressed, 'doc-a');
  const afterStop = updateRun(stopped, 'doc-a', (run) => ({ ...run, pressed: [3] }));
  assert.equal(afterStop, stopped, 'sin corrida no hay controles que accionar');
});

test('las entradas del paso salen de los registros y del paso del dueño', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  let state = loaded(
    startedA.state,
    'doc-a',
    startedA.token,
    1,
    snapshotOf(device('2:0', '-S'), device('1:0', 'Q1', true)),
  );
  state = updateRun(state, 'doc-a', (run) => ({
    ...run,
    pressed: [2],
    changeovers: { '1': 1 },
    protections: { Q1: 'closed' },
    latched: ['-S'],
  }));
  const run = activeRun(state)!;

  const inputs = simulationInputsOf(run);
  assert.deepEqual(inputs.pressed, ['2:0']);
  assert.deepEqual(inputs.changeovers, { '1': 1 });
  assert.deepEqual(inputs.latched, ['-S']);
  assert.deepEqual(inputs.initialEnergized, ['-S']);
  assert.deepEqual(Object.keys(inputs.timers), ['Q1']);

  // Q1 está cerrada: su registro sale de las protecciones abiertas.
  assert.deepEqual([...openProtectionsOf(run.records, run.protections)], []);
  assert.deepEqual([...openProtectionsOf(run.records, {})], [1], 'sin entrada manda el código');
});

test('la clave de despacho cambia con el pulsador, el conmutador o la protección', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  let state = loaded(
    startedA.state,
    'doc-a',
    startedA.token,
    1,
    snapshotOf(device('2:0', '-S'), device('1:0', 'Q1', true)),
  );
  const base = dispatchKeyOf(activeRun(state)!);

  assert.equal(dispatchKeyOf(activeRun(advanceClock(state, 100))!), base, 'el reloj no re-despacha');

  state = updateRun(state, 'doc-a', (run) => ({ ...run, pressed: [2] }));
  const withPress = dispatchKeyOf(activeRun(state)!);
  assert.notEqual(withPress, base);

  const keyed = withDispatchKey(state, 'doc-a', startedA.token, withPress);
  assert.equal(activeRun(keyed)!.lastDispatchKey, withPress);

  state = updateRun(state, 'doc-a', (run) => ({ ...run, changeovers: { '1': 1 } }));
  assert.notEqual(dispatchKeyOf(activeRun(state)!), withPress, 'el conmutador re-despacha');

  state = updateRun(state, 'doc-a', (run) => ({ ...run, protections: { Q1: 'closed' } }));
  assert.notEqual(dispatchKeyOf(activeRun(state)!), withPress, 'la protección re-despacha');
});

test('cambiar los registros del dueño se registra en su corrida', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const next = [record(1, 6002, 'Q1')];
  const updated = setRunRecords(startedA.state, 'doc-a', next);
  assert.equal(activeRun(updated)!.records, next);
  assert.equal(setRunRecords(updated, 'doc-a', next), updated, 'sin cambios no hay estado nuevo');
});

test('clearAccepted no pisa un frame de una corrida más nueva', () => {
  const startedA = started(emptySimulation(), 'doc-a', recordsA);
  const state = loaded(startedA.state, 'doc-a', startedA.token, 1, snapshotOf());
  const stopped = endRun(state, 'doc-a');
  const restarted = started(stopped, 'doc-a', recordsA);
  const reloaded = loaded(restarted.state, 'doc-a', restarted.token, 2, snapshotOf());
  const accepted = frameAccepted(reloaded, {
    documentId: 'doc-a',
    token: restarted.token,
    revision: 2,
    result: resultOf(['Q1']),
  });

  const late = clearAccepted(accepted, 'doc-a', startedA.token);
  assert.equal(late, accepted, 'limpiar por un token viejo no toca la corrida nueva');
});

test('cada documento recibe su propia sesión, creada bajo demanda', () => {
  const sessions = new DocumentSessions();
  try {
    const sessionA = sessions.sessionFor('doc-a');
    const sessionB = sessions.sessionFor('doc-b');
    assert.notEqual(sessionA, sessionB, 'no hay un ejecutor compartido entre documentos');
    assert.equal(sessions.sessionFor('doc-a'), sessionA, 'la sesión del dueño se reutiliza');
  } finally {
    sessions.clear();
  }
});

test('la red de un dueño no es la del otro y cerrar uno no toca al otro', () => {
  const sessions = new DocumentSessions();
  try {
    const networkA = { nodes: ['a'] } as unknown as Network;
    const networkB = { nodes: ['b'] } as unknown as Network;
    sessions.setNetwork('doc-a', networkA);
    sessions.setNetwork('doc-b', networkB);
    assert.equal(sessions.networkOf('doc-a'), networkA);
    assert.equal(sessions.networkOf('doc-b'), networkB, 'cada proveedor es del dueño');

    // Cambiar la red de uno no cambia la del otro.
    const otherA = { nodes: ['a2'] } as unknown as Network;
    sessions.setNetwork('doc-a', otherA);
    assert.equal(sessions.networkOf('doc-a'), otherA);
    assert.equal(sessions.networkOf('doc-b'), networkB);

    const sessionA = sessions.sessionFor('doc-a');
    const sessionB = sessions.sessionFor('doc-b');
    const epochB = sessionB.currentEpoch;
    sessions.close('doc-a');

    assert.equal(sessions.networkOf('doc-a'), undefined, 'el dueño cerrado pierde su red');
    assert.notEqual(sessions.sessionFor('doc-a'), sessionA, 'cerrar invalida la sesión del dueño');
    assert.equal(sessions.sessionFor('doc-b'), sessionB, 'el otro dueño conserva la suya');
    assert.ok(sessionB.currentEpoch >= epochB);
    assert.equal(sessions.networkOf('doc-b'), networkB);
  } finally {
    sessions.clear();
  }
});

test('cerrar el dueño invalida la generación de su sesión', () => {
  const sessions = new DocumentSessions();
  try {
    const session = sessions.sessionFor('doc-a');
    const epoch = session.currentEpoch;
    sessions.close('doc-a');
    assert.ok(session.currentEpoch > epoch, 'una respuesta en vuelo de esa sesión ya no aplica');
  } finally {
    sessions.clear();
  }
});
