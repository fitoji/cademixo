/**
 * Puerto del motor: la frontera que React (hoy) y Rust (mañana) implementan.
 *
 * El motor no conoce la UI ni el transporte. Recibe el contrato versionado y
 * devuelve respuestas versionadas; la capa de aplicación decide cómo se usa.
 */

import type { BuiltCircuitInput, EngineRequest, EngineResponse } from './types.ts';
import type { BuiltCircuit } from '../sim/circuit.ts';

export interface Engine {
  /** Ejecuta un comando contra el motor. */
  execute(request: EngineRequest): Promise<EngineResponse>;
  /** Construye el circuito a partir de los registros persistidos (editor). */
  buildCircuit(input: BuiltCircuitInput): BuiltCircuit | null;
}
