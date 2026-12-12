import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SimulationResult } from '../src/engine/index.ts';
import type { CadeRecordModel, Project } from '../src/model/project.ts';
import {
  closedContactsOf,
  liveRecordsOf,
  motorDirectionsOf,
} from '../src/ui/simulation-view.ts';

const rec = (id: number, code: number, designator: string): CadeRecordModel =>
  ({ id, code, kind: 'component', designator, pins: [] }) as unknown as CadeRecordModel;

const projectOf = (...records: CadeRecordModel[]): Project => ({ records }) as unknown as Project;

const resultOf = (partial: Partial<SimulationResult>): SimulationResult =>
  ({ energized: [], loads: [], closed: [], motorDirections: [], ...partial }) as unknown as SimulationResult;

test('liveRecordsOf: sin simulación o sin proyecto no hay registros vivos', () => {
  assert.equal(liveRecordsOf(null, projectOf(rec(1, 7000, 'KM1'))).size, 0);
  assert.equal(liveRecordsOf(resultOf({}), null).size, 0);
});

test('liveRecordsOf: cuenta aparatos energizados y cargas por id de registro', () => {
  const project = projectOf(rec(1, 7000, 'KM1'), rec(2, 9008, 'H1'), rec(3, 7000, 'KM2'));
  const live = liveRecordsOf(resultOf({ energized: ['KM1'], loads: ['2:0-1'] }), project);
  assert.deepEqual([...live].sort(), [1, 2]);
});

test('liveRecordsOf: un registro sin designador se identifica por su id', () => {
  const project = projectOf(rec(5, 9008, ''));
  assert.deepEqual([...liveRecordsOf(resultOf({ energized: ['#id:5'] }), project)], [5]);
});

test('motorDirectionsOf: mapea recordId a sentido y vacío sin simulación', () => {
  assert.equal(motorDirectionsOf(null).size, 0);
  const map = motorDirectionsOf(
    resultOf({ motorDirections: [{ recordId: 4, direction: -1 }, { recordId: 9, direction: 1 }] as never }),
  );
  assert.equal(map.get(4), -1);
  assert.equal(map.get(9), 1);
});

test('closedContactsOf: un NA 7000 cierra con su aparato energizado y un NC 7001 se abre', () => {
  const project = projectOf(rec(1, 7000, 'KM1'), rec(2, 7001, 'KM1'), rec(3, 7000, 'KM2'), rec(4, 7001, 'KM2'));
  const closed = closedContactsOf(resultOf({ energized: ['KM1'], closed: ['2'] }), project, {}, null);
  assert.equal(closed.has(1), true, 'NA de KM1 energizado');
  assert.equal(closed.has(2), false, 'NC de KM1 energizado se abre aunque el solver lo informe');
  assert.equal(closed.has(3), false, 'NA de KM2 sin energizar');
  assert.equal(closed.has(4), true, 'NC de KM2 sin energizar');
});

test('closedContactsOf: sin simulación no hay contactos cerrados', () => {
  assert.equal(closedContactsOf(null, projectOf(rec(1, 7001, 'KM1')), {}, null).size, 0);
});
