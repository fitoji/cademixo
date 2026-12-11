import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  beginAllRun,
  beginRun,
  emptySimulation,
  endAllRuns,
  endRun,
  releaseMomentary,
  runOf,
  updateRun,
  type DocumentSimulationState,
} from '../src/ui/document-simulation.ts';
import { applyClick } from '../src/model/component-spec.ts';
import type { CadeRecordModel } from '../src/model/project.ts';

/**
 * Pulso momentáneo por documento (plan 010, corte 4).
 *
 * Un pulsador (8000-8007) se acciona y vuelve solo: la apretada y su soltada
 * pertenecen al documento que recibió el clic, no a una ranura global. Ese
 * cambio tocó código que el modo single también usa, así que acá quedan fijadas
 * las dos mitades:
 *
 *  - **single no cambia**: se replican los algoritmos previos al arreglo
 *    (`343d211`, `strikeMomentary` y su `setTimeout`) y se comparan paso a paso
 *    contra los actuales;
 *  - **en conjunto cada participante suelta lo suyo**, con el token de corrida
 *    como guarda: un token viejo no suelta una corrida nueva, una soltada
 *    posterior al Stop es un no-op, y dos pestañas con los mismos ids de
 *    registro no se cancelan.
 */

const record = (id: number, code: number, designator = ''): CadeRecordModel => ({
  id,
  code,
  kind: 'component',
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

/** Algoritmo previo al arreglo: actúa sobre `ownerId`, la ranura global. */
const baseStrike = (
  state: DocumentSimulationState,
  id: number,
  code: number,
  token: number | null,
): DocumentSimulationState =>
  token === null
    ? state
    : updateRun(state, state.ownerId!, (run) => ({
        ...run,
        pressed: [...applyClick([...run.pressed], id, code)],
      }));

/** Algoritmo previo al arreglo: la soltada agendada por el `setTimeout`. */
const baseRelease = (
  state: DocumentSimulationState,
  id: number,
  token: number | null,
): DocumentSimulationState =>
  updateRun(state, state.ownerId!, (run) =>
    run.token !== token ? run : { ...run, pressed: run.pressed.filter((p) => p !== id) },
  );

/** Algoritmo actual: la apretada va al documento del clic. */
const postStrike = (
  state: DocumentSimulationState,
  documentId: string,
  id: number,
  code: number,
  token: number | null,
): DocumentSimulationState =>
  token === null
    ? state
    : updateRun(state, documentId, (run) => ({
        ...run,
        pressed: [...applyClick([...run.pressed], id, code)],
      }));

/** Normaliza el token de corrida: el contador es global del módulo. */
const norm = (state: DocumentSimulationState): unknown => {
  const runs: Record<string, unknown> = {};
  for (const [key, run] of Object.entries(state.runs)) {
    runs[key] = {
      ...run,
      token: 0,
      accepted: run.accepted === null ? null : { ...run.accepted },
    };
  }
  return { ...state, runs };
};

test('el pulso momentáneo de un solo documento se comporta igual antes y después del arreglo', () => {
  const records = [record(1, 8000, 'S1'), record(2, 8000, 'S2')];
  const zero = beginRun(emptySimulation(), { documentId: 'doc-a', records });
  const token = runOf(zero, 'doc-a')!.token;
  const steps: Array<
    readonly [
      string,
      (s: DocumentSimulationState) => DocumentSimulationState,
      (s: DocumentSimulationState) => DocumentSimulationState,
    ]
  > = [
    ['aprieta S2', (s) => baseStrike(s, 2, 8000, token), (s) => postStrike(s, 'doc-a', 2, 8000, token)],
    ['re-clic durante el pulso', (s) => baseStrike(s, 2, 8000, token), (s) => postStrike(s, 'doc-a', 2, 8000, token)],
    ['suelta S2', (s) => baseRelease(s, 2, token), (s) => releaseMomentary(s, 'doc-a', token, 2)],
    ['Stop', (s) => endAllRuns(s), (s) => endAllRuns(s)],
    ['suelta vieja tras Stop', (s) => baseRelease(s, 2, token), (s) => releaseMomentary(s, 'doc-a', token, 2)],
    ['reinicia', (s) => beginRun(s, { documentId: 'doc-a', records }), (s) => beginRun(s, { documentId: 'doc-a', records })],
    ['token viejo sobre la corrida nueva', (s) => baseRelease(s, 2, token), (s) => releaseMomentary(s, 'doc-a', token, 2)],
  ];

  let before = zero;
  let after = zero;
  for (const [name, applyBefore, applyAfter] of steps) {
    before = applyBefore(before);
    after = applyAfter(after);
    assert.deepEqual(norm(after), norm(before), `el modo single divergió en: ${name}`);
  }
});

test('un pulsador sólo se suelta en el documento que lo apretó, con token cruzado rechazado', () => {
  // El mismo dibujo abierto dos veces: los ids de registro se repiten.
  const s1 = record(3, 8000, 'S1');
  const begun = beginAllRun(emptySimulation(), {
    participants: [
      { documentId: 'a', records: [s1] },
      { documentId: 'b', records: [s1] },
    ],
  });
  const tokA = runOf(begun, 'a')!.token;
  const tokB = runOf(begun, 'b')!.token;
  let all = postStrike(begun, 'a', 3, 8000, tokA);
  all = postStrike(all, 'b', 3, 8000, tokB);
  assert.deepEqual(runOf(all, 'a')!.pressed, [3]);
  assert.deepEqual(runOf(all, 'b')!.pressed, [3]);

  // La soltada de A no toca el pulso de B, que es su propio aparato.
  const released = releaseMomentary(all, 'a', tokA, 3);
  assert.deepEqual(runOf(released, 'a')!.pressed, []);
  assert.deepEqual(runOf(released, 'b')!.pressed, [3], 'el pulso de B sigue apretado');
  assert.equal(releaseMomentary(all, 'b', tokA, 3), all, 'el token de A no suelta B');

  // Parada y arranque: una soltada agendada nunca manda sobre una corrida nueva.
  const stopped = endAllRuns(all);
  assert.deepEqual(releaseMomentary(stopped, 'a', tokA, 3), stopped, 'soltada vieja tras Stop es no-op');
  const restarted = beginAllRun(stopped, {
    participants: [
      { documentId: 'a', records: [s1] },
      { documentId: 'b', records: [s1] },
    ],
  });
  const fresh = postStrike(restarted, 'a', 3, 8000, runOf(restarted, 'a')!.token);
  assert.deepEqual(
    runOf(releaseMomentary(fresh, 'a', tokA, 3), 'a')!.pressed,
    [3],
    'el token viejo no suelta la corrida nueva',
  );

  // La falla de un miembro detiene el conjunto: la soltada ya no aplica.
  const failed = endRun(all, 'a');
  assert.deepEqual(releaseMomentary(failed, 'b', tokB, 3), failed);
});

test('un documento sin corrida no se aprieta ni se suelta', () => {
  const started = beginRun(emptySimulation(), { documentId: 'doc-a', records: [record(1, 8000)] });
  assert.equal(runOf(started, 'doc-b'), null);
  assert.equal(postStrike(started, 'doc-b', 1, 8000, null), started);

  const token = runOf(started, 'doc-a')!.token;
  const stopped = endRun(started, 'doc-a');
  assert.equal(postStrike(stopped, 'doc-a', 1, 8000, null), stopped);
  assert.equal(releaseMomentary(stopped, 'doc-a', token, 1), stopped);
});
