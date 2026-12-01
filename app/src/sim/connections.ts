/**
 * Tabla de conexiones: la netlist leída como la lee un técnico.
 *
 * Una fila por red (nodo eléctrico), y en cada fila todos los bornes unidos a
 * esa red. No es una fila por cable: una red puede juntar varios cables. El
 * rótulo de cada celda es el borne pegado al designador, sin separador: el
 * borne 95 de Q1 se escribe `95Q1`, el borne A2 de K1M se escribe `A2K1M`. Es la
 * convención de las tablas dibujadas en los planos de CADe_SIMU.
 *
 * El orden no es el id de red que asigna el union-find: es el orden en que se
 * lee el plano. Las filas se ordenan por el primer borne que aparece de arriba
 * hacia abajo (y de izquierda a derecha en el mismo renglón), y los bornes de
 * cada fila se ordenan igual. La red de retorno —la que junta las salidas de
 * las cargas (X2 de las lámparas, A2 de las bobinas)— se deja al final: en el
 * dibujo es el riel común, no un tramo más del mando.
 *
 * **Un plano puede tener varios circuitos.** El de mando (L…N) y el de fuerza
 * (L1/L2/L3…) no comparten ningún conductor aunque compartan designadores: el
 * contactor tiene una bobina y un contacto de potencia que son registros
 * distintos. Por eso cada circuito se arma uniendo las redes que toca un mismo
 * aparato, y cada grupo recibe su propia tabla. Las alimentaciones no unen sus
 * bornes: son terminales, no conexiones.
 *
 * Sólo se listan bornes declarados por el archivo. Los puntos que `attachPoints`
 * agrega porque un cable toca la caja pero no un borne (el accionamiento de un
 * pulsador, por ejemplo) no son conexiones y no entran en la tabla.
 */

import type { CadeRecordModel } from '../model/project.ts';
import type { Network } from '../editor/network.ts';
import { buildNetlist, type Device, type DeviceKind } from './netlist.ts';

/** Rótulo de cada borne de un símbolo de alimentación, en orden de archivo. */
const SUPPLY_LABELS: Readonly<Record<number, readonly string[]>> = {
  3000: ['L'],
  3001: ['N'],
  3003: ['L', 'N'],
  3004: ['L1', 'L2', 'L3'],
  3005: ['L1', 'L2', 'L3', 'PE'],
  3006: ['L1', 'L2', 'L3', 'N'],
  3007: ['L1', 'L2', 'L3', 'N', 'PE'],
};

/** Orden convencional de las etiquetas de alimentación en el encabezado. */
const SUPPLY_ORDER = ['L', 'N', 'L1', 'L2', 'L3', 'PE'] as const;

/** Cargas cuyo último borne es la salida que va al riel de retorno. */
const RETURN_KINDS: ReadonlySet<DeviceKind> = new Set<DeviceKind>(['lamp', 'coil']);

export type ConnectionCircuitKind = 'mando' | 'fuerza' | 'otro';

export interface ConnectionTerminal {
  /** Rótulo del borne tal cual lo declara el archivo (`11`, `A1`, `X2`…). */
  pin: string;
  /** Designador del aparato; vacío en los símbolos de alimentación. */
  designator: string;
  /** `pin + designator`, como se lee en la tabla (`95Q1`, `A2K1M`, `X2H2`). */
  label: string;
  /** Posición del borne en el dibujo; ordena filas y celdas. */
  x: number;
  y: number;
  /** Registro del aparato al que pertenece el borne. */
  recordId: number;
  /** Borne de salida de una carga: candidato a riel de retorno. */
  loadReturn: boolean;
  /** Borne de un símbolo de alimentación (L, N, L1…). */
  supply: boolean;
}

export interface ConnectionRow {
  /** Red del netlist; sólo sirve como identidad estable de la fila. */
  net: number;
  terminals: ConnectionTerminal[];
}

export interface ConnectionCircuit {
  /** Identidad estable para React: la red más chica del grupo. */
  id: number;
  /** Mando (L…N), fuerza (L1/L2/L3…) o un grupo sin alimentación. */
  kind: ConnectionCircuitKind;
  /** Etiquetas de alimentación del circuito, en orden convencional. */
  supplies: string[];
  rows: ConnectionRow[];
}

interface Point {
  x: number;
  y: number;
}

/** Un borne ya resuelto, con la red a la que pertenece. */
interface Pin {
  net: number;
  terminal: ConnectionTerminal;
  /** Aparato sin bornes declarados: alimentación o bornera. */
  unnamed: boolean;
}

/** Union-find mínimo sobre ids de red. */
class NetGroups {
  private parent = new Map<number, number>();

  add(net: number): void {
    if (!this.parent.has(net)) this.parent.set(net, net);
  }

  find(net: number): number {
    this.add(net);
    let root = net;
    while (this.parent.get(root) !== root) root = this.parent.get(root)!;
    let current = net;
    while (this.parent.get(current) !== root) {
      const next = this.parent.get(current)!;
      this.parent.set(current, root);
      current = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

/** `netKey` es `<hoja>|<x>,<y>`; acá sólo hacen falta las coordenadas. */
function pointOf(nodeKey: string | undefined): Point | null {
  if (!nodeKey) return null;
  const xy = nodeKey.slice(nodeKey.indexOf('|') + 1).split(',');
  const x = Number(xy[0]);
  const y = Number(xy[1]);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** Bornes declarados por el aparato (`pinNames`). */
function namedPins(device: Device): Pin[] {
  const out: Pin[] = [];
  const last = device.pinNames.length - 1;
  for (let index = 0; index < device.pinNames.length; index++) {
    const pin = device.pinNames[index]!.trim();
    const net = device.nets[index];
    if (pin === '' || net === undefined || net < 0) continue;
    const point = pointOf(device.pinNodes?.[index]);
    if (!point) continue;
    const designator = device.designator;
    out.push({
      net,
      unnamed: false,
      terminal: {
        pin,
        designator,
        label: `${pin}${designator}`,
        x: point.x,
        y: point.y,
        recordId: device.recordId,
        loadReturn: RETURN_KINDS.has(device.kind) && index === last,
        supply: false,
      },
    });
  }
  return out;
}

/**
 * Aparato sin bornes declarados: alimentación o bornera. Cada punto donde toca
 * un cable es un borne. La alimentación se rotula por su código (L, N…); una
 * bornera con designador se rotula con ese designador.
 */
function unnamedPins(device: Device): Pin[] {
  const supply = SUPPLY_LABELS[device.code];
  const designator = device.designator.trim();
  // 3000..3004 son alimentaciones puras (L, N, L1L2L3): su rótulo eléctrico es
  // más útil que el designador que les haya puesto el plano. 3005..3007 pueden
  // ser una bornera de paso; ahí manda el designador si lo tienen.
  const useSupply = supply !== undefined && (device.code < 3005 || designator === '');
  if (!useSupply && designator === '') return [];

  const out: Pin[] = [];
  for (let index = 0; index < device.nets.length; index++) {
    const net = device.nets[index];
    if (net === undefined || net < 0) continue;
    const point = pointOf(device.pinNodes?.[index]);
    if (!point) continue;
    const pin = useSupply ? supply[index] : undefined;
    if (useSupply && pin === undefined) continue;
    const label = useSupply ? pin! : designator;
    out.push({
      net,
      unnamed: true,
      terminal: {
        pin: useSupply ? pin! : '',
        designator: useSupply ? '' : designator,
        label,
        x: point.x,
        y: point.y,
        recordId: device.recordId,
        loadReturn: false,
        supply: useSupply,
      },
    });
  }
  return out;
}

const byReadingOrder = (a: ConnectionTerminal, b: ConnectionTerminal): number =>
  a.y - b.y || a.x - b.x || a.label.localeCompare(b.label);

const isReturnRow = (row: ConnectionRow): boolean => row.terminals.some((terminal) => terminal.loadReturn);

/** Dentro de un circuito: primero lo que se lee, y el riel de retorno al final. */
function rowOrder(a: ConnectionRow, b: ConnectionRow): number {
  const ar = isReturnRow(a);
  const br = isReturnRow(b);
  if (ar !== br) return ar ? 1 : -1;
  return byReadingOrder(a.terminals[0]!, b.terminals[0]!);
}

const supplyRank = (label: string): number => {
  const index = SUPPLY_ORDER.indexOf(label as (typeof SUPPLY_ORDER)[number]);
  return index < 0 ? SUPPLY_ORDER.length : index;
};

function kindOf(supplies: readonly string[], hasPower: boolean): ConnectionCircuitKind {
  // La fuerza se reconoce por las tres líneas o, si el plano no las rotula,
  // porque el circuito alimenta un motor o tiene aparatos de tres polos.
  if (hasPower || supplies.some((label) => label === 'L1' || label === 'L2' || label === 'L3')) {
    return 'fuerza';
  }
  if (supplies.some((label) => label === 'L' || label === 'N')) return 'mando';
  return 'otro';
}

/**
 * Proyecta la netlist en las tablas de conexiones de la hoja, una por circuito.
 *
 * `network` es opcional y existe para reutilizar la red ya construida por el
 * editor, igual que `buildNetlist`.
 */
export function buildConnections(records: CadeRecordModel[], network?: Network): ConnectionCircuit[] {
  const netlist = buildNetlist(records, network);
  const byNet = new Map<number, ConnectionTerminal[]>();
  // Dos símbolos iguales sobre la misma red son el mismo punto eléctrico:
  // listarlos dos veces ensucia la tabla sin agregar información. La bornera,
  // en cambio, puede repetir su designador en redes distintas y ahí sí cuenta.
  const seenUnnamed = new Map<number, Set<string>>();

  for (const device of netlist.devices) {
    const hasNamedPins = device.pinNames.some((pin) => pin.trim() !== '');
    const pins = hasNamedPins ? namedPins(device) : unnamedPins(device);
    for (const { net, terminal, unnamed } of pins) {
      if (unnamed) {
        const seen = seenUnnamed.get(net) ?? new Set<string>();
        if (seen.has(terminal.label)) continue;
        seen.add(terminal.label);
        seenUnnamed.set(net, seen);
      }
      const list = byNet.get(net) ?? [];
      list.push(terminal);
      byNet.set(net, list);
    }
  }

  // Circuitos: dos redes pertenecen al mismo si un aparato las toca a las dos.
  // Las alimentaciones y borneras quedan afuera a propósito: sus bornes son
  // terminales independientes, no un puente entre redes.
  const groups = new NetGroups();
  const powerNets = new Set<number>();
  for (const device of netlist.devices) {
    const poles = device.pinNames.filter((pin) => pin.trim() !== '').length;
    if (device.kind === 'motor' || poles >= 6) {
      for (const net of device.nets) if (net >= 0) powerNets.add(net);
    }
    const count = device.pinNames.length;
    if (count === 0) continue;
    const nets: number[] = [];
    for (let index = 0; index < count; index++) {
      const net = device.nets[index];
      if (net !== undefined && net >= 0) nets.push(net);
    }
    for (const net of nets) groups.add(net);
    for (let index = 1; index < nets.length; index++) groups.union(nets[0]!, nets[index]!);
  }

  const rows: ConnectionRow[] = [];
  for (const [net, terminals] of byNet) {
    // Una red con un solo borne no es una conexión: es un extremo suelto.
    if (terminals.length < 2) continue;
    groups.add(net);
    rows.push({ net, terminals: terminals.sort(byReadingOrder) });
  }

  const byRoot = new Map<number, ConnectionRow[]>();
  for (const row of rows) {
    const root = groups.find(row.net);
    const list = byRoot.get(root) ?? [];
    list.push(row);
    byRoot.set(root, list);
  }

  const circuits: ConnectionCircuit[] = [];
  for (const list of byRoot.values()) {
    list.sort(rowOrder);
    const supplies: string[] = [];
    for (const row of list) {
      for (const terminal of row.terminals) {
        if (!terminal.supply) continue;
        if (!supplies.includes(terminal.label)) supplies.push(terminal.label);
      }
    }
    supplies.sort((a, b) => supplyRank(a) - supplyRank(b));
    const id = list.reduce((min, row) => Math.min(min, row.net), Number.POSITIVE_INFINITY);
    circuits.push({
      id,
      kind: kindOf(supplies, list.some((row) => powerNets.has(row.net))),
      supplies,
      rows: list,
    });
  }

  // Los circuitos también se ordenan por el primer borne que aparece en el plano.
  circuits.sort((a, b) => byReadingOrder(a.rows[0]!.terminals[0]!, b.rows[0]!.terminals[0]!));
  return circuits;
}
