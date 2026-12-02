/**
 * Registro de simulación: eventos observados de una corrida.
 *
 * Es un ayudante puro, propiedad de `App`, no del panel: recibe la muestra que
 * la aplicación **ya aceptó** y devuelve un registro nuevo. No llama al solver,
 * no lee el DOM ni el estado de render, y no mide electricidad: una transición
 * observada no dice por qué ocurrió ni con qué precisión física.
 *
 * Dos decisiones que el registro no negocia:
 *
 * - El estado presente al arrancar es base, no transición: `beginLog` no emite
 *   una fila por cada aparato ya energizado, que sepultaría los cambios útiles.
 * - Sin cambio en la muestra no hay evento. Frames repetidos, re-render,
 *   Strict Mode, cleanup y paradas no sintetizan flancos de bajada.
 *
 * El reloj entra inyectado (`now`) y se mide contra el arranque aceptado: los
 * milisegundos describen cuándo se observó, no cuándo resolvió el motor.
 */

/** Tope de filas vivas: lo anterior se resume en `omitted`. */
export const MAX_EVENTS = 200;

export type SimulationEventKind =
  | 'inicio'
  | 'energizado'
  | 'desenergizado'
  | 'proteccion'
  | 'falla'
  | 'fin';

/** Rótulo verificado de un aparato. Sin esto el evento queda informativo. */
export type SimulationEventTarget = {
  recordId: number;
  designator: string;
  sheet: number;
  label: string;
};

export type SimulationEvent = {
  /** Secuencia monótona dentro de la corrida, arranca en 1. */
  seq: number;
  /** Milisegundos observados desde el arranque aceptado. Nunca decrece. */
  ms: number;
  kind: SimulationEventKind;
  target: SimulationEventTarget | null;
  detail: string;
};

/** Lo que la aplicación observó después de aceptar un paso. */
export type SimulationSample = {
  energized: readonly string[];
  tripped: readonly string[];
  fault: { detail: string } | null;
};

export type SimulationEventLog = {
  /** Instante del arranque aceptado; `null` antes del primer arranque. */
  origin: number | null;
  seq: number;
  events: SimulationEvent[];
  omitted: number;
  energized: string[];
  tripped: string[];
  fault: string | null;
  ended: boolean;
};

export type SimulationEndReason = 'detenido' | 'falla' | 'transporte';

const END_DETAIL: Record<SimulationEndReason, string> = {
  detenido: 'Simulación detenida',
  falla: 'Detenida por falla eléctrica',
  transporte: 'Interrumpida por el transporte',
};

/** Resuelve un id de registro a su rótulo, o `null` si no es verificable. */
export type ResolveTarget = (id: string) => SimulationEventTarget | null;

const VACIO: SimulationEventLog = {
  origin: null,
  seq: 0,
  events: [],
  omitted: 0,
  energized: [],
  tripped: [],
  fault: null,
  ended: false,
};

/** Registro vacío: el estado de un documento que todavía no simuló. */
export function emptyLog(): SimulationEventLog {
  return { ...VACIO, events: [], energized: [], tripped: [] };
}

/**
 * Abre un registro nuevo en un arranque aceptado.
 *
 * Descarta el registro anterior —también el de una corrida detenida que se está
 * inspeccionando— y toma la muestra inicial como base, sin filas de transición.
 */
export function beginLog(now: number, sample: SimulationSample): SimulationEventLog {
  return {
    origin: now,
    seq: 1,
    events: [{ seq: 1, ms: 0, kind: 'inicio', target: null, detail: 'Simulación iniciada' }],
    omitted: 0,
    energized: [...sample.energized],
    tripped: [...sample.tripped],
    fault: sample.fault?.detail ?? null,
    ended: false,
  };
}

/**
 * Orden estable dentro de una misma muestra: por id de registro del documento y,
 * sin rótulo resuelto, por el id crudo. No depende del orden en que el motor
 * devolvió los conjuntos.
 */
function comparar(a: string, b: string, resolver: ResolveTarget): number {
  const ra = resolver(a)?.recordId;
  const rb = resolver(b)?.recordId;
  if (ra !== undefined && rb !== undefined && ra !== rb) return ra - rb;
  if (ra !== undefined && rb === undefined) return -1;
  if (ra === undefined && rb !== undefined) return 1;
  return a.localeCompare(b, 'es', { numeric: true });
}

function agregar(
  log: SimulationEventLog,
  kind: SimulationEventKind,
  ms: number,
  target: SimulationEventTarget | null,
  detail: string,
): void {
  log.seq += 1;
  log.events.push({ seq: log.seq, ms, kind, target, detail });
  if (log.events.length > MAX_EVENTS) {
    log.omitted += log.events.length - MAX_EVENTS;
    log.events.splice(0, log.events.length - MAX_EVENTS);
  }
}

/**
 * Anota lo que cambió entre la última muestra observada y la nueva.
 *
 * Orden de la muestra: protecciones disparadas, aparatos energizados, aparatos
 * desenergizados y, al final, la falla real. `sample === null` (sin paso
 * aceptado) devuelve el mismo registro sin tocarlo.
 */
export function observeSample(
  log: SimulationEventLog,
  sample: SimulationSample | null,
  now: number,
  resolver: ResolveTarget,
): SimulationEventLog {
  if (!sample || log.origin === null) return log;

  const ms = Math.max(0, now - log.origin);
  const previos = new Set(log.energized);
  const previosTrip = new Set(log.tripped);
  const siguientes = new Set(sample.energized);
  const siguientesTrip = new Set(sample.tripped);

  const disparadas = [...siguientesTrip].filter((id) => !previosTrip.has(id)).sort((a, b) => comparar(a, b, resolver));
  const encendidos = [...siguientes].filter((id) => !previos.has(id)).sort((a, b) => comparar(a, b, resolver));
  const apagados = [...previos].filter((id) => !siguientes.has(id)).sort((a, b) => comparar(a, b, resolver));

  const falla = sample.fault?.detail ?? null;
  if (disparadas.length === 0 && encendidos.length === 0 && apagados.length === 0 && falla === log.fault) {
    return log;
  }

  const next: SimulationEventLog = {
    ...log,
    events: [...log.events],
    energized: [...siguientes],
    tripped: [...siguientesTrip],
  };

  for (const [kind, ids] of [
    ['proteccion', disparadas],
    ['energizado', encendidos],
    ['desenergizado', apagados],
  ] as const) {
    for (const id of ids) {
      const target = resolver(id);
      agregar(next, kind, ms, target, target ? target.label : `Aparato ${id} (sin rótulo verificado)`);
    }
  }

  if (falla !== null && falla !== log.fault) {
    agregar(next, 'falla', ms, null, falla);
  }
  next.fault = falla;

  return next;
}

/**
 * Cierra el registro con un único motivo.
 *
 * Detenido, falla eléctrica e interrupción de transporte se distinguen aunque
 * compartan la muestra final. Un segundo cierre no reescribe el motivo real.
 */
export function endLog(
  log: SimulationEventLog,
  reason: SimulationEndReason,
  now: number,
  _resolver?: ResolveTarget,
): SimulationEventLog {
  if (log.origin === null || log.ended) return log;

  const next: SimulationEventLog = { ...log, events: [...log.events], ended: true };
  agregar(next, 'fin', Math.max(0, now - log.origin), null, END_DETAIL[reason]);
  return next;
}
