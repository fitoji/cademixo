/**
 * Tipo de cable y armado del circuito para el solver.
 *
 * CADe_SIMU tiene «Cable fase» y «Cable neutro» como ELEMENTOS DISTINTOS de la
 * librería «Cables y conexiones» (documentación oficial). O sea: el tipo de
 * conductor no es una convención de color, es un registro distinto del archivo.
 * Por eso hay que leerlo del código, no adivinarlo.
 *
 * Lo que muestran los tres archivos reales:
 *
 *   código | qué hace en el dibujo                              | tipo inferido
 *   -------|----------------------------------------------------|---------------
 *   4000   | alimenta las cargas: borne -> protección -> contac- | fase
 *          | tor -> térmico -> motor. Numerados 1, 2, 3...       |
 *   4010   | UN solo conductor por archivo, del último borne de  | neutro (o PE)
 *          | la bornera al último borne del motor, de punta a    |
 *          | punta del plano                                    |
 *   4009   | varios tramos que comparten número, en el circuito  | mando
 *          | de mando                                           |
 *   4019   | tramos sin numerar, circuito de mando              | mando
 *   4001   | geometría de longitud cero                         | unión
 *
 * ⚠️ La asignación fase/neutro de 4000 y 4010 es una INFERENCIA por estructura,
 * todavía no confirmada contra la paleta de CADe_SIMU (marrón = fase, azul =
 * neutro, verde entrecortado = protección). Por eso el armado del circuito
 * recibe los códigos como PARÁMETRO: si la inferencia cambia, se cambia acá y
 * nada más.
 */

import type { CadeRecordModel } from '../model/project.ts';
import type { Network } from '../editor/network.ts';
import { specOf } from '../model/component-spec.ts';
import { timeSim } from '../editor/perf.ts';
import { buildNetlist, isTwoThrow, type Device, type Netlist } from './netlist.ts';
import type { Circuit, DeviceKind, SimDevice } from './solver.ts';

export type CableType = 'phase' | 'neutral' | 'control' | 'junction' | 'unknown';

export const CABLE_TYPE_BY_CODE: Readonly<Record<number, CableType>> = {
  4000: 'phase',
  4010: 'neutral',
  4009: 'control',
  4019: 'control',
  4001: 'junction',
};

export function cableTypeOf(code: number): CableType {
  return CABLE_TYPE_BY_CODE[code] ?? 'unknown';
}

/**
 * Cómo se comporta cada aparato en el solver. El kind y la polaridad NA/NC
 * se derivan del ComponentSpec del código: ya no hay listas sueltas acá.
 */
export function simKindOf(device: Device): SimDevice['kind'] | null {
  const spec = specOf(device.code);
  switch (spec.kind) {
    case 'coil':
      return 'coil';
    case 'lamp':
      return 'lamp';
    case 'motor':
      return 'motor';
    case 'fuse':
      return 'fuse';
    case 'thermal':
      // 6007 es el guardamotor (conduce); 8017 es su contacto auxiliar NC.
      return device.code === 6007 ? 'thermal' : 'contactNC';
    case 'contact':
      // El estado lo manda la bobina del mismo designador; la polaridad de
      // reposo la declara la tabla (NC: 7001).
      return spec.rest === 'closed' ? 'contactNC' : 'contactNO';
    case 'changeover':
      // Conmutador de dos posiciones: el solver abre la salida que no está en
      // la posición actual.
      return 'changeover';
    case 'pushbutton':
    case 'selector':
      // Los selectores se accionan como pulsadores (conmutan al hacer clic).
      return spec.rest === 'closed' ? 'buttonNC' : 'buttonNO';
    default:
      return null;
  }
}

/**
 * Kind de simulación de CADA polo, en el orden de `device.poles`.
 *
 * Un aparato de bornes `11`/`12`/`14` tiene dos tiros y el solver ya sabe de
 * contactos NA/NC: el polo del `12` es NC y el del `14` es NA, así que en
 * reposo conduce sólo el `12` y accionado conduce sólo el `14`. Es la MISMA
 * regla que ya usan `contactNC`/`contactNO` (bobina del mismo designador) y
 * `buttonNC`/`buttonNO` (pulsador apretado, incluido el temporizado, que lleva
 * el modo en el propio dispositivo): no hace falta una posición nueva ni un
 * control más en la pantalla. Los demás aparatos tienen un solo kind para todos
 * sus polos, como siempre.
 */
export function simKindsOf(device: Device): (SimDevice['kind'] | null)[] {
  const kind = simKindOf(device);
  if (kind === null || !isTwoThrow(device.pinNames) || device.poles.length !== 2) {
    return device.poles.map(() => kind);
  }
  switch (specOf(device.code).kind) {
    case 'pushbutton':
    case 'selector':
      return ['buttonNC', 'buttonNO'];
    case 'contact':
      return ['contactNC', 'contactNO'];
    default:
      // Un aparato de tres bornes que no es contacto ni pulsador se queda con su
      // kind: el tercer borne le agrega un camino, no una función nueva.
      return device.poles.map(() => kind);
  }
}

export interface CircuitOptions {
  /** red ya construida para los mismos registros: evita reconstruirla */
  network?: Network;
  /** código de cable que representa la fase en el dibujo */
  liveCode?: number;
  /** código de cable que representa el neutro en el dibujo */
  returnCode?: number;
  /** protecciones abiertas/disparadas: no conducen */
  openRecords?: ReadonlySet<number>;
}

export interface BuiltCircuit {
  circuit: Circuit;
  /** netlist sin remapear: la usa el detector de cortocircuitos para conservar la identidad de fase */
  netlist: Netlist;
  /** id de registro -> nets que toca; permite pintar los cables con tensión */
  recordNets: Map<number, number[]>;
  /** net tomada como fase y net tomada como retorno */
  supply: [number, number];
  devices: Device[];
}

/**
 * Arma un circuito para el solver a partir de los registros del archivo.
 *
 * La fase y el neutro NO se adivinan por posición: se toman de las redes que
 * tocan los cables de cada tipo. Eso es lo que convierte "el dibujo" en "un
 * circuito con alimentación".
 */
export function circuitFrom(records: CadeRecordModel[], options: CircuitOptions = {}): BuiltCircuit | null {
  return timeSim('circuito', () => circuitFromBody(records, options));
}

function circuitFromBody(records: CadeRecordModel[], options: CircuitOptions = {}): BuiltCircuit | null {
  const liveCode = options.liveCode ?? 4000;
  const returnCode = options.returnCode ?? 4010;
  const netlist = buildNetlist(records, options.network);

  // Como en CADe_SIMU, la alimentación sale de los símbolos de alimentación del
  // dibujo. Cada símbolo declara sus bornes en orden: L, N, L1L2L3, etc. Los
  // códigos de cable son solo el respaldo cuando el plano no trae símbolos.
  const liveGroup = new Set<number>();
  const returnGroup = new Set<number>();
  const add = (set: Set<number>, net: number | undefined): void => {
    if (net !== undefined) set.add(net);
  };

  for (const device of netlist.devices) {
    // `nets` puede repetir una red por los polos del símbolo.
    const nets = [...new Set(device.nets)];
    switch (device.code) {
      case 3000: // L
        add(liveGroup, nets[0]);
        break;
      case 3001: // N
        add(returnGroup, nets[0]);
        break;
      case 3003: // L + N
        add(liveGroup, nets[0]);
        add(returnGroup, nets[1]);
        break;
      case 3004: // L1 L2 L3
        nets.slice(0, 3).forEach((net) => liveGroup.add(net));
        break;
      case 3005: // L1 L2 L3 + PE
      case 3006: // L1 L2 L3 + N
        nets.slice(0, 3).forEach((net) => liveGroup.add(net));
        add(returnGroup, nets[3]);
        break;
      case 3007: // L1 L2 L3 + N + PE
        nets.slice(0, 3).forEach((net) => liveGroup.add(net));
        add(returnGroup, nets[3]);
        add(returnGroup, nets[4]);
        break;
      default:
        break;
    }
  }

  const first = (set: Set<number>): number | null => {
    for (const net of set) return net;
    return null;
  };
  const live = first(liveGroup) ?? supplyNetOf(records, netlist, liveCode);
  const ret = first(returnGroup) ?? supplyNetOf(records, netlist, returnCode);
  if (live === null || ret === null || live === ret) return null;

  // El retorno gana si una red quedó clasificada en ambos grupos.
  const remap = (net: number): number => (returnGroup.has(net) ? ret : liveGroup.has(net) ? live : net);

  const devices: SimDevice[] = [];
  for (const device of netlist.devices) {
    // Una protección abierta/disparada no conduce: se saca del circuito.
    if (options.openRecords?.has(device.recordId)) continue;
    const kinds = simKindsOf(device);
    device.poles.forEach(([a, b], index) => {
      const kind = kinds[index];
      if (!kind) return;
      devices.push({
        id: `${device.recordId}:${a}-${b}`,
        kind,
        a: remap(device.nets[a]!),
        b: remap(device.nets[b]!),
        part: device.part,
        timer: device.timer,
        timerNC: device.timerNC,
        latching: device.latching,
        // Las dos salidas de un conmutador comparten grupo: sólo una cierra.
        changeover:
          kind === 'changeover' ? { group: String(device.recordId), throw: index } : undefined,
      });
    });
  }

  return {
    circuit: { devices, supply: [live, ret] },
    netlist,
    recordNets: netlist.recordNets,
    supply: [live, ret],
    devices: netlist.devices,
  };
}

/**
 * Net de alimentación de un tipo de cable: la red que aparece en más tramos de
 * ese código. Un cable de fase toca la misma red de alimentación varias veces.
 */
function supplyNetOf(records: CadeRecordModel[], netlist: Netlist, code: number): number | null {
  const counts = new Map<number, number>();
  for (const rec of records) {
    if (rec.kind !== 'connection' || rec.code !== code) continue;
    for (const net of netlist.recordNets.get(rec.id) ?? []) {
      counts.set(net, (counts.get(net) ?? 0) + 1);
    }
  }
  let best: number | null = null;
  let bestCount = 0;
  for (const [net, count] of counts) {
    if (count > bestCount) {
      best = net;
      bestCount = count;
    }
  }
  return best;
}

/** Tipo de cada tramo, para pintarlo en el lienzo. */
export function cableTypes(records: CadeRecordModel[]): Map<number, CableType> {
  const out = new Map<number, CableType>();
  for (const rec of records) {
    if (rec.kind !== 'connection') continue;
    out.set(rec.id, cableTypeOf(rec.code));
  }
  return out;
}

export type { DeviceKind };
