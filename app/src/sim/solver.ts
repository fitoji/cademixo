/**
 * Solver de lógica de contactores.
 *
 * Modelo: los contactos conducen o no; las cargas (bobina, lámpara, motor) NO se
 * usan para propagar, sólo se consultan al final. Si una carga condujera para el
 * cálculo de continuidad, la fase y el neutro quedarían unidos por ella y todo
 * aparecería energizado.
 *
 * Algoritmo, por iteración:
 *   1. cada contacto se resuelve desde el estado de su aparato y los pulsadores;
 *   2. se calcula el conjunto alcanzable desde la fase usando SÓLO contactos;
 *   3. se recalcula cada carga: energizada si un borne está en la fase alcanzable
 *      y el otro en el neutro alcanzable;
 *   4. si el estado no cambió, convergió.
 *
 * Los enclavamientos son realimentación real: el contacto auxiliar del contactor
 * depende de la bobina del mismo contactor. Con un lazo mal puesto el estado
 * oscila; el solver lo detecta en vez de colgarse.
 */

/**
 * Kind de un dispositivo YA armado para el solver.
 *
 * No es el kind del registro (`DeviceKind` de `netlist.ts`, derivado del
 * ComponentSpec): el armado lo traduce en `circuit.ts` separando contactos y
 * pulsadores por su polaridad de reposo (`contactNO`/`contactNC`,
 * `buttonNO`/`buttonNC`) y descartando lo que no conduce. Por eso las dos
 * uniones no son intercambiables y ésta se llama distinto: antes había dos
 * tipos con el mismo nombre en dos módulos y un `'switch'` que ningún armado
 * produce. El alias `DeviceKind` queda para las rutas de import que ya existen.
 */
export type SimDeviceKind =
  | 'coil'
  | 'lamp'
  | 'motor'
  | 'contactNO'
  | 'contactNC'
  | 'buttonNO'
  | 'buttonNC'
  | 'fuse'
  | 'thermal'
  /** una de las dos salidas de un conmutador de dos posiciones */
  | 'changeover';

export type { SimDeviceKind as DeviceKind };

export interface SimDevice {
  /** identificador estable dentro del circuito */
  id: string;
  kind: SimDeviceKind;
  /** nets de los dos bornes */
  a: number;
  b: number;
  /** aparato al que pertenece: la bobina y sus contactos comparten clave */
  part: string;
  /** Temporizado: modo de retardo y si el contacto base es NC. */
  timer?: 'on' | 'off' | 'both';
  timerNC?: boolean;
  /** Bobina biestable: mantiene su estado tras desenergizarse. */
  latching?: boolean;
  /**
   * Conmutador de dos posiciones: este dispositivo es una de las dos salidas
   * del mismo conmutador y sólo una puede estar conectada a la vez. `group`
   * identifica el conmutador y `throw` es el número de salida.
   */
  changeover?: { group: string; throw: number };
}

export interface Circuit {
  devices: SimDevice[];
  /** net de alimentación y net de retorno */
  supply: [number, number];
}

export interface SimState {
  /** claves de aparato con la bobina energizada */
  energized: Set<string>;
  /** ids de dispositivos que conducen en este estado */
  closed: Set<string>;
  /** cargas energizadas: incluye bobinas, lámparas y motores */
  loads: Set<string>;
  /** nets con tensión en el último paso; sirve para pintar los cables */
  liveNets: Set<number>;
  iterations: number;
  stable: boolean;
  /** estado en el que se quedó oscilando, si no convergió */
  oscillating?: { energized: Set<string> };
}

const MAX_ITERATIONS = 40;
const CONDUCTIVE_CONTACT: ReadonlySet<SimDeviceKind> = new Set<SimDeviceKind>([
  'contactNO',
  'contactNC',
  'buttonNO',
  'buttonNC',
  'changeover',
  'fuse',
  'thermal',
]);

const LOAD_KINDS: ReadonlySet<SimDeviceKind> = new Set<SimDeviceKind>(['coil', 'lamp', 'motor']);

export interface SimOptions {
  /** ids de pulsadores presionados */
  pressed?: ReadonlySet<string>;
  /**
   * Posición de cada conmutador de dos posiciones, por grupo (el id del
   * registro). La posición 0 es la primera salida y la 1 la segunda; sólo una
   * de las dos queda conectada.
   */
  changeovers?: ReadonlyMap<string, number>;
  /**
   * Estado retenido del paso anterior. Un contactor real no olvida: si soltás
   * el pulsador, el contacto auxiliar lo mantiene. Arrancar siempre desde cero
   * haría imposible simular un enclavamiento.
   */
  initialEnergized?: Iterable<string>;
  /** máximo de iteraciones; útil para probar la detección de oscilación */
  maxIterations?: number;
  /** Temporizadores: por aparato, si ya cumplió el retardo. */
  timers?: ReadonlyMap<string, { onReady: boolean; offReady: boolean }>;
  /** Bobinas biestables que deben mantenerse energizadas. */
  latched?: ReadonlySet<string>;
  /** Bobinas biestables que se resetean en este paso. */
  reset?: ReadonlySet<string>;
  /**
   * Aparatos energizados por un registro compartido externo (corte 4, plan 010):
   * una bobina energizada en otro documento cierra los contactos del mismo
   * designador en este. No aporta energía local: sólo cierra contactos.
   */
  externalEnergized?: ReadonlySet<string>;
}

function setKey(set: ReadonlySet<string>): string {
  return [...set].sort().join('|');
}

export function simulate(circuit: Circuit, options: SimOptions = {}): SimState {
  const pressed = options.pressed ?? new Set<string>();
  const maxIterations = options.maxIterations ?? MAX_ITERATIONS;
  const { devices, supply } = circuit;
  const [live, ret] = supply;
  const externalEnergized = options.externalEnergized ?? new Set<string>();

  const byPart = new Map<string, SimDevice[]>();
  for (const device of devices) {
    const list = byPart.get(device.part) ?? [];
    list.push(device);
    byPart.set(device.part, list);
  }

  let energized = new Set<string>(options.initialEnergized ?? []);
  const seen = new Set<string>([setKey(energized)]);
  let oscillating: Set<string> | undefined;

  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    // 1. estado de cada contacto
    const closed = new Set<string>();
    for (const device of devices) {
      switch (device.kind) {
        case 'buttonNO':
          if (pressed.has(device.id)) closed.add(device.id);
          break;
        case 'buttonNC':
          if (!pressed.has(device.id)) closed.add(device.id);
          break;
        case 'contactNO':
          if (device.timer) {
            const ts = options.timers?.get(device.part);
            const onReady = ts?.onReady ?? false;
            const offReady = ts?.offReady ?? false;
            const coilOn = energized.has(device.part) || externalEnergized.has(device.part);
            if (device.timer === 'on') {
              // Conexión: cierra tras el retardo.
              if (coilOn && onReady) closed.add(device.id);
            } else if (device.timer === 'off') {
              // Desconexión: cierra mientras el coil está energizado o mientras
              // el retardo de apertura no se cumplió.
              if (coilOn || offReady) closed.add(device.id);
            } else {
              if (coilOn ? onReady : offReady) closed.add(device.id);
            }
          } else if (energized.has(device.part) || externalEnergized.has(device.part)) {
            closed.add(device.id);
          }
          break;
        case 'contactNC':
          if (device.timer) {
            const ts = options.timers?.get(device.part);
            const onReady = ts?.onReady ?? false;
            const offReady = ts?.offReady ?? false;
            const coilOn = energized.has(device.part) || externalEnergized.has(device.part);
            if (device.timer === 'on') {
              if (coilOn ? !onReady : true) closed.add(device.id);
            } else if (device.timer === 'off') {
              if (coilOn ? false : !offReady) closed.add(device.id);
            } else {
              if (coilOn ? !onReady : !offReady) closed.add(device.id);
            }
          } else if (!(energized.has(device.part) || externalEnergized.has(device.part))) {
            closed.add(device.id);
          }
          break;
        case 'fuse':
        case 'thermal':
          closed.add(device.id);
          break;
        case 'changeover': {
          // Conmutador de dos posiciones: sólo la salida de la posición actual
          // toca el común. La posición 0 es la primera salida.
          const info = device.changeover;
          const position = info ? (options.changeovers?.get(info.group) ?? 0) : 0;
          if (info && info.throw === position) closed.add(device.id);
          break;
        }
        default:
          // las cargas no conducen para el cálculo de continuidad
          break;
      }
    }

    // 2. alcanzabilidad desde fase y desde neutro, sólo con contactos
    const adjacent = new Map<number, number[]>();
    const link = (a: number, b: number): void => {
      const la = adjacent.get(a) ?? [];
      la.push(b);
      adjacent.set(a, la);
      const lb = adjacent.get(b) ?? [];
      lb.push(a);
      adjacent.set(b, lb);
    };
    for (const device of devices) {
      if (!CONDUCTIVE_CONTACT.has(device.kind)) continue;
      if (!closed.has(device.id)) continue;
      link(device.a, device.b);
    }
    const reach = (from: number): Set<number> => {
      const seenNets = new Set<number>([from]);
      const stack = [from];
      while (stack.length > 0) {
        const net = stack.pop()!;
        for (const next of adjacent.get(net) ?? []) {
          if (seenNets.has(next)) continue;
          seenNets.add(next);
          stack.push(next);
        }
      }
      return seenNets;
    };
    const liveNets = reach(live);
    const returnNets = reach(ret);

    // 3. cargas
    //
    // El motor es trifásico: en un esquema unifilar no tiene retorno, así que se
    // considera alimentado cuando al menos dos de sus bornes están sobre redes
    // con tensión. Exigirle fase y neutro lo dejaba siempre apagado.
    const motorLive = new Map<string, Set<number>>();
    for (const device of devices) {
      if (device.kind !== 'motor') continue;
      const nets = motorLive.get(device.part) ?? new Set<number>();
      if (liveNets.has(device.a)) nets.add(device.a);
      if (liveNets.has(device.b)) nets.add(device.b);
      motorLive.set(device.part, nets);
    }

    const loads = new Set<string>();
    const nextEnergized = new Set<string>();
    for (const device of devices) {
      if (!LOAD_KINDS.has(device.kind)) continue;
      if (device.kind === 'motor') {
        const phases = motorLive.get(device.part)?.size ?? 0;
        const straddles = (liveNets.has(device.a) && returnNets.has(device.b)) || (liveNets.has(device.b) && returnNets.has(device.a));
        if (phases >= 2 || straddles) loads.add(device.id);
        continue;
      }
      const forward = liveNets.has(device.a) && returnNets.has(device.b);
      const backward = liveNets.has(device.b) && returnNets.has(device.a);
      if (!forward && !backward) continue;
      loads.add(device.id);
      if (device.kind === 'coil') nextEnergized.add(device.part);
    }

    // Bobinas biestables: mantienen su estado aunque deje de llegarles tensión.
    if (options.latched) {
      for (const part of options.latched) {
        const isLatching = devices.some((d) => d.part === part && d.latching);
        if (!isLatching) continue;
        if (options.reset?.has(part)) continue;
        nextEnergized.add(part);
      }
    }

    if (setKey(nextEnergized) === setKey(energized)) {
      return { energized: nextEnergized, closed, loads, liveNets, iterations: iteration, stable: true };
    }

    const nextKey = setKey(nextEnergized);
    if (seen.has(nextKey)) {
      oscillating = nextEnergized;
      return {
        energized: nextEnergized,
        closed,
        loads,
        liveNets,
        iterations: iteration,
        stable: false,
        oscillating: { energized: oscillating },
      };
    }
    seen.add(nextKey);
    energized = nextEnergized;
  }

  return { energized, closed: new Set(), loads: new Set(), liveNets: new Set(), iterations: maxIterations, stable: false };
}
