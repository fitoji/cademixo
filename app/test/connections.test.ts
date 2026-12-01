/**
 * Tabla de conexiones: una fila por red, en el orden en que se lee el plano, y
 * una tabla por circuito (mando y fuerza no se mezclan).
 *
 * Los casos salen de los fixtures reales: la mini inversión tiene un solo
 * circuito de mando; el motor con inversión y el arranque tienen, además, la
 * fuerza con su motor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../src/format/cade.ts';
import { buildProject } from '../src/model/project.ts';
import { buildConnections, type ConnectionCircuit } from '../src/sim/connections.ts';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

function load(name: string) {
  return buildProject(parse(readFileSync(join(FIXTURES, name), 'latin1'))).records;
}

const labelsOf = (circuit: ConnectionCircuit) =>
  circuit.rows.map((row) => row.terminals.map((terminal) => terminal.label));

const circuitOf = (circuits: ConnectionCircuit[], kind: ConnectionCircuit['kind']) => {
  const circuit = circuits.find((candidate) => candidate.kind === kind);
  assert.ok(circuit, `falta el circuito ${kind}`);
  return circuit;
};

test('cada fila es una red con al menos dos bornes y sin puntos de accionamiento', () => {
  for (const name of ['inversion-giro-mini.cade', 'arranque-paro-motor-3f.cad', 'motor_con_inversion_giro.cad']) {
    const circuits = buildConnections(load(name));
    assert.ok(circuits.length > 0, `${name}: sin circuitos`);
    for (const circuit of circuits) {
      assert.ok(circuit.rows.length > 0, `${name}: circuito vacío`);
      for (const row of circuit.rows) {
        assert.ok(row.terminals.length >= 2, `${name}: fila de un solo borne`);
        for (const terminal of row.terminals) {
          assert.ok(terminal.label.trim() !== '', `${name}: celda vacía`);
          assert.ok(!terminal.label.includes('∅'), `${name}: se coló un punto sin rótulo`);
        }
      }
    }
  }
});

test('un plano de mando solo produce un circuito y rotula la alimentación por código', () => {
  const circuits = buildConnections(load('inversion-giro-mini.cade'));
  assert.equal(circuits.length, 1);
  const mando = circuitOf(circuits, 'mando');
  assert.deepEqual(mando.supplies, ['L', 'N']);

  // En el archivo los símbolos se llaman -X1 y -X2; la tabla muestra L y N.
  const labels = labelsOf(mando);
  assert.deepEqual(labels[0], ['L', '11-S0']);
  assert.deepEqual(labels.at(-1), ['N', 'A2-KM1', 'A2-KM2']);
  assert.ok(!labels.flat().includes('-X1'));
  assert.ok(!labels.flat().includes('-X2'));
});

test('el retorno queda al final aunque su primer borne esté arriba en el dibujo', () => {
  const mando = circuitOf(buildConnections(load('motor_con_inversion_giro.cad')), 'mando');
  const last = mando.rows.at(-1)!;
  assert.ok(last.terminals.some((terminal) => terminal.label === '2F1'));
  assert.ok(last.terminals.some((terminal) => terminal.label === 'A2K1M'));
  assert.ok(last.terminals.some((terminal) => terminal.label === 'X2H1'));
});

test('el mando agrupa los bornes como en la tabla dibujada', () => {
  const mando = circuitOf(buildConnections(load('motor_con_inversion_giro.cad')), 'mando');
  const rowOf = (label: string) => {
    const row = mando.rows.find((candidate) =>
      candidate.terminals.some((terminal) => terminal.label === label),
    );
    assert.ok(row, `falta la fila de ${label}`);
    return row;
  };

  assert.deepEqual(
    rowOf('95Q1').terminals.map((terminal) => terminal.label),
    ['4F1', '95Q1', '97Q1'],
  );
  assert.deepEqual(
    rowOf('96Q1').terminals.map((terminal) => terminal.label),
    ['96Q1', 'X1H2'],
  );
  assert.deepEqual(
    rowOf('98Q1').terminals.map((terminal) => terminal.label),
    ['98Q1', '11S0'],
  );
});

test('mando y fuerza son tablas separadas: no se cruzan sus bornes', () => {
  const circuits = buildConnections(load('motor_con_inversion_giro.cad'));
  assert.equal(circuits.length, 2);

  const mando = circuitOf(circuits, 'mando');
  const fuerza = circuitOf(circuits, 'fuerza');

  const mandoLabels = labelsOf(mando).flat();
  const fuerzaLabels = labelsOf(fuerza).flat();

  // La fuerza tiene el motor y sus contactos; el mando tiene los pulsadores.
  assert.ok(fuerzaLabels.includes('U1M1'));
  assert.ok(fuerzaLabels.includes('1Q1'));
  assert.ok(mandoLabels.includes('11S0'));
  assert.ok(!mandoLabels.includes('U1M1'));
  assert.ok(!fuerzaLabels.includes('11S0'));
});

test('el arranque separa la fuerza (motor) del mando (L…N)', () => {
  const circuits = buildConnections(load('arranque-paro-motor-3f.cad'));
  assert.equal(circuits.length, 2);

  const fuerza = circuitOf(circuits, 'fuerza');
  const mando = circuitOf(circuits, 'mando');
  assert.ok(labelsOf(fuerza).flat().includes('U1-M1'));
  assert.deepEqual(mando.supplies, ['L', 'N']);

  const at = (label: string) => {
    const index = mando.rows.findIndex((row) =>
      row.terminals.some((terminal) => terminal.label === label),
    );
    assert.ok(index >= 0, `falta la fila de ${label}`);
    return index;
  };
  // Mando en escalera: la protección, el paro, la marcha y la bobina, en ese orden.
  assert.ok(at('95-F') < at('12PARO'));
  assert.ok(at('12PARO') < at('14STAR'));
  assert.ok(at('14STAR') < at('A2-KM1'));
});

test('la tabla es determinista y vacía sin registros', () => {
  const records = load('inversion-giro-mini.cade');
  assert.deepEqual(buildConnections(records), buildConnections(records));
  assert.deepEqual(buildConnections([]), []);
});
