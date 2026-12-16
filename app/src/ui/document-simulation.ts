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
import { isMaintainedSwitch, specOf, startsOpen } from '../model/component-spec.ts';
import { apparatusKey, timerDelayMs } from '../model/project.ts';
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

export type SimulationMode = 'single' | 'all';

/** Estado completo: una corrida activa como máximo y los cortes retenidos. */
export interface DocumentSimulationState {
  readonly mode: SimulationMode;
  /** Dueño en modo single; null en modo all o sin corrida. */
  readonly ownerId: DocumentId | null;
  /** Participantes congelados al inicio en modo all; vacío en single. */
  readonly participants: readonly DocumentId[];
  readonly runs: Readonly<Record<DocumentId, DocumentRun>>;
  /** Último corte por documento: el lienzo marca el de la hoja que se mira. */
  readonly faults: Readonly<Record<DocumentId, SimulationFault | null>>;
  /**
   * Dueño de la falla que detuvo el conjunto coordinado (corte 4, S2), o `null`.
   * Se conserva después de la parada para poder etiquetarla; un Stop pedido por
   * el usuario no etiqueta a nadie, y un arranque nuevo olvida la etiqueta.
   */
  readonly stoppedBy: DocumentId | null;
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
  return { mode: 'single', ownerId: null, participants: [], runs: {}, faults: {}, stoppedBy: null };
}

export function isSimulationActive(state: DocumentSimulationState): boolean {
  return state.ownerId !== null || state.participants.length > 0;
}

export function participantIdsOf(state: DocumentSimulationState): readonly DocumentId[] {
  if (state.mode === 'all') return state.participants;
  return state.ownerId === null ? [] : [state.ownerId];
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

function freshRun(documentId: DocumentId, records: CadeRecordModel[]): DocumentRun {
  runSequence += 1;
  return {
    documentId,
    token: runSequence,
    records,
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
}

/**
 * Arranca la corrida del dueño indicado. Con otra corrida viva no reemplaza
 * nada: este corte admite una sola y el usuario detiene la anterior primero.
 */
export function beginRun(state: DocumentSimulationState, input: BeginRunInput): DocumentSimulationState {
  if (isSimulationActive(state)) return state;
  const run = freshRun(input.documentId, input.records);
  // Un arranque nuevo olvida el corte retenido: describes el dibujo, no el de antes.
  const faults = { ...state.faults, [input.documentId]: null };
  return {
    mode: 'single',
    ownerId: input.documentId,
    participants: [],
    runs: { [input.documentId]: run },
    faults,
    stoppedBy: null,
  };
}

export interface BeginAllRunInput {
  readonly participants: ReadonlyArray<{ readonly documentId: DocumentId; readonly records: CadeRecordModel[] }>;
}

/**
 * Arranca una corrida coordinada (corte 4, política a): todos los documentos
 * participantes como miembros congelados. All-or-none: el llamador sólo la
 * inicia cuando todos cargaron; el estado queda en "no corriendo" por miembro
 * hasta que cada load se acepte.
 */
export function beginAllRun(state: DocumentSimulationState, input: BeginAllRunInput): DocumentSimulationState {
  if (isSimulationActive(state)) return state;
  if (input.participants.length === 0) return state;
  const runs: Record<DocumentId, DocumentRun> = {};
  const faults = { ...state.faults };
  const participants: DocumentId[] = [];
  for (const p of input.participants) {
    participants.push(p.documentId);
    runs[p.documentId] = freshRun(p.documentId, p.records);
    faults[p.documentId] = null;
  }
  return { mode: 'all', ownerId: null, participants, runs, faults, stoppedBy: null };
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
  // En el conjunto ninguna falla es local: el paso publicado de los demás ya no
  // describe un conjunto completo, así que la falla de un miembro detiene todo
  // y queda etiquetada con su dueño (S2).
  if (state.mode === 'all') return stopAll(state, failure.documentId);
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

/** El reloj corre sólo para las corridas cargadas. */
export function advanceClock(state: DocumentSimulationState, ms: number): DocumentSimulationState {
  if (!(ms > 0) || !isSimulationActive(state)) return state;
  let next = state;
  for (const id of participantIdsOf(state)) {
    const run = runOf(next, id);
    if (run === null || !run.running) continue;
    next = withRun(next, { ...run, tick: run.tick + ms });
  }
  return next;
}

/**
 * Partes que un participante aporta al registro compartido (política a).
 *
 * El acoplamiento es bobina → contacto y se identifica por el designador
 * literal (`apparatusKey`): un contacto cierra con la bobina del mismo nombre
 * que esté energizada en otro documento. De ahí salen las tres exclusiones:
 *
 * - **Sólo bobinas.** El registro transporta acoplamiento, no energía: un 6009
 *   o un 8018 con el mismo nombre quedan por instancia aunque un frame los
 *   nombre, porque no tienen contactos que acoplar.
 * - **Sólo lo que el documento vigente todavía tiene.** Si se renombra la
 *   bobina, su clave vieja deja de ofrecerse en el acto, sin esperar el frame
 *   del circuito recargado (`setRunRecords` conserva el paso anterior a
 *   propósito). Sin esto el renombre no cortaría el vínculo hasta el próximo
 *   `simulate`.
 * - **Sólo designadores literales.** Un registro sin designador usa `#id:<id>`
 *   como clave propia y esos ids se repiten entre documentos: ofrecerlos
 *   emparejaría registros que CADe no empareja con nadie.
 */
function couplingPartsOf(run: DocumentRun): readonly string[] {
  const accepted = run.accepted;
  if (accepted === null) return [];
  const coils = new Set<string>();
  for (const rec of run.records) {
    if (rec.kind !== 'component') continue;
    if (specOf(rec.code).kind !== 'coil') continue;
    const key = apparatusKey(rec);
    if (key.startsWith('#')) continue;
    coils.add(key);
  }
  if (coils.size === 0) return [];
  return accepted.energized.filter((part) => coils.has(part));
}

/**
 * Registro compartido (plan 010, corte 4): unión de partes energizadas (bobinas)
 * de todos los participantes. Solo cruza este registro, no redes ni cables.
 */
export function sharedEnergizedParts(state: DocumentSimulationState): ReadonlySet<string> {
  const out = new Set<string>();
  if (state.mode !== 'all') return out;
  for (const id of state.participants) {
    const run = runOf(state, id);
    if (run === null) continue;
    for (const part of couplingPartsOf(run)) out.add(part);
  }
  return out;
}

/**
 * Partes energizadas externas para un participante: el registro global menos
 * nada, porque el contacto local debe responder al estado global. (El solver
 * usa esto sólo para cerrar contactos; la energía local la calcula él.)
 */
export function externalEnergizedFor(
  state: DocumentSimulationState,
  documentId: DocumentId,
): ReadonlySet<string> {
  if (state.mode !== 'all') return new Set();
  const out = new Set<string>();
  for (const id of state.participants) {
    if (id === documentId) continue;
    const run = runOf(state, id);
    if (run === null) continue;
    for (const part of couplingPartsOf(run)) out.add(part);
  }
  // También incluye los propios energizados aceptados? No: el solver ya los
  // calcula localmente. Los externos son los de OTROS documentos.
  return out;
}

/**
 * Detiene TODO el conjunto coordinado. `stoppedBy` es el dueño de la falla que
 * lo paró, o `null` cuando la parada la pidió el usuario.
 */
function stopAll(state: DocumentSimulationState, stoppedBy: DocumentId | null): DocumentSimulationState {
  return { ...state, mode: 'single', ownerId: null, participants: [], runs: {}, stoppedBy };
}

/** Detiene la corrida. En modo all, cualquier fin detiene TODO el conjunto. */
export function endRun(state: DocumentSimulationState, documentId: DocumentId): DocumentSimulationState {
  const run = runOf(state, documentId);
  if (run === null) return state;
  // En el conjunto, que un miembro termine es una falla: se detiene todo y se
  // etiqueta quién la causó (S2). Los cortes retenidos quedan para inspección.
  if (state.mode === 'all') return stopAll(state, documentId);
  const runs = { ...state.runs };
  delete runs[documentId];
  return { ...state, ownerId: state.ownerId === documentId ? null : state.ownerId, runs };
}

/** Detiene el conjunto coordinado completo, sin etiquetar falla. */
export function endAllRuns(state: DocumentSimulationState): DocumentSimulationState {
  if (!isSimulationActive(state)) return state;
  return stopAll(state, null);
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

/**
 * Primer participante con un corte vigente, en el orden congelado de la
 * membresía, o `null`. El dueño de la falla puede no ser el documento visible:
 * en un conjunto, el corte de un participante en segundo plano también detiene
 * y etiqueta la corrida (S2). En single el único participante es el dueño.
 */
export function faultedParticipantOf(state: DocumentSimulationState): DocumentId | null {
  for (const id of participantIdsOf(state)) {
    if (runOf(state, id)?.fault != null) return id;
  }
  return null;
}

/**
 * El usuario descarta el aviso de la parada etiquetada. No toca los cortes
 * retenidos: el aviso es del corte, la marca del documento es aparte.
 */
export function acknowledgeStop(state: DocumentSimulationState): DocumentSimulationState {
  if (state.stoppedBy === null) return state;
  return { ...state, stoppedBy: null };
}

/**
 * Propagación de operador (plan 010, corte 4, política a): 8008 mantenido.
 */
export interface OperatorPropagation {
  readonly documentId: DocumentId;
  readonly recordId: number;
  readonly pressed: boolean;
}

/**
 * Calcula asignaciones de estado para contactos interruptor mantenidos
 * (8008-8011) con el mismo designador literal no vacío y el mismo código, en
 * los OTROS participantes de una corrida "todos".
 *
 * La acción directa emite una **asignación** de estado (pulsado / no pulsado),
 * nunca un toggle, así que aplicarla dos veces deja el mismo resultado. No
 * propaga en modo single, ni para etiquetas vacías, ni para tipos
 * incompatibles o momentáneos, ni para familias que no son el interruptor
 * mantenido (`isMaintainedSwitch`): selectores, finales de carrera y 8100
 * conservan su estado por documento.
 */
export function propagateMaintainedSwitch(
  state: DocumentSimulationState,
  source: {
    readonly documentId: DocumentId;
    readonly records: readonly CadeRecordModel[];
    readonly recordId: number;
    readonly pressed: boolean;
  },
): OperatorPropagation[] {
  if (state.mode !== 'all') return [];
  if (!state.participants.includes(source.documentId)) return [];
  const sourceRec = source.records.find((r) => r.id === source.recordId);
  if (!sourceRec || sourceRec.kind !== 'component') return [];
  if (!isMaintainedSwitch(sourceRec.code)) return [];
  const designator = sourceRec.designator;
  if (designator === '') return [];
  const out: OperatorPropagation[] = [];
  for (const participantId of state.participants) {
    if (participantId === source.documentId) continue;
    const run = runOf(state, participantId);
    if (!run) continue;
    for (const rec of run.records) {
      if (rec.kind !== 'component') continue;
      if (rec.code !== sourceRec.code) continue;
      if (rec.designator !== designator) continue;
      out.push({ documentId: participantId, recordId: rec.id, pressed: source.pressed });
    }
  }
  return out;
}

/**
 * Suelta un pulsador momentáneo (8000-8007) que el usuario ya apretó.
 *
 * El pulso de un momentáneo se arma con la apretada y se deshace solo con un
 * temporizador del lado de la app (`MOMENTARY_PULSE_MS`), así que la soltada
 * llega después y puede encontrar otra cosa: por eso va atada al documento que
 * recibió el clic y al token de la corrida que agendó el pulso.
 *
 * - **Por documento.** Dos documentos pueden contener los mismos ids de registro
 *   (el mismo dibujo abierto dos veces), así que soltar "el registro N" sin
 *   dueño cancelaría el pulso del otro participante.
 * - **Por token.** Si la corrida se detuvo y volvió a arrancar, el handle viejo
 *   ya no manda: soltaría un pulsador de una corrida ajena.
 */
export function releaseMomentary(
  state: DocumentSimulationState,
  documentId: DocumentId,
  token: number,
  recordId: number,
): DocumentSimulationState {
  return updateRun(state, documentId, (run) =>
    run.token !== token || !run.pressed.includes(recordId)
      ? run
      : { ...run, pressed: run.pressed.filter((id) => id !== recordId) },
  );
}

/** Aplica una asignación de estado (pulsado/no pulsado) a un registro. */
export function applyPressedState(
  state: DocumentSimulationState,
  documentId: DocumentId,
  recordId: number,
  pressed: boolean,
): DocumentSimulationState {
  return updateRun(state, documentId, (run) => {
    const has = run.pressed.includes(recordId);
    if (pressed === has) return run;
    const next = pressed ? [...run.pressed, recordId] : run.pressed.filter((id) => id !== recordId);
    return { ...run, pressed: next };
  });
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
export function dispatchKeyOf(run: DocumentRun, externalEnergized?: ReadonlySet<string>): string {
  const external = externalEnergized && externalEnergized.size > 0 ? [...externalEnergized].sort() : [];
  return JSON.stringify({
    pressed: [...pressedDevicesOf(run.snapshot, run.pressed)].sort(),
    positions: changeoverPositions(run.records, run.protections, { ...run.changeovers }),
    protections: [...openProtectionsOf(run.records, run.protections)].sort((a, b) => a - b),
    external,
  });
}

/** Entradas del contrato para el paso vigente del dueño. */
export function simulationInputsOf(run: DocumentRun, externalEnergized?: ReadonlySet<string>): SimInputs {
  const plan = timerPlanOf(run);
  const external = externalEnergized && externalEnergized.size > 0 ? [...externalEnergized].sort() : undefined;
  return {
    pressed: [...pressedDevicesOf(run.snapshot, run.pressed)],
    protections: {},
    changeovers: { ...changeoverPositions(run.records, run.protections, { ...run.changeovers }) },
    timers: { ...plan.timers },
    latched: [...run.latched],
    reset: [],
    initialEnergized: [...run.latched],
    maxIterations: undefined,
    ...(external ? { externalEnergized: external } : {}),
  };
}

/** Posición de los temporizadores del dueño en el reloj de SU corrida. */
export function timerPlanOf(run: DocumentRun, delayMs: number = TIMER_DELAY_MS): TimerPlan {
  const timers: Record<string, TimerReadiness> = {};
  const timerReady = new Set<number>();
  const snapshot = run.snapshot;
  if (snapshot === null) return { timers, timerReady };
  const latched = new Set(run.latched);
  // La temporización guardada en la cabecera de la bobina (escala + valor en
  // CADe) manda sobre el retardo histórico de 1 s. Se indexa por aparato, la
  // misma clave que comparten la bobina T1 y su contacto 7007 T1.
  const delays = new Map<string, number>();
  for (const rec of run.records) {
    const delay = timerDelayMs(rec.timerSetting);
    if (delay !== null) delays.set(apparatusKey(rec), delay);
  }
  for (const part of new Set(snapshot.devices.filter((d) => d.timer).map((d) => d.part))) {
    const partDelay = delays.get(part) ?? delayMs;
    if (latched.has(part)) {
      const since = run.timerStarts[part];
      timers[part] = {
        onReady: since !== undefined && run.tick - since >= partDelay,
        offReady: false,
      };
    } else {
      const since = run.timerDeStarts[part];
      const elapsed = since === undefined ? 0 : run.tick - since;
      timers[part] = { onReady: false, offReady: elapsed < partDelay };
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
