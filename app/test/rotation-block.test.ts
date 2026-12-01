/**
 * Guardia de orientación: un componente con cables no se gira ni se espeja.
 *
 * Los bornes salen de los extremos de cable, no del símbolo. Al cambiar la
 * orientación cambia la caja de conexión y algunos extremos quedan fuera: la
 * tabla y el netlist pueden perder o reasignar bornes. La UI bloquea la
 * selección completa y muestra el motivo.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../src/format/cade.ts';
import { buildProject } from '../src/model/project.ts';
import { createEditor, orientationBlock, select } from '../src/editor/state.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const MOTOR = readFileSync(join(HERE, 'fixtures/motor_con_inversion_giro.cad'), 'latin1');
const FREE = readFileSync(join(HERE, '../samples/rotacion/automaticoin.cad'), 'latin1');

const idOf = (text: string, code: number, index = 0): number => {
  const ids = buildProject(parse(text))
    .records.filter((rec) => rec.kind === 'component' && rec.code === code)
    .map((rec) => rec.id);
  assert.ok(ids[index] !== undefined, `falta un componente ${code}`);
  return ids[index]!;
};

test('un componente con cables bloquea y devuelve su designador', () => {
  const state = select(createEditor(MOTOR), [idOf(MOTOR, 2001)]);
  assert.equal(orientationBlock(state), 'K1M');
});

test('un componente sin cables no bloquea', () => {
  const state = select(createEditor(FREE), [idOf(FREE, 6001)]);
  assert.equal(orientationBlock(state), null);
});

test('la selección es atómica: si uno tiene cables, no gira ninguno', () => {
  const connected = idOf(MOTOR, 2001, 0);
  const other = idOf(MOTOR, 2001, 1);
  const state = select(createEditor(MOTOR), [connected, other]);
  assert.equal(orientationBlock(state), 'K1M');

  const freeA = idOf(FREE, 6001, 0);
  const freeB = idOf(FREE, 6001, 1);
  assert.equal(orientationBlock(select(createEditor(FREE), [freeA, freeB])), null);
});

test('sin selección no hay bloqueo', () => {
  assert.equal(orientationBlock(createEditor(MOTOR)), null);
});
