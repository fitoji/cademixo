/**
 * Conexiones del componente seleccionado (011, slice 3).
 *
 * Dos clases de prueba, separadas a propósito:
 *
 *  1. **destinos legítimos de navegación**: con fixtures reales, un par es un
 *     borne de OTRO registro en la MISMA fila de la tabla de conexiones. Mismo
 *     circuito con otra red no es un par, y dos bornes de la misma pieza
 *     tampoco. La identidad del par se resuelve con el registro y con su hoja.
 *  2. **pruebas negativas de red**: coordenadas y rótulos iguales en hojas
 *     distintas no crean un par, aunque el dibujo de las dos páginas sea
 *     idéntico.
 *
 * Los casos con archivo salen de los fixtures de siempre; el de las dos hojas
 * iguales se arma en memoria porque ningún fixture repite un dibujo en otra
 * página, y lo que hay que probar es justamente que la red no los una.
 */

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from '../src/format/cade.ts';
import { buildProject, modelOfRecord, type CadeRecordModel } from '../src/model/project.ts';
import { buildNetwork } from '../src/editor/network.ts';
import {
  buildComponentConnections,
  canLocatePeer,
  connectionsOf,
  peerNote,
  type ComponentConnections,
  type ComponentConnectionsTopology,
  type ConnectionPeer,
} from '../src/ui/component-connection-rows.ts';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

function load(name: string): { records: CadeRecordModel[]; network: ReturnType<typeof buildNetwork> } {
  const project = buildProject(parse(readFileSync(join(FIXTURES, name), 'latin1')));
  return { records: project.records, network: buildNetwork(project.records, 'test') };
}

function entryOf(topology: ComponentConnectionsTopology, recordId: number): ComponentConnections {
  const entry = topology.entries.find((candidate) => candidate.recordId === recordId);
  assert.ok(entry, `falta la entrada del registro ${recordId}`);
  return entry;
}

/** Redes leídas como las lee el panel: qué bornes propios y qué pares. */
const resume = (entry: ComponentConnections) =>
  entry.rows.map((row) => ({ net: row.net, kind: row.circuitKind, pins: row.pins, peers: row.peers.map((peer) => peer.label) }));

const peerIds = (entry: ComponentConnections): number[] =>
  entry.rows.flatMap((row) =>
    row.peers.map((peer) => (peer.identity.kind === 'unico' ? peer.identity.recordId : -1)),
  );

// --- Destinos legítimos de navegación -------------------------------------

test('un par es un borne de otro registro en la misma fila de la tabla', () => {
  const { records, network } = load('motor_con_inversion_giro.cad');
  const topology = buildComponentConnections(records, network);

  // S0, el pulsador de marcha: sus dos bornes caen en redes distintas del mando.
  const s0 = entryOf(topology, 4);
  assert.equal(s0.designator, 'S0');
  assert.equal(s0.sheet, 0);
  assert.deepEqual(resume(s0), [
    { net: 1, kind: 'mando', pins: ['11'], peers: ['98Q1'] },
    { net: 0, kind: 'mando', pins: ['12'], peers: ['11K2M', '11K1M', 'X1H1'] },
  ]);

  // El par trae el rótulo real, la coordenada del modelo y su identidad.
  const par = s0.rows[0]!.peers[0]!;
  assert.deepEqual(par.identity, { kind: 'unico', recordId: 2, sheet: 0 });
  assert.equal(par.pin, '98');
  assert.deepEqual([par.x, par.y], [66, 90]);
  assert.equal(par.supply, false);
  assert.equal(canLocatePeer(par), true);
  assert.equal(peerNote(par, s0.sheet), null);
});

test('el mismo circuito en otra red no es un par', () => {
  const { records, network } = load('motor_con_inversion_giro.cad');
  const topology = buildComponentConnections(records, network);

  const s0 = entryOf(topology, 4);
  const s1 = entryOf(topology, 3);
  // S1 comparte el circuito de mando con S0…
  assert.deepEqual(s1.rows.map((row) => row.circuitKind), ['mando', 'mando']);
  // …pero no comparte ninguna red: no es un par, y S0 no lo lista.
  const redesS0 = new Set(s0.rows.map((row) => row.net));
  assert.deepEqual(s1.rows.filter((row) => redesS0.has(row.net)), []);
  assert.ok(!peerIds(s0).includes(3), 'S1 no está unido a ningún borne de S0');
});
