import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from '../src/format/cade.ts';
import { buildProject, roundTrips, textBoxOf } from '../src/model/project.ts';

/**
 * Etiquetas de texto libre (código 8), medidas contra CADe_SIMU V4 sobre
 * `arranque-paro-motor-3f.cad`, el único fixture con textos.
 *
 * El registro guarda la caja del renglón en el mismo bloque de geometría que un
 * componente (`x1,y1`–`x2,y2`), el texto pegado tras el último '#' y el peso
 * de la fuente en el campo 20 (700 = negrita). El alto de la caja es el tamaño:
 * en pantalla, a 5 px por unidad, la tinta arranca en `x1` y mide `y2-y1`.
 */
const fixture = readFileSync(new URL('./fixtures/arranque-paro-motor-3f.cad', import.meta.url), 'utf8');

test('las etiquetas de texto libre conservan su cadena y su caja', () => {
  const labels = buildProject(parse(fixture)).records.filter((r) => r.kind === 'text');
  assert.equal(labels.length, 3);
  assert.deepEqual(
    labels.map((r) => r.text.trim()),
    ['ARRANQUE Y PARO DE UN MOTOR 3F', 'CIRCUITO DE POTENCIA', 'CIRCUITO DE CONTROL'],
  );
  assert.deepEqual(
    labels.map(textBoxOf),
    [
      { x: 90, y: 33, w: 108, h: 7 },
      { x: 9, y: 48, w: 75, h: 7 },
      { x: 126, y: 48, w: 72, h: 7 },
    ],
  );
});

test('el peso de la fuente sale del campo 20 del bloque', () => {
  const labels = buildProject(parse(fixture)).records.filter((r) => r.kind === 'text');
  for (const label of labels) {
    assert.equal(label.geometry.length, 23);
    assert.equal(label.geometry[20], 700);
  }
});

test('un texto sin caja no inventa posición', () => {
  const plain = parse('CADe_SIMU*0*8### 0# 0# 0# 0# 0# 0# 0# 0*0#HOLA');
  const [label] = buildProject(plain).records;
  assert.equal(label?.kind, 'text');
  assert.equal(label?.text, 'HOLA');
  assert.equal(textBoxOf(label!), null);
});

test('el fixture sigue haciendo round-trip byte a byte', () => {
  assert.equal(roundTrips(fixture), true);
});
