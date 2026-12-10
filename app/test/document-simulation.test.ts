import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgeStop,
  DocumentSessions,
  TIMER_DELAY_MS,
  advanceClock,
  activeRun,
  applyPressedState,
  beginAllRun,
  beginRun,
  clearAccepted,
  closeOwner,
  dispatchKeyOf,
  emptySimulation,
  endAllRuns,
  endRun,
  externalEnergizedFor,
  faultedParticipantOf,
  frameAccepted,
  frameFailed,
  isCurrentRun,
  isSimulationActive,
  loadAccepted,
  openProtectionsOf,
  participantIdsOf,
  propagateMaintainedSwitch,
  releaseMomentary,
  runOf,
  retainedFaultOf,
  sharedEnergizedParts,
  setRunRecords,
  simulationInputsOf,
  timerPlanOf,
  updateRun,
  withDispatchKey,
  type DocumentSimulationState,
} from '../src/ui/document-simulation.ts';
import { apparatusKey } from '../src/model/project.ts';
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


// --- Plan 010, corte 4 (política a): registro compartido de designadores ---

test('beginAllRun congela participantes y rechaza si ya hay corrida', () => {
  const state = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'doc-a', records: recordsA },
      { documentId: 'doc-b', records: recordsB },
    ],
  });
  assert.equal(state.mode, 'all');
  assert.deepEqual(state.participants, ['doc-a', 'doc-b']);
  assert.equal(state.ownerId, null);
  assert.equal(isSimulationActive(state), true);
  assert.deepEqual(participantIdsOf(state), ['doc-a', 'doc-b']);
  assert.ok(runOf(state, 'doc-a'));
  assert.ok(runOf(state, 'doc-b'));
  assert.notEqual(runOf(state, 'doc-a')!.token, runOf(state, 'doc-b')!.token);

  // No reemplaza una corrida viva.
  const again = beginAllRun(state, { participants: [{ documentId: 'doc-c', records: recordsA }] });
  assert.equal(again, state);
  // Tampoco un single puede pisar el all.
  const single = beginRun(state, { documentId: 'doc-c', records: recordsA });
  assert.equal(single, state);
});

test('beginAllRun no arranca con cero participantes', () => {
  const empty = emptySimulation();
  const state = beginAllRun(empty, { participants: [] });
  assert.equal(state, empty);
});

test('en modo all un fallo/fin de un participante detiene TODO el conjunto', () => {
  const started = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'doc-a', records: recordsA },
      { documentId: 'doc-b', records: recordsB },
    ],
  });
  // Fin por fallo de transporte de uno solo.
  const ended = endRun(started, 'doc-a');
  assert.equal(isSimulationActive(ended), false);
  assert.deepEqual(ended.participants, []);
  assert.equal(runOf(ended, 'doc-a'), null);
  assert.equal(runOf(ended, 'doc-b'), null, 'el otro también se detiene');

  // endAllRuns idem.
  const endedAll = endAllRuns(started);
  assert.equal(isSimulationActive(endedAll), false);
  assert.equal(runOf(endedAll, 'doc-a'), null);
});

test('en modo all las respuestas viejas se rechazan por token aunque la revisión coincida', () => {
  let state = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'doc-a', records: recordsA },
      { documentId: 'doc-b', records: recordsB },
    ],
  });
  const tokA = runOf(state, 'doc-a')!.token;
  const tokB = runOf(state, 'doc-b')!.token;
  state = loadAccepted(state, { documentId: 'doc-a', token: tokA, revision: 1, snapshot: snapshotOf() });
  state = loadAccepted(state, { documentId: 'doc-b', token: tokB, revision: 1, snapshot: snapshotOf() });

  // Respuesta vieja de A (token inventado) no pisa.
  const stale = frameAccepted(state, { documentId: 'doc-a', token: tokA + 999, revision: 1, result: resultOf(['X']) });
  assert.equal(stale, state);
});

test('registro compartido: externalEnergizedFor suma las bobinas energizadas de OTROS participantes', () => {
  // El aporte al registro se deriva de las bobinas del documento vigente.
  const coilA: CadeRecordModel[] = [record(4, 9000, '-K_TEST')];
  let state = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'doc-a', records: coilA },
      { documentId: 'doc-b', records: recordsB },
    ],
  });
  const tokA = runOf(state, 'doc-a')!.token;
  const tokB = runOf(state, 'doc-b')!.token;
  state = loadAccepted(state, { documentId: 'doc-a', token: tokA, revision: 1, snapshot: snapshotOf(device('1:0', '-K_TEST')) });
  state = loadAccepted(state, { documentId: 'doc-b', token: tokB, revision: 1, snapshot: snapshotOf() });
  state = frameAccepted(state, { documentId: 'doc-a', token: tokA, revision: 1, result: resultOf(['-K_TEST']) });

  assert.deepEqual([...sharedEnergizedParts(state)], ['-K_TEST']);
  assert.deepEqual([...externalEnergizedFor(state, 'doc-b')], ['-K_TEST'], 'B ve la bobina de A');
  assert.deepEqual([...externalEnergizedFor(state, 'doc-a')], [], 'A no se ve a sí mismo como externo');
});

test('en modo single no hay registro externo', () => {
  let state = beginRun(emptySimulation(), { documentId: 'doc-a', records: recordsA });
  const tok = runOf(state, 'doc-a')!.token;
  state = loadAccepted(state, { documentId: 'doc-a', token: tok, revision: 1, snapshot: snapshotOf() });
  state = frameAccepted(state, { documentId: 'doc-a', token: tok, revision: 1, result: resultOf(['-K']) });
  assert.deepEqual([...externalEnergizedFor(state, 'doc-a')], []);
  assert.deepEqual([...sharedEnergizedParts(state)], []);
});

test('simulationInputsOf y dispatchKeyOf incluyen el registro externo', () => {
  const base = beginRun(emptySimulation(), { documentId: 'doc-a', records: recordsA });
  const tok = runOf(base, 'doc-a')!.token;
  const loadedState = loadAccepted(base, { documentId: 'doc-a', token: tok, revision: 1, snapshot: snapshotOf(device('1:0', 'Q1')) });
  const run = runOf(loadedState, 'doc-a')!;

  const noExt = simulationInputsOf(run);
  assert.equal(noExt.externalEnergized, undefined);

  const ext = new Set(['-K_TEST']);
  const withExt = simulationInputsOf(run, ext);
  assert.deepEqual(withExt.externalEnergized, ['-K_TEST']);

  const keyNo = dispatchKeyOf(run);
  const keyExt = dispatchKeyOf(run, ext);
  assert.notEqual(keyNo, keyExt, 'cambia el externo => re-despacha');
  assert.equal(dispatchKeyOf(run, new Set(['-K_TEST'])), keyExt);
});

test('propagación 8008: asigna estado por designador literal e igual código en otros participantes', () => {
  const docA: CadeRecordModel[] = [record(10, 8008, 'S_TEST')];
  const docB: CadeRecordModel[] = [record(20, 8008, 'S_TEST')];
  let state = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'doc-a', records: docA },
      { documentId: 'doc-b', records: docB },
    ],
  });
  const tokA = runOf(state, 'doc-a')!.token;
  const tokB = runOf(state, 'doc-b')!.token;
  state = loadAccepted(state, { documentId: 'doc-a', token: tokA, revision: 1, snapshot: snapshotOf() });
  state = loadAccepted(state, { documentId: 'doc-b', token: tokB, revision: 1, snapshot: snapshotOf() });

  // A pulsa (queda presionado=true).
  state = updateRun(state, 'doc-a', (run) => ({ ...run, pressed: [10] }));
  const props = propagateMaintainedSwitch(state, {
    documentId: 'doc-a', records: docA, recordId: 10, pressed: true,
  });
  assert.deepEqual(props, [{ documentId: 'doc-b', recordId: 20, pressed: true }]);

  // Aplicar asignación.
  const applied = applyPressedState(state, 'doc-b', 20, true);
  assert.deepEqual(runOf(applied, 'doc-b')!.pressed, [20]);
  // Idempotente.
  assert.equal(applyPressedState(applied, 'doc-b', 20, true), applied);
  // Soltar.
  const released = applyPressedState(applied, 'doc-b', 20, false);
  assert.deepEqual(runOf(released, 'doc-b')!.pressed, []);
});

test('propagación 8008: no cruza por nombre vacío, distinto, tipo incompatible ni en modo single', () => {
  const s8008 = (id: number, des: string, code = 8008): CadeRecordModel => record(id, code, des);
  // Distinto nombre.
  let state = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'a', records: [s8008(1, 'S_A')] },
      { documentId: 'b', records: [s8008(2, 'S_B')] },
    ],
  });
  state = loadAccepted(state, { documentId: 'a', token: runOf(state,'a')!.token, revision: 1, snapshot: snapshotOf() });
  state = loadAccepted(state, { documentId: 'b', token: runOf(state,'b')!.token, revision: 1, snapshot: snapshotOf() });
  assert.deepEqual(propagateMaintainedSwitch(state, { documentId: 'a', records: [s8008(1,'S_A')], recordId: 1, pressed: true }), []);

  // Nombre vacío.
  state = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'a', records: [s8008(1, '')] },
      { documentId: 'b', records: [s8008(2, '')] },
    ],
  });
  state = loadAccepted(state, { documentId: 'a', token: runOf(state,'a')!.token, revision: 1, snapshot: snapshotOf() });
  state = loadAccepted(state, { documentId: 'b', token: runOf(state,'b')!.token, revision: 1, snapshot: snapshotOf() });
  assert.deepEqual(propagateMaintainedSwitch(state, { documentId: 'a', records: [s8008(1,'')], recordId: 1, pressed: true }), []);

  // Tipo incompatible (distinto código).
  state = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'a', records: [s8008(1, 'S1', 8008)] },
      { documentId: 'b', records: [s8008(2, 'S1', 8009)] },
    ],
  });
  state = loadAccepted(state, { documentId: 'a', token: runOf(state,'a')!.token, revision: 1, snapshot: snapshotOf() });
  state = loadAccepted(state, { documentId: 'b', token: runOf(state,'b')!.token, revision: 1, snapshot: snapshotOf() });
  assert.deepEqual(propagateMaintainedSwitch(state, { documentId: 'a', records: [s8008(1,'S1',8008)], recordId: 1, pressed: true }), []);

  // Momentáneo (8000) no se propaga.
  const m8000 = record(1, 8000, 'S1');
  state = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'a', records: [m8000] },
      { documentId: 'b', records: [record(2, 8000, 'S1')] },
    ],
  });
  state = loadAccepted(state, { documentId: 'a', token: runOf(state,'a')!.token, revision: 1, snapshot: snapshotOf() });
  state = loadAccepted(state, { documentId: 'b', token: runOf(state,'b')!.token, revision: 1, snapshot: snapshotOf() });
  assert.deepEqual(propagateMaintainedSwitch(state, { documentId: 'a', records: [m8000], recordId: 1, pressed: true }), []);

  // Modo single no propaga.
  const single = beginRun(emptySimulation(), { documentId: 'a', records: [s8008(1,'S1')] });
  const tok = runOf(single,'a')!.token;
  const singleLoaded = loadAccepted(single, { documentId: 'a', token: tok, revision: 1, snapshot: snapshotOf() });
  assert.deepEqual(propagateMaintainedSwitch(singleLoaded, { documentId: 'a', records: [s8008(1,'S1')], recordId: 1, pressed: true }), []);
});

test('disyuntor 6009 no comparte estado por registro (se mantiene por instancia)', () => {
  // 6009 es protección; su estado vive en protections del run, no en el registro compartido de energizados.
  // Dos documentos con Q1 (6009) mismo nombre: abrir en A no altera B.
  const docA: CadeRecordModel[] = [record(1, 6009, 'Q1')];
  const docB: CadeRecordModel[] = [record(2, 6009, 'Q1')];
  let state = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'a', records: docA },
      { documentId: 'b', records: docB },
    ],
  });
  state = loadAccepted(state, { documentId: 'a', token: runOf(state,'a')!.token, revision: 1, snapshot: snapshotOf() });
  state = loadAccepted(state, { documentId: 'b', token: runOf(state,'b')!.token, revision: 1, snapshot: snapshotOf() });
  // "Abrir" Q1 en A (protección abierta).
  state = updateRun(state, 'a', (run) => ({ ...run, protections: { Q1: 'open' } }));
  assert.deepEqual(runOf(state,'b')!.protections, {}, 'B no recibe el estado de la protección de A');
  // Y no hay propagación de operador para protecciones (no es maintained switch).
  assert.deepEqual(propagateMaintainedSwitch(state, { documentId: 'a', records: docA, recordId: 1, pressed: true }), []);
});

/** Arranque en modo all con dos documentos ya cargados (sin frame aceptado). */
function allLoaded(
  a: CadeRecordModel[],
  b: CadeRecordModel[],
): { state: DocumentSimulationState; tokA: number; tokB: number } {
  let state = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'a', records: a },
      { documentId: 'b', records: b },
    ],
  });
  const tokA = runOf(state, 'a')!.token;
  const tokB = runOf(state, 'b')!.token;
  state = loadAccepted(state, { documentId: 'a', token: tokA, revision: 1, snapshot: snapshotOf() });
  state = loadAccepted(state, { documentId: 'b', token: tokB, revision: 1, snapshot: snapshotOf() });
  return { state, tokA, tokB };
}

test('registro compartido: cruza la bobina con designador literal y el renombre corta el vínculo', () => {
  // A tiene la bobina -K1 y un 6009/8018 llamados Q1; B tiene el contacto -K1.
  const coilOf = (designator: string): CadeRecordModel => record(1, 9000, designator);
  const docA = (designator: string): CadeRecordModel[] => [
    coilOf(designator),
    record(2, 6009, 'Q1'),
    record(3, 8018, 'Q1'),
  ];
  const docB: CadeRecordModel[] = [record(1, 7000, '-K1'), record(3, 6009, 'Q1')];
  const { state: started, tokA } = allLoaded(docA('-K1'), docB);
  let state = frameAccepted(started, { documentId: 'a', token: tokA, revision: 1, result: resultOf(['-K1', 'Q1']) });

  assert.deepEqual([...externalEnergizedFor(state, 'b')], ['-K1'], 'B recibe la bobina -K1 de A, no los Q1');
  assert.deepEqual([...sharedEnergizedParts(state)], ['-K1']);

  // Renombrar la bobina en A corta el acoplamiento sin esperar un frame nuevo:
  // el registro sólo ofrece designadores que el documento vigente todavía tiene.
  state = setRunRecords(state, 'a', docA('-K2'));
  assert.deepEqual([...externalEnergizedFor(state, 'b')], [], '-K1 ya no existe en A: el contacto de B no cierra');
  assert.deepEqual([...sharedEnergizedParts(state)], []);
});

test('registro compartido: un registro sin designador no se empareja con otro documento', () => {
  // Ambos registros sin designador comparten la MISMA clave `#id:<id>`: sin
  // filtro, la bobina de A cerraría el contacto homónimo de B por accidente.
  const coilA: CadeRecordModel = record(1, 9000, '');
  const contactB: CadeRecordModel = record(1, 7000, '');
  assert.equal(apparatusKey(coilA), apparatusKey(contactB));

  const { state: started, tokA } = allLoaded([coilA], [contactB]);
  const state = frameAccepted(started, {
    documentId: 'a',
    token: tokA,
    revision: 1,
    result: resultOf([apparatusKey(coilA)]),
  });

  assert.deepEqual([...sharedEnergizedParts(state)], [], 'sin designador no hay pareja');
  assert.deepEqual([...externalEnergizedFor(state, 'b')], []);
});

test('6009 y 8018 con el mismo designador no aportan acoplamiento ni comparten estado', () => {
  const docA: CadeRecordModel[] = [record(1, 6009, 'Q1'), record(2, 8018, 'Q1')];
  const docB: CadeRecordModel[] = [record(1, 6009, 'Q1'), record(2, 8018, 'Q1')];
  const { state: started, tokA } = allLoaded(docA, docB);
  // Aunque un frame nombre Q1 (p. ej. tras cambiar el motor), no es una bobina:
  // el registro compartido sólo transporta acoplamiento bobina → contacto.
  let state = frameAccepted(started, { documentId: 'a', token: tokA, revision: 1, result: resultOf(['Q1']) });
  assert.deepEqual([...externalEnergizedFor(state, 'b')], []);
  assert.deepEqual([...sharedEnergizedParts(state)], []);

  state = updateRun(state, 'a', (run) => ({ ...run, changeovers: { Q1: 1 } }));
  assert.deepEqual(runOf(state, 'b')!.changeovers, {}, 'el 8018 de B conserva su posición propia');
});

test('en modo all una falla de un participante detiene el conjunto y etiqueta al dueño', () => {
  const { state: started, tokA, tokB } = allLoaded(recordsA, recordsB);
  let state = frameAccepted(started, { documentId: 'a', token: tokA, revision: 1, result: resultOf(['-K1']) });
  state = frameAccepted(state, { documentId: 'b', token: tokB, revision: 1, result: resultOf([], shortFault()) });
  assert.equal(retainedFaultOf(state, 'b')?.kind, 'short');

  // Falla de runtime del participante b: no queda corrida a medias.
  const failed = frameFailed(state, { documentId: 'b', token: tokB, transportFailed: false });
  assert.equal(isSimulationActive(failed), false, 'un fallo detiene TODO el conjunto');
  assert.deepEqual(failed.participants, []);
  assert.equal(runOf(failed, 'a'), null, 'el participante sano también se detiene');
  assert.equal(failed.stoppedBy, 'b', 'la parada queda etiquetada con el dueño de la falla');
  assert.equal(retainedFaultOf(failed, 'b')?.kind, 'short', 'el corte afectado se conserva para inspección');
});

test('una falla vieja no detiene el conjunto ni lo etiqueta', () => {
  const { state: started, tokA } = allLoaded(recordsA, recordsB);
  const stale = frameFailed(started, { documentId: 'a', token: tokA + 999, transportFailed: true });
  assert.equal(stale, started, 'una respuesta vieja es un no-op');
  assert.equal(isSimulationActive(started), true);
  assert.equal(started.stoppedBy, null);
});

test('el Stop del usuario detiene el conjunto sin etiquetar a nadie', () => {
  const { state: started, tokA } = allLoaded(recordsA, recordsB);
  const state = frameAccepted(started, { documentId: 'a', token: tokA, revision: 1, result: resultOf(['-K1']) });
  const stopped = endAllRuns(state);
  assert.equal(isSimulationActive(stopped), false);
  assert.equal(stopped.stoppedBy, null);

  // Un arranque nuevo no arrastra la etiqueta del anterior.
  const next = beginAllRun(stopped, { participants: [{ documentId: 'a', records: recordsA }] });
  assert.equal(next.stoppedBy, null);
});

test('la membresía del conjunto queda congelada: un documento abierto después no se suma', () => {
  const { state: started, tokA } = allLoaded(recordsA, recordsB);
  const docC: CadeRecordModel[] = [record(9, 9000, '-K9')];
  // Ninguna transición del coordinador admite a un tercero.
  assert.equal(setRunRecords(started, 'c', docC), started);
  assert.equal(loadAccepted(started, { documentId: 'c', token: tokA, revision: 1, snapshot: snapshotOf() }), started);
  assert.equal(
    frameAccepted(started, { documentId: 'c', token: tokA, revision: 1, result: resultOf(['-K9']) }),
    started,
  );
  assert.equal(updateRun(started, 'c', (run) => ({ ...run, pressed: [9] })), started);
  assert.deepEqual(started.participants, ['a', 'b']);
  assert.deepEqual([...externalEnergizedFor(started, 'a')], []);
});

test('propagación de operador: sólo el contacto interruptor (8008-8011) transfiere estado', () => {
  // El contacto interruptor se queda donde el usuario lo deja: su acción es una
  // asignación de estado que cruza el conjunto por designador literal.
  const propsFor = (code: number, designator = 'S1'): unknown[] => {
    const docA: CadeRecordModel[] = [record(1, code, designator)];
    const docB: CadeRecordModel[] = [record(2, code, designator)];
    const { state } = allLoaded(docA, docB);
    return propagateMaintainedSwitch(state, { documentId: 'a', records: docA, recordId: 1, pressed: true });
  };

  for (const code of [8008, 8009, 8010, 8011]) {
    assert.deepEqual(propsFor(code), [{ documentId: 'b', recordId: 2, pressed: true }], `el ${code} es interruptor mantenido`);
  }

  // Selectores, finales de carrera y el pulsador 8100 no son el interruptor
  // mantenido que el corte nombra: su estado no se transfiere al conjunto.
  for (const code of [8012, 8013, 8014, 8015, 8100]) {
    assert.deepEqual(propsFor(code), [], `el ${code} no transfiere estado por designador`);
  }
});

test('el corte de un participante se localiza y la etiqueta de parada se descarta', () => {
  const { state: started, tokA, tokB } = allLoaded(recordsA, recordsB);
  assert.equal(faultedParticipantOf(started), null, 'sin corte no hay dueño');

  // El corte lo produce un participante que puede no ser el documento visible.
  let state = frameAccepted(started, { documentId: 'a', token: tokA, revision: 1, result: resultOf(['-K1']) });
  state = frameAccepted(state, { documentId: 'b', token: tokB, revision: 1, result: resultOf([], shortFault()) });
  assert.equal(faultedParticipantOf(state), 'b');

  const failed = frameFailed(state, { documentId: 'b', token: tokB, transportFailed: false });
  assert.equal(failed.stoppedBy, 'b');

  // Descartar el aviso no borra el corte retenido del que falló.
  const acked = acknowledgeStop(failed);
  assert.equal(acked.stoppedBy, null);
  assert.equal(retainedFaultOf(acked, 'b')?.kind, 'short');
  assert.equal(acknowledgeStop(acked), acked, 'descartar dos veces no cambia nada');
});

test('S2: en single un corte vive sobre un paso aceptado; en all el corte de fondo detiene y no vuelve a disparar', () => {
  const { state: began, token } = started(emptySimulation(), 'doc-a', recordsA);
  const running = loaded(began, 'doc-a', token, 1, snapshotOf());
  const faulted = frameAccepted(running, { documentId: 'doc-a', token, revision: 1, result: resultOf([], shortFault()) });
  assert.equal(runOf(faulted, 'doc-a')?.running, true);
  assert.notEqual(runOf(faulted, 'doc-a')?.accepted, null);
  assert.equal(faultedParticipantOf(faulted), 'doc-a');

  const stoppedSingle = endRun(faulted, 'doc-a');
  assert.equal(stoppedSingle.stoppedBy, null, 'single no etiqueta el conjunto');
  assert.equal(faultedParticipantOf(stoppedSingle), null, 'la parada retira el corte: no vuelve a disparar');
  assert.equal(endRun(stoppedSingle, 'doc-a'), stoppedSingle, 'parar dos veces es un no-op');

  const { state, tokA, tokB } = allLoaded(recordsA, recordsB);
  let both = frameAccepted(state, { documentId: 'a', token: tokA, revision: 1, result: resultOf([]) });
  both = frameAccepted(both, { documentId: 'b', token: tokB, revision: 1, result: resultOf([], shortFault()) });
  assert.equal(faultedParticipantOf(both), 'b', 'el dueño del corte puede estar en segundo plano');

  const allStopped = endRun(both, 'b');
  assert.equal(allStopped.stoppedBy, 'b');
  assert.deepEqual(allStopped.participants, []);
  assert.deepEqual(allStopped.runs, {});
  assert.equal(faultedParticipantOf(allStopped), null);
  assert.equal(retainedFaultOf(allStopped, 'b')?.kind, 'short', 'el corte retenido queda para inspección');
});

test('el pulso momentáneo suelta en SU documento y sólo desde la corrida que lo agendó', () => {
  // Las dos pestañas son el mismo dibujo abierto dos veces: el pulsador S1 es el
  // registro 3 en ambos documentos, así que los ids de registro se repiten y el
  // dueño del pulso es lo único que distingue una soltada de la otra.
  const s1: CadeRecordModel = record(3, 8000, 'S1');
  const { state: began, tokA } = allLoaded([s1], [s1]);
  let all = updateRun(began, 'a', (run) => ({ ...run, pressed: [...run.pressed, 3] }));
  all = updateRun(all, 'b', (run) => ({ ...run, pressed: [...run.pressed, 3] }));

  const releasedA = releaseMomentary(all, 'a', tokA, 3);
  assert.deepEqual(runOf(releasedA, 'a')!.pressed, []);
  assert.deepEqual(runOf(releasedA, 'b')!.pressed, [3], 'el pulso del otro participante sigue accionado');

  // Soltar dos veces, un pulsador que ya está en reposo o un documento sin
  // corrida no cambian nada.
  assert.equal(releaseMomentary(releasedA, 'a', tokA, 3), releasedA);
  assert.equal(releaseMomentary(all, 'sin-corrida', tokA, 3), all);

  // Un handle agendado por una corrida anterior no suelta la corrida nueva: si
  // el conjunto se detuvo y volvió a arrancar, ese token ya no manda.
  const restarted = beginAllRun(endAllRuns(all), {
    participants: [
      { documentId: 'a', records: [s1] },
      { documentId: 'b', records: [s1] },
    ],
  });
  const fresh = updateRun(restarted, 'a', (run) => ({ ...run, pressed: [...run.pressed, 3] }));
  assert.equal(releaseMomentary(fresh, 'a', tokA, 3), fresh, 'el token viejo no suelta la corrida nueva');

  // En modo single el documento es el dueño y la soltada funciona igual.
  const single = started(emptySimulation(), 'doc-a', recordsA);
  const pressed = updateRun(single.state, 'doc-a', (run) => ({ ...run, pressed: [...run.pressed, 2] }));
  assert.deepEqual(runOf(releaseMomentary(pressed, 'doc-a', single.token, 2), 'doc-a')!.pressed, []);
});

test('S2: el rollback de arranque en modo all etiqueta al documento que no cargó', () => {
  const begun = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'a', records: recordsA },
      { documentId: 'b', records: recordsB },
    ],
  });
  // Es lo que hace `failAll` en App cuando un participante no carga.
  const rolled = endRun(begun, 'b');
  assert.equal(rolled.stoppedBy, 'b');
  assert.deepEqual(rolled.runs, {});
  assert.deepEqual(rolled.participants, []);
  assert.equal(endAllRuns(begun).stoppedBy, null, 'el Stop del usuario no etiqueta');
});
