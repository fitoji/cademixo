/**
 * Motor de simulación — contrato versionado (frontera React ↔ motor Rust).
 *
 * Este módulo define el wire contract v1 del motor: la frontera estable que
 * React (hoy) y Rust (mañana) consumen. El contrato es JSON-serializable y no
 * filtra estructuras internas del motor (`Network`, `Map`, `Set`, clases,
 * callbacks, tipos de UI): los ids que viajan son los de aparato/registro y los
 * estados son uniones literales + arrays ordenados.
 *
 * Metas del contrato (ver `docs/plan-frontera-react-motor-rust.md`):
 *   - versionado (`protocolVersion`), `requestId` y `projectRevision` en toda
 *     solicitud/respuesta; las respuestas de revisiones obsoletas se descartan;
 *   - ids estables de aparato/operación, nunca índices de array ni ids efímeros
 *     de red;
 *   - errores discriminados por código, no texto libre como único canal.
 */

import type { CadeRecordModel } from '../model/project.ts';
import type { SimDeviceKind } from '../sim/solver.ts';
import type { PhaseConflict, PhaseTag } from '../sim/phase.ts';

/** Versión del contrato que este build entiende. */
export const ENGINE_PROTOCOL_VERSION = 1;

/** Operaciones mínimas del contrato. */
export type EngineOperation = 'load' | 'simulate';

/** Estado de una protección: `'closed'` conduce, `'open'` corta. */
export type ProtectionState = 'closed' | 'open';

/** Retardo de un temporizado: si ya cumplió la apertura / el cierre. */
export interface TimerState {
  onReady: boolean;
  offReady: boolean;
}

/**
 * Entradas de simulación. Los ids son estables: pulsadores por id de aparato,
 * protecciones por designador (`apparatusKey`) y conmutadores por id de registro.
 */
export interface SimInputs {
  /** ids de aparato con el pulsador presionado (`recordId:a-b`). */
  pressed: string[];
  /** aparatos protegidos y su estado. */
  protections: Record<string, ProtectionState>;
  /** conmutadores por id de registro: `0` o `1`. */
  changeovers: Record<string, number>;
  /** temporizadores por aparato: si ya cumplió on/off. */
  timers: Record<string, TimerState>;
  /** bobinas biestables que deben mantenerse energizadas. */
  latched: string[];
  /** bobinas biestables que se resetean en este paso. */
  reset: string[];
  /** estado retenido del paso anterior (aparatos energizados). */
  initialEnergized: string[];
  /** máximo de iteraciones del solver; usado por los tests de oscilación. */
  maxIterations?: number;
  /**
   * Aparatos energizados por registro compartido externo (plan 010, corte 4):
   * cierra contactos del mismo designador sin aportar energía local.
   */
  externalEnergized?: string[];
}

/** Dispositivo armado para el solver: plano (sin `Map`/`Set`). */
export interface SimDeviceWire {
  id: string;
  kind: SimDeviceKind;
  a: number;
  b: number;
  part: string;
  timer?: 'on' | 'off' | 'both';
  timerNC?: boolean;
  latching?: boolean;
  changeover?: { group: string; throw: number };
}

/** Circuito ya armado: dispositivos y suministro. */
export interface CircuitSnapshot {
  devices: SimDeviceWire[];
  supply: [number, number];
}

/** Carga una revisión: los registros persistidos + las protecciones abiertas. */
export interface LoadPayload {
  records: CadeRecordModel[];
  openRecords: number[];
}

/** Simula entradas (contactos, temporizadores, protecciones) sobre un circuito. */
export interface SimulatePayload {
  inputs: SimInputs;
}

export type EngineCommand =
  | { op: 'load'; payload: LoadPayload }
  | { op: 'simulate'; payload: SimulatePayload };

/** Oscilación detectada por el solver. */
export interface OscillationState {
  energized: string[];
}

/** Resultado de simulación en ids estables. */
export interface SimulationResult {
  energized: string[];
  closed: string[];
  loads: string[];
  iterations: number;
  stable: boolean;
  oscillating: OscillationState | null;
  fault: FaultResult | null;
  /** sentido de giro por motor: `recordId -> +1 horario | -1 antihorario`. */
  motorDirections: MotorDirectionResult[];
  /** tramos con tensión / corriente: ids de registro que cargan o conducen. */
  flow: { carrying: number[]; reversed: number[] };
}

export interface MotorDirectionResult {
  recordId: number;
  direction: 1 | -1;
}

/** Fallo de fase (corto / tierra) con su causa y ubicación. */
export interface FaultResult {
  kind: PhaseConflict;
  nets: [number, number];
  recordIds: number[];
  culprit: FaultCulpritWire | null;
  tags: [PhaseTag, PhaseTag];
  shortNode: FaultNodeWire | null;
}

export interface FaultCulpritWire {
  recordId: number;
  pins: [number, number];
}

export interface FaultNodeWire {
  key: string;
  sheet: number;
  x: number;
  y: number;
  kind: string;
  records: number[];
}

/** Solicitud del adaptador al motor. */
export interface EngineRequest {
  protocolVersion: number;
  requestId: string;
  projectRevision: number;
  command: EngineCommand;
}

/** Errores del contrato: discriminados por código + contexto estructurado. */
export type EngineErrorCode =
  | 'protocol_mismatch'
  | 'unknown_command'
  | 'invalid_request'
  | 'stale_revision'
  | 'engine_not_loaded'
  | 'circuit_build_failed';

export interface EngineError {
  code: EngineErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export type EngineResultData =
  | { op: 'load'; data: CircuitSnapshot }
  | { op: 'simulate'; data: SimulationResult };

export interface EngineSuccess extends EngineRequest {
  ok: true;
  result: EngineResultData;
}

export interface EngineFailure extends EngineRequest {
  ok: false;
  error: EngineError;
}

export type EngineResponse = EngineSuccess | EngineFailure;

/** Entrada de construcción de circuito (capa de aplicación/editor). */
export interface BuiltCircuitInput {
  records: CadeRecordModel[];
  openRecords: ReadonlySet<number>;
}

export interface EngineValidation {
  valid: boolean;
  issues: string[];
}

/**
 * Valida una solicitud contra el contrato. Sólo comprueba la forma mínima que
 * hace falta para no despachar trabajo inválido; la validación semántica del
 * circuito la hace el motor.
 */
export function validateEngineRequest(request: EngineRequest): EngineValidation {
  const issues: string[] = [];
  if (request.protocolVersion !== ENGINE_PROTOCOL_VERSION) issues.push('protocol_version');
  if (typeof request.requestId !== 'string' || request.requestId.trim() === '') issues.push('request_id');
  if (
    typeof request.projectRevision !== 'number' ||
    !Number.isInteger(request.projectRevision) ||
    request.projectRevision < 0
  ) {
    issues.push('project_revision');
  }
  const command = request.command;
  if (command.op === 'load') {
    const records = command.payload.records;
    if (!Array.isArray(records)) issues.push('command.load.payload.records');
  } else if (command.op === 'simulate') {
    const inputs = command.payload.inputs;
    if (inputs === null || typeof inputs !== 'object') {
      issues.push('command.simulate.payload.inputs');
    } else {
      const record = inputs as unknown as Record<string, unknown>;
      if (!Array.isArray(record['pressed'])) issues.push('command.simulate.payload.inputs.pressed');
      if (record['protections'] === null || typeof record['protections'] !== 'object') {
        issues.push('command.simulate.payload.inputs.protections');
      }
      if (record['changeovers'] === null || typeof record['changeovers'] !== 'object') {
        issues.push('command.simulate.payload.inputs.changeovers');
      }
      if (record['timers'] === null || typeof record['timers'] !== 'object') {
        issues.push('command.simulate.payload.inputs.timers');
      }
      if (!Array.isArray(record['latched'])) issues.push('command.simulate.payload.inputs.latched');
      if (!Array.isArray(record['reset'])) issues.push('command.simulate.payload.inputs.reset');
      if (!Array.isArray(record['initialEnergized'])) issues.push('command.simulate.payload.inputs.initialEnergized');
    }
  } else {
    issues.push('command.op');
  }
  return { valid: issues.length === 0, issues };
}
