/**
 * Motor TypeScript: implementación del contrato versionado.
 *
 * Es la única implementación del puerto en esta fase. Traduce la solicitud
 * validada al pipeline existente (`circuitFrom` → solver → fallos → direcciones →
 * flujo) y mapea los resultados al contrato (arrays planos, ids estables).
 */

import { circuitFrom, type BuiltCircuit } from '../sim/circuit.ts';
import type { Network } from '../editor/network.ts';
import type { CadeRecordModel } from '../model/project.ts';
import type { EngineCommand, EngineError, EngineRequest, EngineResponse, SimulationResult } from './types.ts';
import { validateEngineRequest } from './types.ts';
import type { BuiltCircuitInput, CircuitSnapshot, SimInputs, SimDeviceWire } from './types.ts';
import type { Engine } from './port.ts';
import { detectFaults } from '../sim/faults.ts';
import { motorDirections } from '../sim/direction.ts';
import { currentFlow } from '../sim/flow.ts';
import { simulate } from '../sim/solver.ts';
import type { SimState } from '../sim/solver.ts';
import type { SimulationFault } from '../sim/faults.ts';

/** Salida del caso de uso de simulación. */
export interface SimulationRunOutcome {
  state: SimState;
  fault: SimulationFault | null;
  motorDirections: Map<number, 1 | -1>;
  flow: { carrying: Set<number>; reversed: Set<number> };
}

/** Entrada del caso de uso: el estado del mundo tal como lo ve la simulación. */
export interface SimulationRunInput {
  records: CadeRecordModel[];
  built: BuiltCircuit;
  inputs: SimInputs;
}

function failure(request: EngineRequest, error: EngineError): EngineResponse {
  return { ...request, ok: false, error };
}

function success(
  request: EngineRequest,
  result: { op: 'load'; data: CircuitSnapshot } | { op: 'simulate'; data: SimulationResult },
): EngineResponse {
  return { ...request, ok: true, result };
}

function toCircuitSnapshot(built: BuiltCircuit): CircuitSnapshot {
  const devices: SimDeviceWire[] = built.circuit.devices.map((device) => ({
    id: device.id,
    kind: device.kind,
    a: device.a,
    b: device.b,
    part: device.part,
    timer: device.timer,
    timerNC: device.timerNC,
    latching: device.latching,
    changeover: device.changeover,
  }));
  return { devices, supply: built.circuit.supply };
}

function toSimulationResult(outcome: SimulationRunOutcome): SimulationResult {
  return {
    energized: [...outcome.state.energized].sort(),
    closed: [...outcome.state.closed].sort(),
    loads: [...outcome.state.loads].sort(),
    iterations: outcome.state.iterations,
    stable: outcome.state.stable,
    oscillating: outcome.state.oscillating
      ? { energized: [...outcome.state.oscillating.energized].sort() }
      : null,
    fault: outcome.fault
      ? {
          kind: outcome.fault.kind,
          nets: outcome.fault.nets,
          recordIds: [...outcome.fault.recordIds].sort((a, b) => a - b),
          culprit: outcome.fault.culprit
            ? { recordId: outcome.fault.culprit.recordId, pins: outcome.fault.culprit.pins }
            : null,
          tags: outcome.fault.tags,
          shortNode: outcome.fault.shortNode
            ? {
                key: outcome.fault.shortNode.key,
                sheet: outcome.fault.shortNode.sheet,
                x: outcome.fault.shortNode.x,
                y: outcome.fault.shortNode.y,
                kind: outcome.fault.shortNode.kind,
                records: [...outcome.fault.shortNode.records].sort((a, b) => a - b),
              }
            : null,
        }
      : null,
    motorDirections: [...outcome.motorDirections.entries()]
      .map(([recordId, direction]) => ({ recordId, direction }))
      .sort((a, b) => a.recordId - b.recordId),
    flow: {
      carrying: [...outcome.flow.carrying].sort((a, b) => a - b),
      reversed: [...outcome.flow.reversed].sort((a, b) => a - b),
    },
  };
}

/**
 * Caso de uso: un paso de simulación sobre un circuito ya armado.
 *
 * Este es el corazón de la frontera: la lógica eléctrica vive acá (dentro del
 * motor) y las vistas sólo consumen el resultado tipado.
 */
export function runSimulation(input: SimulationRunInput): SimulationRunOutcome {
  const { records, built, inputs } = input;
  const state = simulate(built.circuit, {
    pressed: new Set(inputs.pressed),
    changeovers: new Map(Object.entries(inputs.changeovers)),
    initialEnergized: new Set(inputs.initialEnergized),
    timers: new Map(Object.entries(inputs.timers)),
    latched: new Set(inputs.latched),
    maxIterations: inputs.maxIterations,
  });
  const fault = detectFaults(built.netlist, state);
  const directions = motorDirections(built, state);
  const flow = currentFlow(records, built, state);
  return { state, fault, motorDirections: directions, flow };
}

/**
 * Construye el circuito a partir de los registros persistidos (editor).
 */
export function buildCircuit(input: BuiltCircuitInput, network?: Network): BuiltCircuit | null {
  return circuitFrom(input.records, { openRecords: input.openRecords, network });
}

/**
 * Motor TypeScript: implementación del puerto sobre el contrato versionado.
 */
export class TypeScriptEngine implements Engine {
  private loaded: { projectRevision: number; records: CadeRecordModel[]; built: BuiltCircuit } | null = null;

  async execute(request: EngineRequest): Promise<EngineResponse> {
    const validation = validateEngineRequest(request);
    if (!validation.valid) {
      return failure(request, {
        code: 'invalid_request',
        message: 'solicitud inválida según el contrato',
        details: { issues: validation.issues },
      });
    }
    const command: EngineCommand = request.command;
    if (command.op === 'load') {
      const built = this.buildCircuit({
        records: command.payload.records,
        openRecords: new Set(command.payload.openRecords),
      });
      if (!built) {
        return failure(request, { code: 'circuit_build_failed', message: 'el circuito no armó' });
      }
      this.loaded = { projectRevision: request.projectRevision, records: command.payload.records, built };
      const result = { op: 'load' as const, data: toCircuitSnapshot(built) };
      return { ...request, ok: true, result };
    }

    const slot = this.loaded;
    if (!slot) {
      return failure(request, { code: 'engine_not_loaded', message: 'no hay revisión cargada' });
    }
    if (request.projectRevision < slot.projectRevision) {
      return failure(request, {
        code: 'stale_revision',
        message: 'la revisión del proyecto ya no coincide con la cargada',
        details: { currentRevision: slot.projectRevision, loadedRevision: slot.projectRevision },
      });
    }
    const outcome = runSimulation({ records: slot.records, built: slot.built, inputs: command.payload.inputs });
    return success(request, { op: 'simulate', data: toSimulationResult(outcome) });
  }

  buildCircuit(input: BuiltCircuitInput): BuiltCircuit | null {
    return buildCircuit(input);
  }
}
