/**
 * Medición de las reconstrucciones que dispara una edición confirmada.
 *
 * Sólo para la traza de navegador: apagada por defecto, sin logs por llamada y
 * sin efectos sobre el resultado. Cada `buildNetwork` se etiqueta con el punto
 * que la pidió; los `attachPoints` que no van dentro de una red y la
 * preparación de simulación se acumulan aparte para no contar dos veces el
 * mismo trabajo.
 */

export interface TimingBucket {
  count: number;
  ms: number;
}

export interface TimingSnapshot {
  networks: Record<string, TimingBucket>;
  attach: TimingBucket;
  sim: Record<string, TimingBucket>;
  /** Tiempo de pared desde el reset hasta el snapshot. */
  totalMs: number;
}

const state = {
  enabled: false,
  networkDepth: 0,
  simDepth: 0,
  networks: new Map<string, TimingBucket>(),
  attach: { count: 0, ms: 0 },
  sim: new Map<string, TimingBucket>(),
  startedAt: 0,
};

function add(map: Map<string, TimingBucket>, key: string, ms: number): void {
  const bucket = map.get(key) ?? { count: 0, ms: 0 };
  bucket.count += 1;
  bucket.ms += ms;
  map.set(key, bucket);
}

export function setTimingEnabled(enabled: boolean): void {
  state.enabled = enabled;
  if (!enabled) resetTiming();
}

export function isTimingEnabled(): boolean {
  return state.enabled;
}

export function resetTiming(): void {
  state.networks.clear();
  state.sim.clear();
  state.attach = { count: 0, ms: 0 };
  state.startedAt = performance.now();
}

/** Cuerpo de una `buildNetwork`, con la etiqueta del punto que la pidió. */
export function timeNetwork<T>(label: string, fn: () => T): T {
  if (!state.enabled) return fn();
  const started = performance.now();
  state.networkDepth += 1;
  try {
    return fn();
  } finally {
    state.networkDepth -= 1;
    add(state.networks, label, performance.now() - started);
  }
}

/** `attachPoints` fuera de una red y fuera de la simulación: trabajo propio. */
export function timeAttach<T>(fn: () => T): T {
  if (!state.enabled || state.networkDepth > 0 || state.simDepth > 0) return fn();
  const started = performance.now();
  try {
    return fn();
  } finally {
    state.attach.count += 1;
    state.attach.ms += performance.now() - started;
  }
}

/** Preparación de simulación; sólo cuenta la llamada más externa. */
export function timeSim<T>(label: string, fn: () => T): T {
  if (!state.enabled) return fn();
  if (state.simDepth > 0) return fn();
  const started = performance.now();
  state.simDepth += 1;
  try {
    return fn();
  } finally {
    state.simDepth -= 1;
    add(state.sim, label, performance.now() - started);
  }
}

export function timingSnapshot(): TimingSnapshot {
  return {
    networks: Object.fromEntries(state.networks),
    attach: { ...state.attach },
    sim: Object.fromEntries(state.sim),
    totalMs: state.startedAt === 0 ? 0 : performance.now() - state.startedAt,
  };
}

// Handle de sólo lectura para la traza (dev y producción). Sin `enable()` no
// mide nada.
if (typeof window !== 'undefined') {
  (window as unknown as { __netTiming?: unknown }).__netTiming = {
    enable: () => setTimingEnabled(true),
    disable: () => setTimingEnabled(false),
    reset: () => resetTiming(),
    snapshot: () => timingSnapshot(),
  };
}
