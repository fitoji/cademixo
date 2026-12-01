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
 *  - aplicar una respuesta sólo cuando corresponde a la operación enviada;
 *  - recuperar un ejecutor colgado: deadline por comando, retiro del handle y
 *    terminación confirmada antes de aceptar un reemplazo.
 *
 * Dos caminos conviven:
 *  - `executor`: execute-only, sin deadline (comportamiento legado intacto; el
 *    motor TypeScript en proceso sigue siendo el default);
 *  - `managed`: fábrica de handles con identidad opaca y `terminate()` que sólo
 *    resuelve `true` cuando el ejecutor efectivamente terminó.
 */

import { buildLoadRequest, buildSimulateRequest } from './facade.ts';
import { ENGINE_PROTOCOL_VERSION } from './types.ts';
import type { CircuitSnapshot, EngineError, EngineRequest, EngineResponse, SimulationResult, SimInputs } from './types.ts';
import type { CadeRecordModel } from '../model/project.ts';
import type { Engine } from './port.ts';

/** Reloj inyectable para los deadlines: los tests lo controlan sin sleeps. */
export interface SessionClock {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const SYSTEM_CLOCK: SessionClock = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
};

/**
 * Handle de un ejecutor gestionado. `id` es opaco y único por instancia: una
 * respuesta sólo se aplica si el handle sigue siendo el activo.
 */
export interface ManagedHandle {
  readonly id: string;
  execute(request: EngineRequest): Promise<EngineResponse>;
  /** Resuelve `true` sólo cuando el ejecutor terminó de verdad (no al pedirlo). */
  terminate(): Promise<boolean>;
  /**
   * Señal opcional de salida real del ejecutor (esperada o no). La sesión la
   * observa para retirar el handle apenas termina, sin esperar un deadline.
   * No reemplaza a `terminate`: `terminate` la pide, `exit` la observa.
   */
  readonly exit?: Promise<void>;
}

/** Fábrica de handles: cada `create` arranca un ejecutor nuevo desde cero. */
export interface ManagedExecutorFactory {
  create(): ManagedHandle;
}

export interface SimulationSessionOptions {
  /** Ejecutor execute-only (camino legado, sin deadline). */
  executor?: Pick<Engine, 'execute'>;
  /** Fábrica de ejecutores gestionados: cada handle arranca desde cero. */
  managed?: ManagedExecutorFactory;
  /** Deadline por comando despachado; obligatorio con `managed`. */
  timeoutMs?: number;
  /** Reloj inyectable para los deadlines. */
  clock?: SessionClock;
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

type DispatchOutcome = {
  response?: EngineResponse;
  transportFailed: boolean;
  /** El deadline venció: la cola se libera y el handle se retira. */
  timedOut?: boolean;
  /** La terminación anterior no está confirmada: no se despacha nada. */
  unavailable?: boolean;
};

interface RetiringHandle {
  id: string;
  /** `true` sólo cuando la terminación fue observada y confirmada. */
  confirmed: boolean;
}

export class SimulationSession {
  private readonly executor: Pick<Engine, 'execute'> | null;
  private readonly managed: ManagedExecutorFactory | null;
  private readonly timeoutMs: number;
  private readonly clock: SessionClock;
  private epoch = 0;
  private revisionCounter = 0;
  private sequenceCounter = 0;
  private loaded: LoadedCircuit | null = null;
  private lastAccepted: SessionSimulateSuccess | null = null;
  private handle: ManagedHandle | null = null;
  private retiring: RetiringHandle | null = null;
  private chain: Promise<void> = Promise.resolve();

  constructor(options: SimulationSessionOptions) {
    if (options.managed !== undefined) {
      if (options.executor !== undefined) throw new Error('SimulationSession accepts an executor or a managed factory, not both');
      if (options.timeoutMs === undefined || !(options.timeoutMs > 0)) {
        throw new Error('a managed executor requires a positive timeoutMs');
      }
      this.executor = null;
      this.managed = options.managed;
      this.timeoutMs = options.timeoutMs;
      this.clock = options.clock ?? SYSTEM_CLOCK;
      return;
    }
    if (options.executor !== undefined) {
      this.executor = options.executor;
      this.managed = null;
      this.timeoutMs = 0;
      this.clock = options.clock ?? SYSTEM_CLOCK;
      return;
    }
    throw new Error('SimulationSession requires an executor or a managed factory');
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
      // Con la terminación anterior sin confirmar no se crea ni se despacha
      // nada: el reemplazo recién arranca cuando el handle viejo terminó.
      if (!this.available()) return failure(true, null);
      const revision = input.projectRevision ?? ++this.revisionCounter;
      const generation = ++this.sequenceCounter;
      const requestId = input.requestId ?? `load-${generation}`;
      const request = buildLoadRequest({
        records: input.records,
        openRecords: input.openRecords,
        projectRevision: revision,
        requestId,
      });
      const outcome = await this.dispatchCommand(request);
      if (outcome.timedOut || outcome.unavailable) return failure(true, null);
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
      if (!this.available()) return failure(true, null);
      const revision = input.projectRevision ?? loaded.revision;
      const requestId = input.requestId ?? `sim-${++this.sequenceCounter}`;
      const request = buildSimulateRequest({
        records: input.records,
        openRecords: input.openRecords,
        inputs: input.inputs,
        projectRevision: revision,
        requestId,
      });
      const outcome = await this.dispatchCommand(request);
      if (outcome.timedOut || outcome.unavailable) return failure(true, null);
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

  /** ¿Se puede crear/despachar? Sólo con la terminación anterior confirmada. */
  private available(): boolean {
    return this.retiring === null || this.retiring.confirmed;
  }

  private acquireHandle(): ManagedHandle | null {
    if (!this.available()) return null;
    if (this.handle === null) {
      const handle = this.managed!.create();
      this.handle = handle;
      // Salida real (esperada o no): se retira ya, con salida confirmada.
      handle.exit?.then(
        () => this.handleExited(handle),
        () => this.handleExited(handle),
      );
    }
    return this.handle;
  }

  /**
   * El ejecutor terminó por su cuenta: se retira en el acto. La salida observada
   * es confirmación suficiente para aceptar un handle nuevo; nunca se reutiliza
   * el que murió.
   */
  private handleExited(handle: ManagedHandle): void {
    if (this.handle !== null && this.handle.id === handle.id) {
      this.handle = null;
      this.loaded = null;
      this.lastAccepted = null;
    }
    if (this.retiring === null) {
      this.retiring = { id: handle.id, confirmed: true };
    } else if (this.retiring.id === handle.id) {
      this.retiring.confirmed = true;
    }
  }

  /**
   * Retira un handle: invalida su snapshot y resultado retenido, pide la
   * terminación una sola vez y observa su confirmación por separado. Un throw
   * síncrono o un rechazo dejan la terminación sin confirmar (fail closed).
   */
  private retire(handle: ManagedHandle): void {
    if (this.handle !== null && this.handle.id === handle.id) this.handle = null;
    if (this.retiring !== null && this.retiring.id === handle.id) return;
    const record: RetiringHandle = { id: handle.id, confirmed: false };
    this.retiring = record;
    let termination: Promise<boolean>;
    try {
      termination = handle.terminate();
    } catch {
      return;
    }
    Promise.resolve(termination).then(
      (stopped) => {
        if (stopped) record.confirmed = true;
      },
      () => {
        // La terminación falló: queda sin confirmar y no se reutiliza el handle.
      },
    );
  }

  private dispatchCommand(request: EngineRequest): Promise<DispatchOutcome> {
    if (this.managed === null) {
      // Camino legado: sin deadline, comportamiento intacto.
      return this.dispatch(request);
    }
    const handle = this.acquireHandle();
    if (handle === null) return Promise.resolve({ transportFailed: true, unavailable: true });
    return this.dispatchManaged(handle, request).then((outcome) => {
      if (outcome.timedOut) {
        // Antes de exponer el fallo y de soltar la cola: retirar el handle e
        // invalidar snapshot y resultado retenido.
        this.retire(handle);
        this.loaded = null;
        this.lastAccepted = null;
      }
      return outcome;
    });
  }

  /**
   * Despacha en un handle gestionado con deadline. El deadline corre desde el
   * despacho (no desde el encolado) y resuelve el llamador una sola vez; la
   * terminación se observa aparte.
   */
  private dispatchManaged(handle: ManagedHandle, request: EngineRequest): Promise<DispatchOutcome> {
    return new Promise<DispatchOutcome>((resolve) => {
      let settled = false;
      let timer: unknown;
      const finish = (outcome: DispatchOutcome): void => {
        if (settled) return;
        settled = true;
        if (timer !== undefined) this.clock.clearTimeout(timer);
        resolve(outcome);
      };
      timer = this.clock.setTimeout(() => finish({ transportFailed: true, timedOut: true }), this.timeoutMs);
      let execution: Promise<EngineResponse>;
      try {
        execution = Promise.resolve(handle.execute(request));
      } catch {
        finish({ transportFailed: true });
        return;
      }
      execution.then(
        (response) => {
          // Identidad antes que cualquier otra correlación: una respuesta de un
          // handle retirado no se aplica aunque la época y el requestId coincidan.
          if (this.handle === null || this.handle.id !== handle.id) {
            finish({ transportFailed: true });
            return;
          }
          finish({ response, transportFailed: false });
        },
        () => finish({ transportFailed: true }),
      );
    });
  }

  private dispatch(request: EngineRequest): Promise<DispatchOutcome> {
    return this.executor!.execute(request).then(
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
