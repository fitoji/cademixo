/**
 * Controles fijados: guardia compartida por el panel y el Inspector.
 *
 * La misma función decide si un control se puede fijar y si un fijado todavía
 * se puede accionar. Los casos que importan son los rechazos: una protección no
 * es un mando del borde, el contacto auxiliar de una protección sigue al
 * aparato, y un id repetido no se resuelve eligiendo el primero.
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';

import { modelOfRecord, type CadeRecordModel } from '../src/model/project.ts';
import {
  PIN_REJECTION_TEXT,
  controlStateText,
  pinOf,
  pinRejection,
  pinnedLabel,
  resolvePinned,
  sameControl,
} from '../src/ui/pinned-controls.ts';

/**
 * Registro de componente con la forma real del archivo: seis bornes y bloque de
 * geometría. `modelOfRecord` decide el tipo por código, igual que al abrir un
 * plano, así que la guardia se prueba sobre modelos y no sobre literales.
 */
function record(id: number, code: number, designator: string, sheet = 0): CadeRecordModel {
  const raw = `*${id}*${code}#${designator}##1#3#5#2#4#6##*1*1*1*1*1*1*0*0*39*63*0*0*-21*-3*18*24*0*0*0*1*0*1*2#`;
  return modelOfRecord({ index: 0, id, code, at: 0, raw, fields: raw.split('#'), designator }, sheet);
}

test('un pulsador momentáneo se fija y resuelve el único registro comprometido', () => {
  // 8000 es «Contacto pulsador»: se acciona y vuelve solo.
  const pulsador = record(45, 8000, '-S');
  const records = [record(26, 6009, 'Q1'), pulsador];

  assert.equal(pinRejection(records, pulsador), null);
  const resuelto = resolvePinned(records, pinOf(pulsador));
  assert.equal(resuelto.ok, true);
  assert.equal(resuelto.ok && resuelto.record.id, 45);
});

test('un interruptor mantenido de la familia presionable también se fija', () => {
  // 8008-8011 son «Contacto interruptor»: quedan donde el usuario los deja.
  const mantenido = record(46, 8010, 'S-MANT');
  assert.equal(pinRejection([mantenido], mantenido), null);
});

test('un selector suelto se fija; el auxiliar ligado a una protección no', () => {
  const suelto = record(44, 8018, 'S3');
  assert.equal(pinRejection([suelto], suelto), null);

  // Mismo código, pero comparte designador con el disyuntor: es su auxiliar.
  const disyuntor = record(23, 6009, 'Q1');
  const auxiliar = record(2, 8018, 'Q1');
  assert.equal(pinRejection([disyuntor, auxiliar], auxiliar), 'auxiliar-ligado');
  assert.equal(pinRejection([disyuntor, auxiliar], disyuntor), 'proteccion');
});

test('una protección no se fija: se acciona en el esquema', () => {
  const disyuntor = record(26, 6009, 'Q1');
  assert.equal(pinRejection([disyuntor], disyuntor), 'proteccion');
  assert.equal(PIN_REJECTION_TEXT.proteccion, 'es una protección: se acciona en el esquema');
});

test('un contacto sin acción, un código desconocido y un cable se rechazan', () => {
  const contacto = record(7, 7000, '-KM1');
  assert.equal(pinRejection([contacto], contacto), 'sin-accion');

  const desconocido = record(9, 99001, '-X9');
  assert.equal(desconocido.kind, 'unknown');
  assert.equal(pinRejection([desconocido], desconocido), 'no-componente');

  const cable = record(1, 4000, '');
  assert.equal(cable.kind, 'connection');
  assert.equal(pinRejection([cable], cable), 'no-componente');
});

test('sin designador no hay identidad estable: el control no se fija', () => {
  const anonimo = record(51, 8000, '');
  assert.equal(pinRejection([anonimo], anonimo), 'sin-designador');
});

test('la resolución exige exactamente un registro con la misma identidad', () => {
  const pulsador = record(45, 8000, '-S');
  const pin = pinOf(pulsador);

  // Cero: el aparato ya no está en el dibujo.
  assert.deepEqual(resolvePinned([record(26, 6009, 'Q1')], pin), {
    ok: false,
    reason: 'sin-registro',
  });

  // Dos con el mismo id: no hay forma de saber cuál se quiere.
  assert.deepEqual(resolvePinned([pulsador, { ...pulsador, sheet: 1 }], pin), {
    ok: false,
    reason: 'ambiguo',
  });

  // Mismo id pero otra identidad (id reusado o registro retargeteado).
  assert.deepEqual(resolvePinned([record(45, 8000, '-S2')], pin), {
    ok: false,
    reason: 'sin-registro',
  });
  assert.deepEqual(resolvePinned([record(45, 8009, '-S')], pin), {
    ok: false,
    reason: 'sin-registro',
  });
  assert.deepEqual(resolvePinned([record(45, 8018, '-S')], pin), {
    ok: false,
    reason: 'sin-registro',
  });
});

test('la guardia se repite al accionar: un control que dejó de ser elegible no resuelve', () => {
  const cambio = record(44, 8018, 'S3');
  const pin = pinOf(cambio);
  assert.equal(resolvePinned([cambio], pin).ok, true);

  // Editar el dibujo no basta para confiar en lo fijado: si ahora comparte
  // designador con una protección, el auxiliar deja de ser accionable.
  const conProteccion = [record(60, 6009, 'S3'), cambio];
  assert.deepEqual(resolvePinned(conProteccion, pin), { ok: false, reason: 'auxiliar-ligado' });
});

test('la etiqueta es única y agrega hoja cuando el designador se repite', () => {
  const unico = record(45, 8000, '-S');
  assert.equal(pinnedLabel([unico, record(26, 6009, 'Q1')], unico), '-S');

  // Cuatro pulsadores «-S» en la misma hoja: el rótulo necesita el registro.
  const repetido = record(48, 8001, '-S');
  const records = [record(45, 8000, '-S'), record(47, 8001, '-S', 1), repetido];
  const etiquetas = records.map((rec) => pinnedLabel(records, rec));
  assert.equal(new Set(etiquetas).size, records.length);
  assert.match(etiquetas[0]!, /^-S · hoja 1 · registro 45$/);
  assert.match(etiquetas[1]!, /^-S · hoja 2 · registro 47$/);
  assert.match(etiquetas[2]!, /^-S · hoja 1 · registro 48$/);

  // Sin designador (un fijado viejo) el rótulo sigue siendo verificable.
  assert.equal(pinnedLabel([record(51, 8000, '')], record(51, 8000, '')), 'Componente 51');
});

test('el estado del control sale de la entrada de simulación vigente', () => {
  const pulsador = record(45, 8000, '-S');
  const cambio = record(44, 8018, 'S3');
  const contexto = {
    running: true,
    pressed: new Set([45]),
    positions: { 44: 1 } as Record<string, number>,
  };

  assert.equal(controlStateText(pulsador, contexto), 'accionado');
  assert.equal(controlStateText(pulsador, { ...contexto, pressed: new Set<number>() }), 'en reposo');
  assert.equal(controlStateText(cambio, contexto), 'posición 2');
  assert.equal(controlStateText(cambio, { ...contexto, positions: {} }), 'posición 1');
  // Sin corrida no se inventa un estado: no es un reposo medido.
  assert.equal(controlStateText(pulsador, { ...contexto, running: false }), 'sin corrida');
  // Un registro que ya no es accionable no declara posición.
  assert.equal(controlStateText(record(7, 7000, '-KM1'), contexto), 'sin acción');
});

test('la identidad de un fijado son su registro, su código y su designador', () => {
  const pulsador = record(45, 8000, '-S');
  assert.equal(sameControl(pinOf(pulsador), { recordId: 45, code: 8000, designator: '-S' }), true);
  assert.equal(sameControl(pinOf(pulsador), { recordId: 45, code: 8000, designator: '-S2' }), false);
  assert.equal(sameControl(pinOf(pulsador), { recordId: 46, code: 8000, designator: '-S' }), false);
});
