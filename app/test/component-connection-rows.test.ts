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

test('dos bornes de la misma pieza en la misma red no son un par entre sí', () => {
  const { records, network } = load('ej0def.cad');
  const topology = buildComponentConnections(records, network);

  // El auxiliar -F declara 95/97/96/98: 97 y 96 caen en la misma red, y el otro
  // aparato de esa red es el térmico -F (registro 41).
  const auxiliar = entryOf(topology, 44);
  assert.deepEqual(resume(auxiliar), [
    { net: 11, kind: 'otro', pins: ['97', '96'], peers: ['1-F'] },
  ]);
  assert.deepEqual(peerIds(auxiliar), [41]);
});

test('la alimentación se rotula con su nombre eléctrico y no con el designador del archivo', () => {
  const { records, network } = load('motor_con_inversion_giro.cad');
  const topology = buildComponentConnections(records, network);

  const f1 = entryOf(topology, 46);
  const neutro = f1.rows.flatMap((row) => row.peers).find((peer) => peer.label === 'N');
  assert.ok(neutro, 'falta el neutro entre los pares de F1');
  assert.equal(neutro.supply, true);
  assert.deepEqual(neutro.identity, { kind: 'unico', recordId: 1, sheet: 0 });
});

test('el par de la otra hoja se resuelve por registro, no por rótulo', () => {
  const { records, network } = load('inversion-giro-cej.cade');
  const topology = buildComponentConnections(records, network);

  // La hoja 2 tiene su propio -S3 (registro 181); la hoja 1 tiene otro -S3 (99)
  // con los mismos rótulos de borne. Cada uno vive en su hoja y en su red.
  const hoja2 = entryOf(topology, 181);
  assert.equal(hoja2.designator, '-S3');
  assert.equal(hoja2.sheet, 1);
  assert.deepEqual(hoja2.rows.map((row) => row.pins), [['12']]);

  const hoja1 = entryOf(topology, 99);
  assert.equal(hoja1.sheet, 0);
  assert.ok(!peerIds(hoja1).includes(181), 'el -S3 de la hoja 2 no es un par del de la hoja 1');

  // El único par ubicable de la hoja 1 trae las coordenadas del modelo.
  const ev2 = hoja1.rows.flatMap((row) => row.peers).find((peer) => peer.label === 'A1EV2');
  assert.ok(ev2, 'falta A1EV2 entre los pares del -S3 de la hoja 1');
  assert.deepEqual(ev2.identity, { kind: 'unico', recordId: 116, sheet: 0 });
  assert.deepEqual([ev2.x, ev2.y], [225, 186]);
  assert.equal(canLocatePeer(ev2), true);
});

// --- Estados de la sección ------------------------------------------------

test('sin selección, con un cable o con varias piezas se pide un componente', () => {
  const { records, network } = load('ej0def.cad');
  const topology = buildComponentConnections(records, network);

  assert.deepEqual(connectionsOf(topology, []), { kind: 'pide-seleccion', ambiguo: false });

  const cable = records.find((rec) => rec.kind === 'connection');
  assert.ok(cable);
  assert.deepEqual(connectionsOf(topology, [cable]), { kind: 'pide-seleccion', ambiguo: false });

  const [uno, otro] = records.filter((rec) => rec.kind === 'component');
  assert.deepEqual(connectionsOf(topology, [uno!, otro!]), { kind: 'pide-seleccion', ambiguo: false });
});

test('una selección válida devuelve las redes del componente', () => {
  const { records, network } = load('ej0def.cad');
  const topology = buildComponentConnections(records, network);

  const pulsador = records.find((rec) => rec.id === 47);
  assert.ok(pulsador);
  const state = connectionsOf(topology, [pulsador]);
  assert.equal(state.kind, 'conexiones');
  if (state.kind !== 'conexiones') return;

  assert.equal(state.component.designator, '-S');
  assert.equal(state.component.sheet, 0);
  assert.deepEqual(resume(state.component), [
    { net: 12, kind: 'otro', pins: ['11'], peers: ['3-F', '2-F'] },
    { net: 13, kind: 'otro', pins: ['12'], peers: ['11-S'] },
  ]);
});

test('un componente sin filas no se declara cableado ni sin cablear', () => {
  // Dos pulsadores sin un solo cable: la tabla no tiene bornes que mostrar, así
  // que la sección no afirma nada sobre el aparato.
  const records = documento([pulsador(1, '-S', 10, 10), pulsador(2, '-S', 40, 10)]);
  const topology = buildComponentConnections(records);
  assert.deepEqual(topology.entries, []);
  assert.deepEqual(connectionsOf(topology, [records[0]!]), {
    kind: 'sin-conexiones',
    recordId: 1,
    designator: '-S',
    sheet: 0,
  });
});

// --- Identidad repetida ---------------------------------------------------

test('un id repetido en el archivo no se atribuye a un aparato', () => {
  const { records, network } = load('inversion-giro-cej.cade');
  const topology = buildComponentConnections(records, network);

  // El archivo repite índices: dos bobinas con id 50, dos auxiliares con id 62…
  assert.deepEqual(topology.repeatedIds, [50, 62, 88, 127, 154]);
  for (const id of topology.repeatedIds) {
    assert.equal(
      topology.entries.some((entry) => entry.recordId === id),
      false,
      `el registro ${id} no se puede atribuir a una sola pieza`,
    );
  }

  const repetido = records.find((rec) => rec.id === 154);
  assert.ok(repetido);
  assert.deepEqual(connectionsOf(topology, [repetido]), { kind: 'pide-seleccion', ambiguo: true });
});

test('un par con id repetido queda como texto, sin acción de ubicar', () => {
  const { records, network } = load('inversion-giro-cej.cade');
  const topology = buildComponentConnections(records, network);

  const hoja2 = entryOf(topology, 181);
  const par = hoja2.rows[0]!.peers[0]!;
  assert.deepEqual(par.identity, { kind: 'repetido', recordId: 154 });
  assert.equal(canLocatePeer(par), false);
  assert.match(peerNote(par, hoja2.sheet) ?? '', /repetido/);
});

test('otra hoja se avisa y el rótulo compartido pide el registro', () => {
  const base: ConnectionPeer = {
    identity: { kind: 'unico', recordId: 7, sheet: 1 },
    pin: '12',
    label: '12-K1M',
    x: 10,
    y: 20,
    supply: false,
    labelShared: false,
  };

  assert.equal(peerNote(base, 0), 'hoja 2');
  assert.equal(peerNote(base, 1), null);
  assert.equal(canLocatePeer(base), true);

  // Mismo rótulo desde otro aparato: el registro es lo único que desambigua.
  assert.equal(peerNote({ ...base, labelShared: true }, 1), 'registro 7');

  // Un id que no está en el documento no se ubica ni se disfraza de enlace.
  const ausente: ConnectionPeer = { ...base, identity: { kind: 'ausente', recordId: 9 } };
  assert.equal(canLocatePeer(ausente), false);
  assert.match(peerNote(ausente, 0) ?? '', /ausente/);
});

// --- Pruebas negativas de red ---------------------------------------------

test('coordenadas y rótulos iguales en otra hoja no crean un par', () => {
  // El mismo dibujo repetido en dos páginas: mismas coordenadas, mismos rótulos
  // y mismos bornes. La red es por hoja, así que hay dos pulsadores unidos y no
  // una red de cuatro bornes.
  const records = documento(
    [
      pulsador(1, '-S', 10, 10),
      pulsador(2, '-S', 40, 10),
      cable(5, 22, 10, 40, 10),
      pulsador(3, '-S', 10, 10),
      pulsador(4, '-S', 40, 10),
      cable(6, 22, 10, 40, 10),
    ],
    3,
  );
  const topology = buildComponentConnections(records);

  const hoja1 = entryOf(topology, 1);
  assert.equal(hoja1.sheet, 0);
  assert.deepEqual(hoja1.rows.map((row) => row.pins), [['13']]);
  assert.deepEqual(hoja1.rows[0]!.peers.map((peer) => peer.identity), [
    { kind: 'unico', recordId: 2, sheet: 0 },
  ]);

  const hoja2 = entryOf(topology, 3);
  assert.equal(hoja2.sheet, 1);
  assert.deepEqual(hoja2.rows[0]!.peers.map((peer) => peer.identity), [
    { kind: 'unico', recordId: 4, sheet: 1 },
  ]);

  // Las dos filas existen por separado: ninguna red mezcla las dos páginas.
  assert.notEqual(hoja1.rows[0]!.net, hoja2.rows[0]!.net);
});

// --- Documento armado en memoria ------------------------------------------

/** Registro crudo de un pulsador de dos bornes, con su caja en el lienzo. */
function pulsador(id: number, designator: string, x: number, y: number): string {
  return `*${id}*8000#${designator}##13#14##*1*1*0*0*0*0*0*0*${x}*${y}*0*0*-6*-3*12*6*0*0*0*1*0*0*0#`;
}

/** Registro crudo de un cable recto: de (x1,y1) a (x2,y2). */
function cable(id: number, x1: number, y1: number, x2: number, y2: number): string {
  return `*${id}*4000##########*0*0*0*0*0*0*0*0*${x1}*${y1}*${x2}*${y2}*0*0*0*0*0*0*0*0*0*1*0#`;
}

/**
 * Arma los modelos de un documento escrito en memoria. Los primeros `corte`
 * registros quedan en la hoja 1 y el resto en la hoja 2: acá interesa el reparto
 * de hojas, no cómo lo deduce un bloque de título.
 */
function documento(crudos: string[], corte = Number.POSITIVE_INFINITY): CadeRecordModel[] {
  return parse(crudos.join('')).records.map((rec, index) => modelOfRecord(rec, index >= corte ? 1 : 0));
}
