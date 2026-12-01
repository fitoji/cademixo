/**
 * Coordinador de sesión de simulación sobre el puerto de motor (v1).
 *
 * El motor (TypeScript hoy, Rust/IPC/WASM mañana) es dueño de la semántica; el
 * coordinador es la capa de aplicación que decide cuándo y cómo se despachan los
 * comandos `load`/`simulate` del contrato versionado, sin conocer el solver.
 *
 * Responsabilidades:
 *  - secuenciar los comandos por executor (el `load` muta el estado interno);
 *  - asignar revisiones monotónicas, ids de request y generación de corrida;
 *  - aceptar un `simulate` sólo tras un `load` exitoso de la revisión activa;
 *  - invalidar corridas al parar o al cambiar de documento;
 *  - aplicar una respuesta sólo cuando corresponde a la operación enviada.
 */

import { buildLoadRequest, buildSimulateRequest } from './facade.ts';
import { ENGINE_PROTOCOL_VERSION } from './types.ts';
import type { CircuitSnapshot, EngineError, EngineRequest, EngineResponse, SimulationResult, SimInputs } from './types.ts';
import type { CadeRecordModel } from '../model/project.ts';
import type { Engine } from './port.ts';

export interface SimulationSessionOptions {
  /** Ejecuta el contrato versionado. Sólo se necesita `execute`: el motor
   * construye el circuito a partir de los records del payload `load`. */
  executor: Pick<Engine, 'execute'>;
}

export interface LoadSessionInput {
  records: CadeRecordModel[];
  openRecords: ReadonlySet<number>;
  requestId?: string;
  projectRevision?: number;
}

export interface SimulateSessionInput {
  records: CadeRecordModel[];
  openRecords: ReadonlySet<number>;
  inputs: SimInputs;
  requestId?: string;
  projectRevision?: number;
}

interface LoadedCircuit {
  /** Generación (epoch) de la corrida que acepta comandos actuales. */
  epoch: number;
  revision: number;
  snapshot: CircuitSnapshot;
  /** Clave del documento + protecciones abiertas que produjo este load. */
  key: string;
}

export interface SessionLoadSuccess {
  ok: true;
  /** `ensureLoad` reusó un load vigente con la misma clave. */
  cached: boolean;
  snapshot: CircuitSnapshot;
  revision: number;
}

export interface SessionCommandFailure {
  ok: false;
  /** El executor rechazó la promesa o la respuesta no aplicó. */
  transportFailed: boolean;
  error: EngineError | null;
}

export type SessionLoadResult = SessionLoadSuccess | SessionCommandFailure;

export interface SessionSimulateSuccess {
  ok: true;
  result: SimulationResult;
  revision: number;
}

export type SessionSimulateResult = SessionSimulateSuccess | SessionCommandFailure;

const engineError = (code: EngineError['code'], message: string): EngineError => ({ code, message });

const failure = (transportFailed: boolean, error: EngineError | null): SessionCommandFailure => ({ ok: false, transportFailed, error });

/** Clave estable de un load: contenido de los records + protecciones abiertas. */
function loadKeyOf(records: CadeRecordModel[], openRecords: ReadonlySet<number>): string {
  const recordsKey = records.map((record) => JSON.stringify(record)).join(';;');
  const openKey = [...openRecords].sort((a, b) => a - b).join(',');
  return `${recordsKey}#${openKey}`;
}

type DispatchOutcome = { response?: EngineResponse; transportFailed: boolean };

export class SimulationSession {
  private readonly executor: Pick<Engine, 'execute'>;
  private epoch = 0;
  private revisionCounter = 0;
  private sequenceCounter = 0;
  private loaded: LoadedCircuit | null = null;
  private lastAccepted: SessionSimulateSuccess | null = null;
  private chain: Promise<void> = Promise.resolve();

  constructor(options: SimulationSessionOptions) {
    this.executor = options.executor;
  }

  /** Generación de corrida actual: un load emitido o un paro la incrementa. */
  get currentEpoch(): number {
    return this.epoch;
  }

  get loadedRevision(): number | null {
    return this.loaded === null ? null : this.loaded.revision;
  }

  async load(input: LoadSessionInput): Promise<SessionLoadResult> {
    // Un cambio de documento invalida la corrida al ENCOLAR: una respuesta
    // vieja no puede aplicarse aunque la carga todavía espere turno.
    const epoch = ++this.epoch;
    return this.enqueue(async () => {
      const revision = input.projectRevision ?? ++this.revisionCounter;
      const generation = ++this.sequenceCounter;
      const requestId = input.requestId ?? `load-${generation}`;
      const request = buildLoadRequest({
        records: input.records,
        openRecords: input.openRecords,
        projectRevision: revision,
        requestId,
      });
      const outcome = await this.dispatch(request);
      if (this.epoch !== epoch) return failure(false, null);
      if (outcome.transportFailed || outcome.response === undefined) {
        this.loaded = null;
        return failure(true, null);
      }
      const response = outcome.response;
      if (!response.ok) {
        this.loaded = null;
        return failure(false, response.error);
      }
      if (response.protocolVersion !== ENGINE_PROTOCOL_VERSION) return failure(true, null);
      if (response.requestId !== requestId) return failure(true, null);
      if (response.projectRevision !== revision) return failure(true, null);
      if (response.result.op !== 'load') return failure(true, null);
      const snapshot = response.result.data;
      this.loaded = { epoch, revision, snapshot, key: loadKeyOf(input.records, input.openRecords) };
      return { ok: true, cached: false, snapshot, revision };
    });
  }

  async ensureLoad(input: LoadSessionInput): Promise<SessionLoadResult> {
    const key = loadKeyOf(input.records, input.openRecords);
    const current = this.loaded;
    if (current !== null && current.epoch === this.epoch && current.key === key) {
      return { ok: true, cached: true, snapshot: current.snapshot, revision: current.revision };
    }
    return this.load(input);
  }

  async simulate(input: SimulateSessionInput): Promise<SessionSimulateResult> {
    return this.enqueue(async () => {
      const loaded = this.loaded;
      const epoch = this.epoch;
      if (loaded === null || loaded.epoch !== epoch) {
        return failure(false, engineError('engine_not_loaded', 'no hay revisión cargada'));
      }
      if (input.projectRevision !== undefined && input.projectRevision !== loaded.revision) {
        // Sólo la revisión exacta de la corrida activa puede simularse; el
        // chequeo del runtime sólo descarta revisiones viejas, no futuras.
        return failure(false, engineError('stale_revision', 'la revisión del proyecto ya no coincide con la cargada'));
      }
      const revision = input.projectRevision ?? loaded.revision;
      const requestId = input.requestId ?? `sim-${++this.sequenceCounter}`;
      const request = buildSimulateRequest({
        records: input.records,
        openRecords: input.openRecords,
        inputs: input.inputs,
        projectRevision: revision,
        requestId,
      });
      const outcome = await this.dispatch(request);
      if (this.epoch !== epoch) return failure(false, null);
      if (outcome.transportFailed || outcome.response === undefined) return failure(true, null);
      const response = outcome.response;
      if (!response.ok) return failure(false, response.error);
      if (response.protocolVersion !== ENGINE_PROTOCOL_VERSION) return failure(true, null);
      if (response.requestId !== requestId) return failure(true, null);
      if (response.projectRevision !== revision) return failure(true, null);
      if (response.result.op !== 'simulate') return failure(true, null);
      const accepted: SessionSimulateSuccess = { ok: true, result: response.result.data, revision };
      this.lastAccepted = accepted;
      return accepted;
    });
  }

  /** Último resultado de simulación aceptado por la sesión. Las entradas que
   * llegan de una corrida invalidada no deben pisar este estado. */
  get lastAcceptedResult(): SimulationResult | null {
    return this.lastAccepted === null ? null : this.lastAccepted.result;
  }

  /** Invalida la corrida activa: un paro o un arranque nuevo la descarta aunque
   * alguna respuesta llegue tarde. */
  stop(): void {
    this.epoch += 1;
    this.loaded = null;
  }

  private dispatch(request: EngineRequest): Promise<DispatchOutcome> {
    return this.executor.execute(request).then(
      (response) => ({ response, transportFailed: false }),
      () => ({ transportFailed: true }),
    );
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.chain.then(operation, operation);
    this.chain = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}
