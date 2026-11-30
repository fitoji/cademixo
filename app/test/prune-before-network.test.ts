/**
 * La poda compara la conectividad antes/después; no necesita reconstruir la red
 * del «antes» si la última edición confirmada la dejó para ese mismo texto.
 * La comparación no se elimina: sólo se reutiliza la red.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { applyDrag, createEditor, select } from '../src/editor/state.ts';
import { resetTiming, setTimingEnabled, timingSnapshot } from '../src/editor/perf.ts';

const FIXTURE = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'motor_con_inversion_giro.cad'),
  'latin1',
);
const K2M = 55;

function measure(fn: () => unknown) {
  setTimingEnabled(true);
  resetTiming();
  try {
    fn();
    return timingSnapshot();
  } finally {
    setTimingEnabled(false);
  }
}

test('la poda reutiliza la red del «antes» que dejó la edición anterior', () => {
  const first = applyDrag(select(createEditor(FIXTURE), [K2M]), { kind: 'move', dx: 6, dy: 0 }, 'actual');
  const timing = measure(() => applyDrag(first, { kind: 'move', dx: 6, dy: 0 }, 'actual'));

  assert.equal(timing.networks['poda-antes'], undefined, 'no reconstruye la red previa');
  assert.ok(timing.networks['poda-despues'], 'la red del «después» se sigue construyendo');
});

test('sin red previa para ese texto la poda la construye como siempre', () => {
  const state = select(createEditor(FIXTURE), [K2M]);
  const timing = measure(() => applyDrag(state, { kind: 'move', dx: 6, dy: 0 }, 'actual'));

  assert.ok(timing.networks['poda-antes'], 'la primera edición del texto no tiene red que reutilizar');
});

test('la comparación de conectividad sigue igual con la red reutilizada', () => {
  const first = applyDrag(select(createEditor(FIXTURE), [K2M]), { kind: 'move', dx: 6, dy: 0 }, 'actual');
  const reused = applyDrag(first, { kind: 'move', dx: 6, dy: 0 }, 'actual');
  const fresh = applyDrag(select(createEditor(first.text), [K2M]), { kind: 'move', dx: 6, dy: 0 }, 'actual');

  assert.equal(reused.text, fresh.text, 'el texto confirmado es idéntico');
});
