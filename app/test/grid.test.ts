import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GRID_BASE, GRID_LADDER, MIN_CELL_PX, gridPattern } from '../src/ui/grid.ts';

/**
 * El plano no tiene grilla propia: CADe direcciona bornes, vértices de cable y
 * posiciones de aparato en múltiplos de 3 unidades. Una malla que no sea
 * múltiplo de ese paso nunca coincide con lo que se dibuja encima.
 */
test('la grilla siempre cae sobre la grilla del formato', () => {
  const zooms = [0.25, 0.5, 0.82, 1, 2, 3.48, 6.19, 9.09, 16, 24];
  for (const k of zooms) {
    const g = gridPattern(k);
    assert.equal(g.minor % GRID_BASE, 0, `celda menor ${g.minor} no es múltiplo de ${GRID_BASE} en k=${k}`);
    assert.equal(g.major % g.minor, 0, `celda mayor ${g.major} no es múltiplo de la menor en k=${k}`);
    assert.equal(g.major / g.minor, GRID_LADDER, `la mayor no está a ${GRID_LADDER}× de la menor en k=${k}`);
  }
});

test('la celda menor nunca baja del mínimo legible', () => {
  for (const k of [0.25, 0.5, 1, 2, 3.48, 6.19, 12, 24]) {
    const g = gridPattern(k);
    assert.ok(g.minor * k >= MIN_CELL_PX, `celda de ${(g.minor * k).toFixed(2)}px en k=${k}`);
    // La escalera no salta más de lo necesario: el nivel anterior ya no servía.
    const finer = g.minor / GRID_LADDER;
    assert.ok(finer < GRID_BASE || finer * k < MIN_CELL_PX, `el paso ${finer} ya era legible en k=${k}`);
  }
});

test('al alejar el zoom la malla se hace más gruesa, nunca más fina', () => {
  const zooms = [24, 12, 6, 3, 1, 0.5, 0.25];
  let previous = gridPattern(zooms[0]!).minor;
  for (const k of zooms) {
    const { minor } = gridPattern(k);
    assert.ok(minor >= previous - 1e-9, `la malla se afinó al alejar: k=${k} da ${minor}`);
    previous = minor;
  }
});

test('el encuadre inicial conserva la celda del formato', () => {
  // fit() deja el plano del motor de ejemplo alrededor de 3.5×.
  assert.deepEqual(gridPattern(3.480952380952381), { minor: GRID_BASE, major: GRID_BASE * GRID_LADDER });
});
