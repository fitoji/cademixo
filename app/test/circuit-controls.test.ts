/**
 * Detección automática de los mandos del circuito de mando.
 *
 * El card lee el dibujo comprometido: pulsadores e interruptores accionables,
 * conmutadores sueltos y lámparas. No hay lista persistida ni copia del plano:
 * si el dibujo cambia, la detección cambia con él.
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';

import { modelOfRecord, type CadeRecordModel } from '../src/model/project.ts';
import { controlLampOn, detectCircuitControls } from '../src/ui/circuit-controls.ts';

/** Registro de componente con la forma real del archivo, igual que en el Inspector. */
function record(id: number, code: number, designator: string, sheet = 0): CadeRecordModel {
  const raw = `*${id}*${code}#${designator}##1#3#5#2#4#6##*1*1*1*1*1*1*0*0*39*63*0*0*-21*-3*18*24*0*0*0*1*0*1*2#`;
  return modelOfRecord({ index: 0, id, code, at: 0, raw, fields: raw.split('#'), designator }, sheet);
}

test('detecta pulsadores, mantenidos, selectores y conmutadores como mandos', () => {
  const records = [
    record(45, 8000, '-S'),       // pulsador momentáneo
    record(46, 8010, 'S-MANT'),   // interruptor mantenido
    record(47, 8012, 'S-SEL'),    // selector
    record(44, 8018, 'S3'),       // conmutador suelto
  ];
  const detectados = detectCircuitControls(records, 0);
  assert.deepEqual(detectados.buttons.map((rec) => rec.id), [44, 45, 46, 47]);
  assert.deepEqual(detectados.lamps, []);
});

test('detecta lámparas de mando y de señalización, con o sin ranura de color', () => {
  const records = [
    record(60, 8016, '-H1'),
    record(61, 9008, '-H2'),
    record(62, 8101, '-H3'),
  ];
  const detectados = detectCircuitControls(records, 0);
  assert.deepEqual(detectados.lamps.map((rec) => rec.id), [60, 61, 62]);
  assert.deepEqual(detectados.buttons, []);
});

test('no detecta contactos, protecciones ni cables como mandos', () => {
  const records = [
    record(7, 7000, '-KM1'),      // contacto auxiliar
    record(26, 6009, 'Q1'),       // disyuntor
    { ...record(99, 8000, '-S'), kind: 'wire' } as unknown as CadeRecordModel,
  ];
  assert.deepEqual(detectCircuitControls(records, 0), { buttons: [], lamps: [] });
});

test('sólo detecta los aparatos de la hoja visible', () => {
  const records = [record(45, 8000, '-S', 0), record(60, 8016, '-H1', 1)];
  assert.deepEqual(detectCircuitControls(records, 0).buttons.map((rec) => rec.id), [45]);
  assert.deepEqual(detectCircuitControls(records, 1).lamps.map((rec) => rec.id), [60]);
});

test('la lámpara del mando se enciende con el estado accionado o con una posición', () => {
  assert.equal(controlLampOn('accionado'), true);
  assert.equal(controlLampOn('posición 1'), true);
  assert.equal(controlLampOn('posición 2'), true);
  assert.equal(controlLampOn('en reposo'), false);
  assert.equal(controlLampOn('sin corrida'), false);
  assert.equal(controlLampOn('sin acción'), false);
  assert.equal(controlLampOn(''), false);
});
