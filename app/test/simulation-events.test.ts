/**
 * Registro de simulación: eventos observados de una corrida con reloj inyectado.
 *
 * El registro no mide electricidad ni adivina causas: anota transiciones que la
 * aplicación ya aceptó (energizado, desenergizado, protección disparada, falla
 * real) y un único motivo de fin. Nada de acá inventa flancos que el motor no
 * produjo.
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';

import {
  MAX_EVENTS,
  beginLog,
  endLog,
  observeSample,
  type SimulationEventLog,
  type SimulationEventTarget,
} from '../src/ui/simulation-events.ts';

/** Resolución de ids a rótulos: en la app sale del proyecto, acá es una tabla. */
const TABLA: Record<string, SimulationEventTarget> = {
  '-K1': { recordId: 12, designator: '-K1', sheet: 1, label: 'Contactor -K1' },
  '-H1': { recordId: 18, designator: '-H1', sheet: 1, label: 'Lámpara -H1' },
  '-F1': { recordId: 4, designator: '-F1', sheet: 2, label: 'Protección -F1' },
};

function resolver(id: string): SimulationEventTarget | null {
  return TABLA[id] ?? null;
}

function muestra(energized: string[], tripped: string[] = []) {
  return { energized, tripped, fault: null };
}

function kinds(log: SimulationEventLog): string[] {
  return log.events.map((event) => event.kind);
}

test('el arranque abre el registro con un único evento y toma el estado inicial como base', () => {
  const log = beginLog(1000, muestra(['-K1']));

  assert.deepEqual(kinds(log), ['inicio']);
  assert.equal(log.events[0]!.ms, 0);
  assert.equal(log.events[0]!.seq, 1);
  // Lo ya energizado al arrancar es estado, no transición: no inventa filas.
  assert.deepEqual(log.energized, ['-K1']);
  assert.equal(log.omitted, 0);
});

test('una transición nueva se anota con sus milisegundos y su rótulo resuelto', () => {
  const start = beginLog(1000, muestra([]));
  const log = observeSample(start, muestra(['-K1']), 1425, resolver);

  assert.deepEqual(kinds(log), ['inicio', 'energizado']);
  const evento = log.events[1]!;
  assert.equal(evento.ms, 425);
  assert.equal(evento.seq, 2);
  assert.deepEqual(evento.target, TABLA['-K1']);
});

test('desenergizar también es un evento, y el orden dentro de la muestra es estable', () => {
  const start = beginLog(0, muestra(['-K1']));
  const encendido = observeSample(start, muestra(['-K1', '-H1']), 10, resolver);
  const apagado = observeSample(encendido, muestra([]), 20, resolver);

  assert.deepEqual(kinds(apagado), ['inicio', 'energizado', 'desenergizado', 'desenergizado']);
  // Orden determinista por id de registro, no por orden de aparición.
  assert.deepEqual(
    apagado.events.slice(2).map((event) => event.target?.recordId),
    [12, 18],
  );
});

test('un frame repetido no sintetiza flancos', () => {
  const start = beginLog(0, muestra(['-K1']));
  const uno = observeSample(start, muestra(['-K1']), 10, resolver);
  const dos = observeSample(uno, muestra(['-K1']), 20, resolver);
  const tres = observeSample(dos, muestra(['-K1']), 30, resolver);

  assert.equal(tres.events.length, 1);
  assert.deepEqual(kinds(tres), ['inicio']);
});

test('un frame sin resultado no toca el registro', () => {
  const start = beginLog(0, muestra(['-K1']));
  const conEvento = observeSample(start, muestra(['-K1', '-H1']), 10, resolver);
  const sinPaso = observeSample(conEvento, null, 20, resolver);

  assert.deepEqual(sinPaso, conEvento);
});

test('la protección disparada y la falla real quedan al final de la muestra', () => {
  const start = beginLog(0, muestra([]));
  const log = observeSample(
    start,
    { energized: ['-H1'], tripped: ['-F1'], fault: { detail: 'cortocircuito entre fases' } },
    50,
    resolver,
  );

  assert.deepEqual(kinds(log).slice(1), ['proteccion', 'energizado', 'falla']);
  assert.deepEqual(log.tripped, ['-F1']);
  assert.equal(log.events.at(-1)!.detail, 'cortocircuito entre fases');
});

test('el motivo de fin se anota una sola vez y distingue transporte de falla', () => {
  const start = beginLog(0, muestra([]));
  const detenido = endLog(start, 'detenido', 100, resolver);
  const otraVez = endLog(detenido, 'transporte', 200, resolver);

  assert.deepEqual(kinds(detenido), ['inicio', 'fin']);
  assert.equal(detenido.events.at(-1)!.detail, 'Simulación detenida');
  // Un segundo fin no reescribe el motivo real.
  assert.deepEqual(otraVez, detenido);
});

test('un id sin rótulo verificable queda informativo, no se descarta ni se adivina', () => {
  const start = beginLog(0, muestra([]));
  const log = observeSample(start, muestra(['9']), 10, resolver);

  assert.deepEqual(kinds(log), ['inicio', 'energizado']);
  assert.equal(log.events[1]!.target, null);
  assert.match(log.events[1]!.detail, /9/);
});

test(`el registro conserva los últimos ${MAX_EVENTS} eventos y declara los omitidos`, () => {
  let log = beginLog(0, muestra([]));
  for (let i = 0; i < MAX_EVENTS + 25; i += 1) {
    const encendido = i % 2 === 0;
    log = observeSample(log, muestra(encendido ? ['-K1'] : []), i, resolver);
  }

  assert.equal(log.events.length, MAX_EVENTS);
  assert.equal(log.omitted, 26);
  // El más viejo es el que se descartó primero: sobrevive lo reciente.
  assert.equal(log.events.at(-1)!.ms, MAX_EVENTS + 24);
  assert.equal(log.events[0]!.seq, log.events.at(-1)!.seq - MAX_EVENTS + 1);
});

test('un arranque nuevo descarta el registro anterior y reinicia secuencia y origen', () => {
  const viejo = observeSample(beginLog(1000, muestra([])), muestra(['-K1']), 1200, resolver);
  const nuevo = beginLog(5000, muestra(['-H1']));

  assert.deepEqual(kinds(nuevo), ['inicio']);
  assert.equal(nuevo.events[0]!.ms, 0);
  assert.equal(nuevo.events[0]!.seq, 1);
  assert.equal(viejo.events.length, 2);
});
