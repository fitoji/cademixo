/**
 * Conexiones del componente seleccionado: la vista del Inspector (011, slice 3).
 *
 * No es una segunda tabla de conexiones. Contesta una sola pregunta —«¿qué hay
 * del otro lado de los bornes de ESTE aparato?»— y la contesta con la misma
 * evidencia que la tabla flotante: `buildConnections` sobre los registros
 * comprometidos del documento y **la red ya construida** por el editor. Un par
 * es un borne de **otro** registro en la **misma fila** (misma red). No se
 * infiere nada más:
 *
 *  - estar en el mismo circuito no es estar conectado: el mando de una escalera
 *    tiene varias redes y los aparatos de una no tocan los de la otra;
 *  - dos bornes de la misma pieza en la misma red no son un par de sí mismos;
 *  - no se empareja por designador: el contactor de fuerza, sus auxiliares y su
 *    bobina son registros distintos, y `-KM1` puede repetirse en el archivo;
 *  - coordenadas parecidas no acercan nada: la red es la que dice quién toca a
 *    quién, y es **por hoja**, así que dos páginas con el mismo dibujo (mismas
 *    coordenadas, mismos rótulos) no se mezclan;
 *  - no se inventa corriente, conducción ni estado: el panel es de topología.
 *
 * La identidad del par se resuelve con el **registro** y con su **hoja**, los
 * dos datos que el rótulo solo no distingue. Un id que aparece más de una vez en
 * el archivo no se atribuye a un aparato: el par queda como texto, sin acción de
 * ubicar, en vez de ofrecer un enlace engañoso.
 *
 * Todo lo de acá es puro: la topología se arma una vez por dibujo comprometido y
 * la selección sólo filtra lo ya calculado.
 */

import type { CadeRecordModel } from '../model/project.ts';
import type { Network } from '../editor/network.ts';
import {
  buildConnections,
  type ConnectionCircuitKind,
  type ConnectionTerminal,
} from '../sim/connections.ts';

/** Identidad del aparato del otro lado del borne, resuelta contra los registros. */
export type PeerIdentity =
  | { kind: 'unico'; recordId: number; sheet: number }
  /** Varios registros comparten el id: no se elige uno. */
  | { kind: 'repetido'; recordId: number }
  /** El id no está en el documento comprometido. */
  | { kind: 'ausente'; recordId: number };

/** Un borne de otro aparato unido a la misma red que el borne elegido. */
export interface ConnectionPeer {
  identity: PeerIdentity;
  /** Rótulo real del borne tal cual lo declara el archivo (`13`, `A1`…). */
  pin: string;
  /** `pin + designator` como se lee en la tabla (`98Q1`, `A2K1M`). */
  label: string;
  /** Coordenadas del borne en el modelo; nunca se derivan del DOM. */
  x: number;
  y: number;
  /** Símbolo de alimentación (L, N, L1…): su rótulo ya es el nombre eléctrico. */
  supply: boolean;
  /** El mismo rótulo lo produce más de un registro del documento. */
  labelShared: boolean;
}

/** Una red del componente: sus bornes ahí y los aparatos del otro lado. */
export interface ComponentConnectionRow {
  /** Red del netlist; identidad estable de la fila, no se muestra. */
  net: number;
  circuitKind: ConnectionCircuitKind;
  /** Bornes del componente en esta red, en orden de lectura. */
  pins: string[];
  peers: ConnectionPeer[];
}

/** Lo que el panel muestra de un componente. */
export interface ComponentConnections {
  recordId: number;
  designator: string;
  sheet: number;
  rows: ComponentConnectionRow[];
}

/** Vista completa del documento comprometido, armada una sola vez. */
export interface ComponentConnectionsTopology {
  /** Un asiento por registro atribuible con bornes en alguna red. */
  entries: ComponentConnections[];
  /** Ids que aparecen más de una vez: no se pueden atribuir a un aparato. */
  repeatedIds: number[];
}

/** Qué muestra la sección para la selección actual. */
export type ConnectionSectionState =
  /** Falta una selección válida: ninguna, un cable, varias piezas o un id repetido. */
  | { kind: 'pide-seleccion'; ambiguo: boolean }
  /** Componente válido sin ninguna red representable en la tabla. */
  | { kind: 'sin-conexiones'; recordId: number; designator: string; sheet: number }
  | { kind: 'conexiones'; component: ComponentConnections };

/**
 * Proyecta las conexiones por componente sobre el documento comprometido.
 *
 * `network` es la red ya construida del **mismo** documento: cambiar la
 * selección o abrir el panel no puede reconstruirla ni cambiar el alcance de la
 * tabla flotante.
 */
export function buildComponentConnections(
  records: readonly CadeRecordModel[],
  network?: Network,
): ComponentConnectionsTopology {
  const porId = new Map<number, CadeRecordModel[]>();
  for (const rec of records) {
    const lista = porId.get(rec.id) ?? [];
    lista.push(rec);
    porId.set(rec.id, lista);
  }
  const repeatedIds = [...porId]
    .filter(([, lista]) => lista.length > 1)
    .map(([id]) => id)
    .sort((a, b) => a - b);

  // `buildConnections` ordena sus propias filas; se le pasa una copia para no
  // exponer el arreglo comprometido a ninguna mutación.
  const circuits = buildConnections([...records], network);

  /** Rótulos que produce más de un registro: el rótulo solo no desambigua. */
  const registrosPorRotulo = new Map<string, Set<number>>();
  for (const circuit of circuits) {
    for (const row of circuit.rows) {
      for (const terminal of row.terminals) {
        const ids = registrosPorRotulo.get(terminal.label) ?? new Set<number>();
        ids.add(terminal.recordId);
        registrosPorRotulo.set(terminal.label, ids);
      }
    }
  }

  const entries = new Map<number, ComponentConnections>();
  const filasVistas = new Map<number, Set<number>>();

  for (const circuit of circuits) {
    for (const row of circuit.rows) {
      // Dos símbolos iguales sobre la misma red son el mismo punto: la tabla ya
      // los depura cuando no declaran bornes, y acá se repite el criterio para
      // los que sí (un archivo puede repetir el mismo borne dos veces).
      const vistos = new Set<string>();
      const terminals = row.terminals.filter((terminal) => {
        const clave = `${terminal.recordId}|${terminal.label}|${terminal.x},${terminal.y}`;
        if (vistos.has(clave)) return false;
        vistos.add(clave);
        return true;
      });

      // Sólo se atribuye un borne a un registro cuando el id resuelve a UNA
      // pieza. Un id repetido no se elige ni se fusiona con su tocayo.
      const propios = new Map<number, ConnectionTerminal[]>();
      for (const terminal of terminals) {
        const registros = porId.get(terminal.recordId);
        if (!registros || registros.length !== 1) continue;
        const rec = registros[0]!;
        if (rec.kind !== 'component') continue;
        const lista = propios.get(rec.id) ?? [];
        lista.push(terminal);
        propios.set(rec.id, lista);
      }

      for (const [recordId, misBornes] of propios) {
        const rec = porId.get(recordId)![0]!;
        let entry = entries.get(recordId);
        if (!entry) {
          entry = { recordId, designator: rec.designator, sheet: rec.sheet, rows: [] };
          entries.set(recordId, entry);
          filasVistas.set(recordId, new Set<number>());
        }
        // Un registro puede tocar la misma red con varios bornes, y un mismo
        // componente no puede estar dos veces en la misma hoja de la tabla.
        if (filasVistas.get(recordId)!.has(row.net)) continue;
        filasVistas.get(recordId)!.add(row.net);

        const paresVistos = new Set<string>();
        const peers: ConnectionPeer[] = [];
        for (const otro of terminals) {
          // Un borne de la misma pieza no es un par de sí mismo.
          if (otro.recordId === recordId) continue;
          const clave = `${otro.recordId}|${otro.label}|${otro.x},${otro.y}`;
          if (paresVistos.has(clave)) continue;
          paresVistos.add(clave);
          peers.push(peerOf(otro, porId, registrosPorRotulo));
        }

        entry.rows.push({
          net: row.net,
          circuitKind: circuit.kind,
          pins: misBornes.map((terminal) => terminal.pin),
          peers,
        });
      }
    }
  }

  return { entries: [...entries.values()], repeatedIds };
}

/** Resuelve la identidad del aparato del otro lado del borne. */
function peerOf(
  terminal: ConnectionTerminal,
  porId: ReadonlyMap<number, CadeRecordModel[]>,
  registrosPorRotulo: ReadonlyMap<string, Set<number>>,
): ConnectionPeer {
  const registros = porId.get(terminal.recordId);
  let identity: PeerIdentity;
  if (!registros) identity = { kind: 'ausente', recordId: terminal.recordId };
  else if (registros.length > 1) identity = { kind: 'repetido', recordId: terminal.recordId };
  else identity = { kind: 'unico', recordId: terminal.recordId, sheet: registros[0]!.sheet };
  return {
    identity,
    pin: terminal.pin,
    label: terminal.label,
    x: terminal.x,
    y: terminal.y,
    supply: terminal.supply,
    labelShared: (registrosPorRotulo.get(terminal.label)?.size ?? 0) > 1,
  };
}

/** Filtra la topología ya calculada por la selección comprometida. */
export function connectionsOf(
  topology: ComponentConnectionsTopology,
  selected: readonly CadeRecordModel[],
): ConnectionSectionState {
  // Un cable, una multi-selección o nada: no hay un aparato que describir.
  if (selected.length !== 1) return { kind: 'pide-seleccion', ambiguo: false };
  const rec = selected[0]!;
  if (rec.kind !== 'component') return { kind: 'pide-seleccion', ambiguo: false };
  // El archivo repite el id: no se elige una de las dos piezas.
  if (topology.repeatedIds.includes(rec.id)) return { kind: 'pide-seleccion', ambiguo: true };

  const component = topology.entries.find((entry) => entry.recordId === rec.id);
  if (!component) {
    // Sin filas no se afirma nada del aparato: ni cableado ni sin cablear.
    return { kind: 'sin-conexiones', recordId: rec.id, designator: rec.designator, sheet: rec.sheet };
  }
  return { kind: 'conexiones', component };
}

/** Se puede llevar el lienzo a ese borne: identidad única y coordenadas válidas. */
export function canLocatePeer(peer: ConnectionPeer): boolean {
  if (peer.identity.kind !== 'unico') return false;
  return Number.isFinite(peer.x) && Number.isFinite(peer.y);
}

/**
 * Texto que desambigua un par, o `null` si el rótulo alcanza solo.
 *
 * Primero la identidad (un id repetido no se ubica), después la hoja cuando el
 * aparato vive en otra, y por último el registro cuando el mismo rótulo sale de
 * más de un aparato del documento.
 */
export function peerNote(peer: ConnectionPeer, componentSheet: number): string | null {
  const { identity } = peer;
  if (identity.kind === 'repetido') return `registro ${identity.recordId} repetido en el archivo`;
  if (identity.kind === 'ausente') return `registro ${identity.recordId} ausente del documento`;
  if (identity.sheet !== componentSheet) return `hoja ${identity.sheet + 1}`;
  if (peer.labelShared) return `registro ${identity.recordId}`;
  return null;
}
