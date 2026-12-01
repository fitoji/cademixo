/**
 * Adaptador host-side del motor Rust headless (Plan 009, corte 2).
 *
 * Vive fuera del bundle del navegador: sólo lo importan el host y los tests.
 * Arranca un binario explícito —nunca interpola un shell— y habla el contrato
 * v1: una solicitud JSON por línea, una respuesta JSON por línea. `stderr`
 * queda separado y no se mezcla con el protocolo.
 *
 * Ciclo de vida:
 *  - un fallo de arranque se reporta como fallo de transporte, no como rechazo
 *    suelto ni como “sin alimentación”;
 *  - una salida inesperada marca el handle como muerto y resuelve `exit`, para
 *    que la sesión lo retire sin esperar otro deadline;
 *  - `terminate()` no reporta éxito por haber enviado una señal: espera la
 *    salida real y escala a SIGKILL dentro de un presupuesto acotado.
 */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { EngineRequest, EngineResponse } from '../types.ts';
import type { ManagedExecutorFactory, ManagedHandle } from '../simulation-session.ts';

export interface RustProcessOptions {
  /** Ruta absoluta (o resoluble) al binario autorizado. */
  binary: string;
  args?: readonly string[];
  cwd?: string;
  /** Presupuesto de cierre antes de escalar a SIGKILL (por defecto 2 s). */
  shutdownTimeoutMs?: number;
}

const DEFAULT_SHUTDOWN_MS = 2_000;

/** Fallo local del transporte con el proceso; nunca un fallo eléctrico. */
export class RustTransportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RustTransportError';
  }
}

export function createRustProcessFactory(options: RustProcessOptions): ManagedExecutorFactory {
  const args = [...(options.args ?? [])];
  const shutdownTimeoutMs = options.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_MS;
  return {
    create: () => new RustProcessHandle(options.binary, args, options.cwd, shutdownTimeoutMs),
  };
}

type Pending = {
  resolve: (response: EngineResponse) => void;
  reject: (error: Error) => void;
};

class RustProcessHandle implements ManagedHandle {
  readonly id = randomUUID();
  readonly exit: Promise<void>;
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly shutdownTimeoutMs: number;
  private resolveExit!: () => void;
  private pending: Pending | null = null;
  private buffer = '';
  private dead = false;
  private spawnError: Error | null = null;

  constructor(binary: string, args: string[], cwd: string | undefined, shutdownTimeoutMs: number) {
    this.shutdownTimeoutMs = shutdownTimeoutMs;
    this.child = spawn(binary, args, {
      cwd,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    }) as ChildProcessWithoutNullStreams;
    this.exit = new Promise<void>((resolve) => {
      this.resolveExit = resolve;
    });

    this.child.once('error', (error) => {
      this.spawnError = error;
      this.finishExit();
    });
    this.child.once('close', () => this.finishExit());

    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (chunk: string) => this.consume(chunk));
    // stderr separado: se consume para no frenar al proceso, nunca se parsea.
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', () => undefined);
    this.child.stdin.on('error', (error) => this.failPending(error));
  }

  /** PID del proceso para diagnósticos y pruebas; `undefined` si no arrancó. */
  get pid(): number | undefined {
    return this.child.pid;
  }

  execute(request: EngineRequest): Promise<EngineResponse> {    if (this.dead) {
      return Promise.reject(new RustTransportError(this.spawnError?.message ?? 'el proceso ya terminó'));
    }
    return new Promise<EngineResponse>((resolve, reject) => {
      if (this.pending !== null) {
        reject(new RustTransportError('ya hay un comando en vuelo'));
        return;
      }
      this.pending = {
        resolve: (response) => {
          this.pending = null;
          resolve(response);
        },
        reject: (error) => {
          this.pending = null;
          reject(error);
        },
      };
      const line = `${JSON.stringify(request)}\n`;
      this.child.stdin.write(line, (error) => {
        if (error) this.failPending(error);
      });
    });
  }

  async terminate(): Promise<boolean> {
    if (this.dead) return true;
    this.signal('SIGTERM');
    if (await this.waitExit(this.shutdownTimeoutMs)) return true;
    this.signal('SIGKILL');
    return this.waitExit(this.shutdownTimeoutMs);
  }

  /** Resuelve `true` sólo cuando el proceso terminó de verdad. */
  private waitExit(ms: number): Promise<boolean> {
    if (this.dead) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        resolve(false);
      }, ms);
      void this.exit.then(() => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(true);
      });
    });
  }

  private signal(name: NodeJS.Signals): void {
    try {
      this.child.kill(name);
    } catch {
      // El proceso ya no existe: la salida se confirma por `exit`.
    }
  }

  private consume(chunk: string): void {
    this.buffer += chunk;
    let index = this.buffer.indexOf('\n');
    while (index >= 0) {
      const line = this.buffer.slice(0, index).trim();
      this.buffer = this.buffer.slice(index + 1);
      if (line.length > 0) this.accept(line);
      index = this.buffer.indexOf('\n');
    }
  }

  private accept(line: string): void {
    if (this.pending === null) {
      // Una respuesta sin solicitud en vuelo es una violación del protocolo.
      this.failPending(new RustTransportError('respuesta sin solicitud en vuelo'));
      return;
    }
    let response: EngineResponse;
    try {
      response = JSON.parse(line) as EngineResponse;
    } catch {
      this.failPending(new RustTransportError('respuesta inválida del motor'));
      return;
    }
    this.pending.resolve(response);
  }

  private failPending(error: Error): void {
    if (this.pending === null) return;
    this.pending.reject(error);
  }

  private finishExit(): void {
    if (this.dead) return;
    this.dead = true;
    const error = this.spawnError ?? new RustTransportError('el proceso terminó');
    this.failPending(error);
    this.resolveExit();
  }
}
