/**
 * Frontera del motor de simulación.
 *
 * Re-exporta el contrato versionado y las operaciones del motor para que la
 * aplicación (React hoy) y el futuro adaptador (Rust/IPC/WASM) consuman la misma
 * puerta, sin llegar al solver.
 */

export * from './types.ts';
export type { Engine } from './port.ts';
export {
  TypeScriptEngine,
  buildCircuit,
  runSimulation,
  toSimulationFault,
  type SimulationRunInput,
  type SimulationRunOutcome,
} from './runtime.ts';
export {
  createSimulationFacade,
  buildLoadRequest,
  buildSimulateRequest,
  type LoadRequestInput,
  type SimulateRequestInput,
} from './facade.ts';
export {
  SimulationSession,
  type LoadSessionInput,
  type ManagedExecutorFactory,
  type ManagedHandle,
  type SessionClock,
  type SimulateSessionInput,
  type SimulationSessionOptions,
} from './simulation-session.ts';
export { circuitFrom } from '../sim/circuit.ts';
export { detectFaults, isSupplyCode, phasesByNet, phasesByWire } from '../sim/faults.ts';
export type { SimulationFault } from '../sim/faults.ts';
export type { PhaseTag } from '../sim/phase.ts';
export { isProtectionCode } from '../sim/netlist.ts';
export {
  buildConnections,
  type ConnectionCircuit,
  type ConnectionCircuitKind,
  type ConnectionRow,
  type ConnectionTerminal,
} from '../sim/connections.ts';
export { motorDirections } from '../sim/direction.ts';
export { currentFlow } from '../sim/flow.ts';
export { visualStatesOf, type VisualContext, type VisualState } from '../sim/visual.ts';
export { changeoverPositions, groupIdsWith, linkedProtection } from '../sim/apparatus.ts';
export type { ProtectionStates } from '../sim/apparatus.ts';
