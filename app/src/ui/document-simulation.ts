/**
 * Simulación activa por documento (plan 010, corte 3).
 *
 * Antes había UNA ranura global: una sesión, un `snapshot`, un paso aceptado, un
 * reloj y unos controles accionados pertenecían a "el archivo abierto", así que
 * mirar otra pestaña era incompatible con seguir simulando. Este módulo mueve
 * ese estado a una colección **por dueño**: cada documento abierto tiene su
 * propio ejecutor/sesión y su propia red comprometida, asignados bajo demanda, y
 * el paso aceptado de uno nunca se aplica al otro.
 *
 * Dos reglas que el módulo no negocia:
 *
 * - **Una sola corrida activa.** La ranura `ownerId` admite un dueño; arrancar
 *   otro exige detener el anterior. Así el corte no promete coordinación entre
 *   documentos (eso es el corte 4, bloqueado hasta la evidencia D1).
 * - **Aceptación por identidad, no por número.** Las revisiones de dos sesiones
 *   pueden coincidir numéricamente, así que un frame se aplica sólo si coinciden
 *   el documento, el token de corrida y la revisión. Una respuesta vieja —exitosa
 *   o fallida— es un no-op: nunca apaga una corrida más nueva.
 *
 * El estado es puro: cada transición devuelve un estado nuevo (o el mismo si no
 * había nada que cambiar) y los efectos —sesiones, redes, temporizadores del
 * navegador— viven del lado de la app. La única pieza con efecto es
 * `DocumentSessions`, la fábrica de sesiones por dueño.
 */

import {
  changeoverPositions,
  isProtectionCode,
  SimulationSession,
  toSimulationFault,
  TypeScriptEngine,
} from '../engine/index.ts';
import type {
  CircuitSnapshot,
  Engine,
  ManagedExecutorFactory,
  ProtectionStates,
  SimInputs,
  SimulationFault,
  SimulationResult,
} from '../engine/index.ts';
import { startsOpen } from '../model/component-spec.ts';
import { apparatusKey } from '../model/project.ts';
import type { CadeRecordModel } from '../model/project.ts';
import type { Network } from '../editor/network.ts';
import type { DocumentId } from './open-documents.ts';

/** Retardo de los temporizadores con retardo del motor, en milisegundos. */
export const TIMER_DELAY_MS = 1000;

/** Posición de un temporizador dentro de un paso. */
export interface TimerReadiness {
  readonly onReady: boolean;
  readonly offReady: boolean;
}

/** Lo que el paso aporta a `SimInputs.timers` y a la vista. */
export interface TimerPlan {
  readonly timers: Readonly<Record<string, TimerReadiness>>;
  readonly timerReady: ReadonlySet<number>;
}

/**
 * Una corrida de UN documento. Nada acá se comparte con otro dueño: los
 * registros son los suyos, el reloj es el suyo y el paso aceptado también.
 */
export interface DocumentRun {
  readonly documentId: DocumentId;
  /** Identidad de este arranque; una respuesta con otro token no se aplica. */
  readonly token: number;
  /** Registros comprometidos del dueño: se simula el documento, no la hoja. */
  readonly records: CadeRecordModel[];
  /** Revisión de proyecto del `load` vigente, o `null` si todavía no hubo. */
  readonly revision: number | null;
  readonly snapshot: CircuitSnapshot | null;
  readonly accepted: SimulationResult | null;
  /** Reloj de la corrida, en milisegundos desde el arranque. */
  readonly tick: number;
  readonly timerStarts: Readonly<Record<string, number>>;
  readonly timerDeStarts: Readonly<Record<string, number>>;
  /** Aparatos accionados por el usuario (ids de registro). */
  readonly pressed: readonly number[];
  readonly protections: ProtectionStates;
  readonly tripped: readonly number[];
  readonly changeovers: Readonly<Record<string, number>>;
  /** Estado energizado del paso anterior: enclavamientos y temporizadores. */
  readonly latched: readonly string[];
  /** Combinación de entradas ya despachada; evita re-despachar lo mismo. */
  readonly lastDispatchKey: string | null;
  /** Hay `load` aceptado: el paso siguiente ya se puede despachar. */
  readonly running: boolean;
  /** Corte del paso vigente, si el motor detectó uno. */
  readonly fault: SimulationFault | null;
}

/** Estado completo: una corrida activa como máximo y los cortes retenidos. */
export interface DocumentSimulationState {
  readonly ownerId: DocumentId | null;
  readonly runs: Readonly<Record<DocumentId, DocumentRun>>;
  /** Último corte por documento: el lienzo marca el de la hoja que se mira. */
  readonly faults: Readonly<Record<DocumentId, SimulationFault | null>>;
}

export interface BeginRunInput {
  readonly documentId: DocumentId;
  readonly records: CadeRecordModel[];
}

export interface AcceptedLoad {
  readonly documentId: DocumentId;
  readonly token: number;
  readonly revision: number;
  readonly snapshot: CircuitSnapshot;
}

export interface AcceptedFrame {
  readonly documentId: DocumentId;
  readonly token: number;
  readonly revision: number;
  readonly result: SimulationResult;
}

export interface RejectedFrame {
  readonly documentId: DocumentId;
  readonly token: number;
  readonly transportFailed: boolean;
}

let runSequence = 0;

export function emptySimulation(): DocumentSimulationState {
  return { ownerId: null, runs: {}, faults: {} };
}

export function runOf(state: DocumentSimulationState, documentId: DocumentId | null): DocumentRun | null {
  if (documentId === null) return null;
  return state.runs[documentId] ?? null;
}

/** La corrida activa, sin importar qué documento se esté viendo. */
export function activeRun(state: DocumentSimulationState): DocumentRun | null {
  return runOf(state, state.ownerId);
}

export function retainedFaultOf(
  state: DocumentSimulationState,
  documentId: DocumentId | null,
): SimulationFault | null {
  if (documentId === null) return null;
  return state.faults[documentId] ?? null;
}

/** ¿La corrida `documentId`/`token` sigue siendo la vigente? */
export function isCurrentRun(
  state: DocumentSimulationState,
  documentId: DocumentId,
  token: number,
): boolean {
  const run = runOf(state, documentId);
  return run !== null && run.token === token;
}

function withRun(state: DocumentSimulationState, run: DocumentRun): DocumentSimulationState {
  return { ...state, runs: { ...state.runs, [run.documentId]: run } };
}

/**
 * Arranca la corrida del dueño indicado. Con otra corrida viva no reemplaza
 * nada: este corte admite una sola y el usuario detiene la anterior primero.
 */
export function beginRun(state: DocumentSimulationState, input: BeginRunInput): DocumentSimulationState {
  if (state.ownerId !== null) return state;
  runSequence += 1;
  const run: DocumentRun = {
    documentId: input.documentId,
    token: runSequence,
    records: input.records,
    revision: null,
    snapshot: null,
    accepted: null,
    tick: 0,
    timerStarts: {},
    timerDeStarts: {},
    pressed: [],
    protections: {},
    tripped: [],
    changeovers: {},
    latched: [],
    lastDispatchKey: null,
    running: false,
    fault: null,
  };
  // Un arranque nuevo olvida el corte retenido: describes el dibujo, no el de antes.
  const faults = { ...state.faults, [input.documentId]: null };
  return { ownerId: input.documentId, runs: { [input.documentId]: run }, faults };
}

/** Los registros del dueño cambiaron: la corrida simula el documento vigente. */
export function setRunRecords(
  state: DocumentSimulationState,
  documentId: DocumentId,
  records: CadeRecordModel[],
): DocumentSimulationState {
  const run = runOf(state, documentId);
  if (run === null || run.records === records) return state;
  return withRun(state, { ...run, records });
}

export function loadAccepted(state: DocumentSimulationState, accepted: AcceptedLoad): DocumentSimulationState {
  const run = runOf(state, accepted.documentId);
  if (run === null || run.token !== accepted.token) return state;
  // El paso anterior queda visible hasta que llegue el del circuito recargado.
  return withRun(state, {
    ...run,
    snapshot: accepted.snapshot,
    revision: accepted.revision,
    running: true,
  });
}

export function frameAccepted(state: DocumentSimulationState, frame: AcceptedFrame): DocumentSimulationState {
  const run = runOf(state, frame.documentId);
  // Identidad completa: documento, token y revisión del load vigente.
  if (run === null || run.token !== frame.token || run.revision !== frame.revision) return state;
  const nextLatched = [...frame.result.energized];
  const previous = new Set(run.latched);
  const next = new Set(nextLatched);
  const timerStarts: Record<string, number> = { ...run.timerStarts };
  const timerDeStarts: Record<string, number> = { ...run.timerDeStarts };
  for (const part of nextLatched) {
    if (previous.has(part)) continue;
    timerStarts[part] = run.tick;
    delete timerDeStarts[part];
  }
  for (const part of previous) {
    if (next.has(part)) continue;
    timerDeStarts[part] = run.tick;
    delete timerStarts[part];
  }
  const fault = toSimulationFault(frame.result.fault);
  return {
    ...withRun(state, {
      ...run,
      accepted: frame.result,
      latched: nextLatched,
      timerStarts,
      timerDeStarts,
      fault,
    }),
    faults: { ...state.faults, [frame.documentId]: fault },
  };
}

/**
 * Una respuesta no exitosa. Sólo la corrida vigente decide: un fallo viejo no
 * detiene la corrida nueva. La caída de transporte termina la corrida del dueño;
 * un rechazo del motor la deja viva, sin paso publicado.
 */
export function frameFailed(state: DocumentSimulationState, failure: RejectedFrame): DocumentSimulationState {
  const run = runOf(state, failure.documentId);
  if (run === null || run.token !== failure.token) return state;
  if (failure.transportFailed) return endRun(state, failure.documentId);
  return withRun(state, { ...run, accepted: null });
}

/** El load falló para esta corrida: se retira el paso, no la corrida en sí. */
export function clearAccepted(
  state: DocumentSimulationState,
  documentId: DocumentId,
  token: number,
): DocumentSimulationState {
  const run = runOf(state, documentId);
  if (run === null || run.token !== token || run.accepted === null) return state;
  return withRun(state, { ...run, accepted: null });
}

/** Cambia el estado accionado del dueño. Sin corrida no hay nada que accionar. */
export function updateRun(
  state: DocumentSimulationState,
  documentId: DocumentId,
  update: (run: DocumentRun) => DocumentRun,
): DocumentSimulationState {
  const run = runOf(state, documentId);
  if (run === null) return state;
  const next = update(run);
  if (next === run) return state;
  // La identidad de la corrida no la cambia un accionar.
  return withRun(state, { ...next, documentId: run.documentId, token: run.token });
}

export function withDispatchKey(
  state: DocumentSimulationState,
  documentId: DocumentId,
  token: number,
  key: string,
): DocumentSimulationState {
  const run = runOf(state, documentId);
  if (run === null || run.token !== token || run.lastDispatchKey === key) return state;
  return withRun(state, { ...run, lastDispatchKey: key });
}

/** El reloj corre sólo para la corrida vigente ya cargada. */
export function advanceClock(state: DocumentSimulationState, ms: number): DocumentSimulationState {
  const run = activeRun(state);
  if (run === null || !run.running || !(ms > 0)) return state;
  return withRun(state, { ...run, tick: run.tick + ms });
}

/** Detiene la corrida del dueño. Conserva el corte retenido y su registro. */
export function endRun(state: DocumentSimulationState, documentId: DocumentId): DocumentSimulationState {
  const run = runOf(state, documentId);
  if (run === null) return state;
  const runs = { ...state.runs };
  delete runs[documentId];
  return { ...state, ownerId: state.ownerId === documentId ? null : state.ownerId, runs };
}

/** Cierra el dueño: se lleva su corrida y su corte retenido. */
export function closeOwner(state: DocumentSimulationState, documentId: DocumentId): DocumentSimulationState {
  const stopped = endRun(state, documentId);
  if (!(documentId in stopped.faults)) return stopped;
  const faults = { ...stopped.faults };
  delete faults[documentId];
  return { ...stopped, faults };
}

export function clearRetainedFault(
  state: DocumentSimulationState,
  documentId: DocumentId,
): DocumentSimulationState {
  const current = state.faults[documentId];
  if (current === undefined || current === null) return state;
  return { ...state, faults: { ...state.faults, [documentId]: null } };
}

/** Estado por defecto de una protección: sin entrada, manda su código. */
export function protectionStateOf(code: number, state?: 'closed' | 'open'): 'closed' | 'open' {
  return state ?? (startsOpen(code) ? 'open' : 'closed');
}

/** Protecciones abiertas de un documento, según lo accionado en SU corrida. */
export function openProtectionsOf(
  records: readonly CadeRecordModel[],
  protections: ProtectionStates,
): Set<number> {
  const open = new Set<number>();
  for (const rec of records) {
    if (rec.kind !== 'component') continue;
    if (!isProtectionCode(rec.code)) continue;
    if (protectionStateOf(rec.code, protections[apparatusKey(rec)]) === 'open') open.add(rec.id);
  }
  return open;
}

/** Dispositivos del snapshot que el usuario tiene apretados (ids del contrato). */
export function pressedDevicesOf(
  snapshot: CircuitSnapshot | null,
  pressed: readonly number[],
): Set<string> {
  const out = new Set<string>();
  if (snapshot === null) return out;
  for (const device of snapshot.devices) {
    if (pressed.includes(Number(device.id.split(':')[0]))) out.add(device.id);
  }
  return out;
}

/** Combinación de entradas que dispara un `simulate` nuevo. */
export function dispatchKeyOf(run: DocumentRun): string {
  return JSON.stringify({
    pressed: [...pressedDevicesOf(run.snapshot, run.pressed)].sort(),
    positions: changeoverPositions(run.records, run.protections, { ...run.changeovers }),
    protections: [...openProtectionsOf(run.records, run.protections)].sort((a, b) => a - b),
  });
}

/** Entradas del contrato para el paso vigente del dueño. */
export function simulationInputsOf(run: DocumentRun): SimInputs {
  const plan = timerPlanOf(run);
  return {
    pressed: [...pressedDevicesOf(run.snapshot, run.pressed)],
    protections: {},
    changeovers: { ...changeoverPositions(run.records, run.protections, { ...run.changeovers }) },
    timers: { ...plan.timers },
    latched: [...run.latched],
    reset: [],
    initialEnergized: [...run.latched],
    maxIterations: undefined,
  };
}

/** Posición de los temporizadores del dueño en el reloj de SU corrida. */
export function timerPlanOf(run: DocumentRun, delayMs: number = TIMER_DELAY_MS): TimerPlan {
  const timers: Record<string, TimerReadiness> = {};
  const timerReady = new Set<number>();
  const snapshot = run.snapshot;
  if (snapshot === null) return { timers, timerReady };
  const latched = new Set(run.latched);
  for (const part of new Set(snapshot.devices.filter((d) => d.timer).map((d) => d.part))) {
    if (latched.has(part)) {
      const since = run.timerStarts[part];
      timers[part] = {
        onReady: since !== undefined && run.tick - since >= delayMs,
        offReady: false,
      };
    } else {
      const since = run.timerDeStarts[part];
      const elapsed = since === undefined ? 0 : run.tick - since;
      timers[part] = { onReady: false, offReady: elapsed < delayMs };
    }
  }
  for (const device of snapshot.devices) {
    if (device.timer && timers[device.part]?.onReady) timerReady.add(Number(device.id.split(':')[0]));
  }
  return { timers, timerReady };
}

/** Opciones del host: motor inyectado, ejecutor gestionado o el TS por defecto. */
export interface DocumentSessionsOptions {
  readonly executor?: Pick<Engine, 'execute'>;
  readonly managed?: { readonly factory: ManagedExecutorFactory; readonly timeoutMs: number };
}

interface OwnedSlot {
  /** Se completa al crear la ranura; el motor TS la lee en cada `load`. */
  session: SimulationSession | null;
  network: Network | undefined;
}

/**
 * Fábrica de sesiones por dueño. Cada documento recibe la suya bajo demanda y
 * con su propio proveedor de red: dos dibujos idénticos byte a byte siguen sin
 * compartir ejecutor ni red.
 *
 * `executor` y `managed` son las inyecciones del host de prueba: la sesión se
 * crea por dueño igual, así que tampoco ahí hay un motor mutable multiplexado.
 */
export class DocumentSessions {
  private readonly slots = new Map<DocumentId, OwnedSlot>();
  private readonly options: DocumentSessionsOptions;

  constructor(options: DocumentSessionsOptions = {}) {
    this.options = options;
  }

  sessionFor(documentId: DocumentId): SimulationSession {
    return this.slot(documentId).session!;
  }

  /** Red comprometida del dueño: la que su motor TS reutiliza al armar el circuito. */
  setNetwork(documentId: DocumentId, network: Network | undefined): void {
    this.slot(documentId).network = network;
  }

  networkOf(documentId: DocumentId): Network | undefined {
    return this.slots.get(documentId)?.network;
  }

  /** Invalida la corrida del dueño y descarta su sesión. */
  close(documentId: DocumentId): void {
    const slot = this.slots.get(documentId);
    if (slot === undefined) return;
    slot.session?.stop();
    this.slots.delete(documentId);
  }

  clear(): void {
    for (const id of [...this.slots.keys()]) this.close(id);
  }

  private slot(documentId: DocumentId): OwnedSlot {
    const existing = this.slots.get(documentId);
    if (existing !== undefined && existing.session !== null) return existing;
    const slot: OwnedSlot = existing ?? { session: null, network: undefined };
    this.slots.set(documentId, slot);
    slot.session = this.createSession(slot);
    return slot;
  }

  private createSession(slot: OwnedSlot): SimulationSession {
    const managed = this.options.managed;
    if (managed !== undefined) {
      return new SimulationSession({ managed: managed.factory, timeoutMs: managed.timeoutMs });
    }
    if (this.options.executor !== undefined) {
      return new SimulationSession({ executor: this.options.executor });
    }
    // Motor por defecto: TypeScript, una instancia por documento y con SU red.
    return new SimulationSession({
      executor: new TypeScriptEngine({ network: () => slot.network }),
    });
  }
}
