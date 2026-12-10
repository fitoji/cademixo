/**
 * Fachada de aplicación sobre el motor: la capa que React (hoy) y el futuro
 * adaptador (Rust/IPC/WASM) usan para hablar con el runtime.
 *
 * Aquí se construyen las solicitudes del contrato a partir del estado del
 * mundo y se adaptan las respuestas a las vistas. El runtime sigue siendo el
 * dueño de la semántica eléctrica.
 */

import type { Engine } from './port.ts';
import type {
  BuiltCircuitInput,
  EngineRequest,
  EngineResponse,
  ProtectionState,
  SimInputs,
  TimerState,
} from './types.ts';
import type { BuiltCircuit } from '../sim/circuit.ts';
import type { CadeRecordModel } from '../model/project.ts';

export interface LoadRequestInput {
  records: CadeRecordModel[];
  openRecords: ReadonlySet<number>;
  projectRevision: number;
  requestId: string;
}

export interface SimulateRequestInput {
  records: CadeRecordModel[];
  openRecords: ReadonlySet<number>;
  inputs: SimInputs;
  projectRevision: number;
  requestId: string;
}

/** Construye la solicitud `load` del contrato. */
export function buildLoadRequest(input: LoadRequestInput): EngineRequest {
  return {
    protocolVersion: 1,
    requestId: input.requestId,
    projectRevision: input.projectRevision,
    command: {
      op: 'load',
      payload: {
        records: input.records,
        openRecords: [...input.openRecords],
      },
    },
  };
}

/** Construye la solicitud `simulate` del contrato. */
export function buildSimulateRequest(input: SimulateRequestInput): EngineRequest {
  return {
    protocolVersion: 1,
    requestId: input.requestId,
    projectRevision: input.projectRevision,
    command: {
      op: 'simulate',
      payload: { inputs: toSimInputs(input.inputs) },
    },
  };
}

function toSimInputs(inputs: SimInputs): SimInputs {
  const protections: Record<string, ProtectionState> = {};
  for (const key of Object.keys(inputs.protections)) protections[key] = inputs.protections[key]!;
  const timers: Record<string, TimerState> = {};
  for (const key of Object.keys(inputs.timers)) timers[key] = { ...inputs.timers[key]! };
  return {
    pressed: [...inputs.pressed].sort(),
    protections,
    changeovers: { ...inputs.changeovers },
    timers,
    latched: [...inputs.latched].sort(),
    reset: [...inputs.reset].sort(),
    initialEnergized: [...inputs.initialEnergized].sort(),
    maxIterations: inputs.maxIterations,
    ...(inputs.externalEnergized && inputs.externalEnergized.length > 0
      ? { externalEnergized: [...inputs.externalEnergized].sort() }
      : {}),
  };
}

export interface SimulationFacade {
  execute(request: EngineRequest): Promise<EngineResponse>;
  buildCircuit(input: BuiltCircuitInput): BuiltCircuit | null;
}

/** Fachada sobre el runtime: la única puerta que la aplicación usa. */
export function createSimulationFacade(engine: Engine): SimulationFacade {
  return {
    execute: (request) => engine.execute(request),
    buildCircuit: (input) => engine.buildCircuit(input),
  };
}
