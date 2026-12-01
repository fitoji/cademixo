/**
 * Reutilizar la red del documento en `circuitFrom` no puede cambiar el
 * circuito: el indicador de alimentación del pie y el arranque dependen de que
 * el resultado sea idéntico al que se obtiene construyendo la red desde cero.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createEditor, projectOf } from '../src/editor/state.ts';
import { buildNetwork } from '../src/editor/network.ts';
import { circuitFrom } from '../src/sim/circuit.ts';
import { buildCircuit } from '../src/engine/runtime.ts';
import { TypeScriptEngine } from '../src/engine/runtime.ts';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const FIXTURE = readFileSync(join(FIXTURES, 'motor_con_inversion_giro.cad'), 'latin1');

test('circuitFrom con la red del documento arma el mismo circuito que sin ella', () => {
  const records = projectOf(createEditor(FIXTURE)).records;
  const network = buildNetwork(records);
  const open = new Set<number>();

  const own = circuitFrom(records, { openRecords: open });
  const reused = circuitFrom(records, { openRecords: open, network });

  assert.ok(own !== null && reused !== null, 'el fixture tiene alimentación');
  assert.deepEqual(reused.netlist, own.netlist, 'el netlist es idéntico');
  assert.deepEqual(reused.circuit, own.circuit, 'el circuito resuelto es idéntico');
});

test('buildCircuit acepta la red del documento y devuelve el mismo circuito', () => {
  const records = projectOf(createEditor(FIXTURE)).records;
  const open = new Set<number>();
  const own = buildCircuit({ records, openRecords: open });
  const reused = buildCircuit({ records, openRecords: open }, buildNetwork(records));

  assert.ok(own !== null && reused !== null);
  assert.deepEqual(reused.netlist, own.netlist);
});

test('sin alimentación el circuito sigue siendo nulo, con o sin red reutilizada', () => {
  const records = projectOf(createEditor(FIXTURE)).records;
  const network = buildNetwork(records);
  // Abrir todas las protecciones no alcanza para quitar la alimentación; se
  // comprueba el contrato: la red reutilizada no convierte un nulo en circuito.
  const open = new Set(records.filter((r) => r.kind === 'component').map((r) => r.id));
  const own = circuitFrom(records, { openRecords: open });
  const reused = circuitFrom(records, { openRecords: open, network });

  assert.equal(reused === null, own === null, 'la decisión de alimentación no cambia');
});

test('el motor TS reutiliza la red del documento que le provee la app', () => {
  const records = projectOf(createEditor(FIXTURE)).records;
  const network = buildNetwork(records);
  const engine = new TypeScriptEngine({ network: () => network });

  const built = engine.buildCircuit({ records, openRecords: new Set<number>() });

  assert.ok(built !== null, 'el fixture tiene alimentación');
  // La identidad de la proyección prueba que se reutilizó y no se reconstruyó.
  assert.equal(built.netlist.nodes, network.nodes);
  assert.equal(built.netlist.segments, network.segments);
});

test('el motor TS sin red provista sigue armando el circuito', () => {
  const records = projectOf(createEditor(FIXTURE)).records;
  const engine = new TypeScriptEngine();

  const built = engine.buildCircuit({ records, openRecords: new Set<number>() });

  assert.ok(built !== null, 'el fixture tiene alimentación');
});
