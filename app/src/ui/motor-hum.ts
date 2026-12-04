/**
 * Zumbido continuo del motor (S10).
 *
 * `cuelume` no tiene sonidos continuos —sus catorce presets son golpes con
 * decaimiento y no expone loop ni stop—, así que el zumbido se sintetiza con
 * WebAudio: dos osciladores desafinados alrededor de 50 Hz (el batido sale de
 * los 0,6 Hz de diferencia), un armónico bajo y un pasabajos, con envolvente de
 * ataque y de relajación. Sin dependencias nuevas y sin archivo de audio.
 *
 * Hay **un solo** zumbido para todos los motores: la amplitud sale de la
 * cantidad de motores energizados y tiene techo, y se enciende por transición,
 * nunca por tick ni por re-render. Sigue a la **corrida**, no a la pestaña
 * visible: con el dueño en otra pestaña no se calla, pasa a segundo plano
 * —atenuado y con el pasabajos más cerrado—, y vuelve a primer plano al volver.
 * `humLevel` es la parte pura y testeable; el resto es plomería de WebAudio,
 * toda en `try/catch`: sin `AudioContext` o en modo privado la aplicación sigue
 * igual, muda.
 *
 * Este módulo no toca los cues: el zumbido no es un cue y no pasa por el
 * coalescer ni por la tabla de `sound-cues.ts`.
 */

import { getSettings } from './settings.ts';

/** Frecuencia base del zumbido y su desafinación: el batido lento de un motor. */
const BASE_HZ = 50;
const DETUNE_HZ = 0.6;
/** Armónico bajo: da cuerpo sin volverse un zumbido eléctrico agudo. */
const HARMONIC_HZ = BASE_HZ * 2;
/**
 * Pasabajos del conjunto.
 *
 * Estaba en 320 Hz, y con eso el zumbido quedaba entero por debajo del rango de
 * un parlante de notebook. Medido en el navegador: la ganancia maestra llegaba
 * a 0,06 con el motor energizado —sonaba— y no se oía, porque 50 Hz a ese nivel
 * un altavoz chico no lo mueve. Ahora deja pasar los parciales que sí mueve.
 */
export const FILTER_HZ = 1200;
/**
 * Corte del pasabajos cuando el zumbido va de fondo (corrida de otra pestaña).
 *
 * Una sexta parte del corte de primer plano. Con 1200 Hz el fondo se oía como
 * si el motor estuviera en la hoja que se mira; acá la fundamental, el batido y
 * la octava pasan casi enteros —lo que sigue diciendo «motor»— y el parcial de
 * 150 Hz queda un poco inclinado y el de 300 Hz a la mitad: el timbre pierde el
 * filo mecánico y se lee detrás. No se cierra más porque en un parlante de
 * notebook los parciales de 150 a 300 Hz son lo único que suena.
 */
export const BACKGROUND_FILTER_HZ = 200;
/**
 * Cuánto se atenúa el nivel de fondo, sobre la misma escala de `humLevel`.
 *
 * 0,4 es unos 8 dB por debajo del mismo motor en primer plano: se nota al
 * cambiar de pestaña, pero no desaparece. Sumado al pasabajos, el fondo queda
 * alrededor de 10 dB más bajo y más opaco que el primer plano.
 */
const BACKGROUND_ATTENUATION = 0.4;
/**
 * Ganancia del techo: el nivel 1 de `humLevel` suena a esto, no a fondo.
 *
 * Subió de 0,12 a 0,22 al abrir el filtro: el pico teórico de las voces
 * (suma 1,87) queda en ~0,41, con margen contra el recorte.
 */
const HUM_GAIN = 0.22;
/**
 * Las voces del zumbido, con su ganancia relativa.
 *
 * La fundamental de 50 Hz y su batido son lo que hace sentirse un motor, pero
 * un parlante chico no los reproduce: el sonido tiene que viajar también en los
 * parciales. No es un truco para audífonos flojos — un motor real tiene serie
 * armónica, y son los parciales de 100 a 300 Hz los que le dan el timbre.
 */
const VOICES: readonly (readonly [hz: number, level: number])[] = [
  [BASE_HZ, 0.35], // fundamental: el cuerpo
  [BASE_HZ + DETUNE_HZ, 0.35], // batido lento contra la fundamental
  [HARMONIC_HZ, 0.35], // octava
  [BASE_HZ * 3, 0.4], // el que se oye en un parlante de notebook
  [BASE_HZ * 3 + 1, 0.3], // batido en la banda audible
  [BASE_HZ * 6, 0.12], // aire mecánico
];
/** Envolvente de entrada y de salida, en milisegundos (S10). */
export const ATTACK_MS = 250;
export const RELEASE_MS = 200;
/** A partir de esta cantidad de motores el nivel no sube más. */
export const MAX_MOTORS = 3;
/** Nivel por cantidad de motores energizados, indexado 0..MAX_MOTORS. */
const LEVELS = [0, 0.5, 0.8, 1] as const;

/** Los dos ajustes que cortan el zumbido. */
export type HumSettings = {
  /** Mute maestro de la barra (S9). */
  silenciado: boolean;
  /** Interruptor propio «Sonido del motor» (S10), encendido por defecto. */
  sonidoMotor: boolean;
};

/** Lo que la aplicación informa en cada frame. */
export type HumFrame = {
  /** Cantidad de motores energizados en este frame. */
  motoresEnergizados: number;
  /** La simulación está corriendo. */
  simulando: boolean;
  /**
   * El dueño de la corrida no es el documento que se está mirando: el zumbido
   * sigue sonando, pero de fondo, atenuado y con el pasabajos más cerrado.
   *
   * No es un corte: los cinco cortes de `humLevel` mandan sobre este flag.
   */
  fondo: boolean;
  ajustes: HumSettings;
};

/**
 * Corte del pasabajos para este frame: el de primer plano o el de fondo.
 *
 * Vive afuera de `humLevel` porque el timbre no es nivel: el grafo tiene un
 * solo filtro y lo que cambia con `fondo` es su frecuencia, no la ganancia.
 */
export function humFilterHz(fondo: boolean): number {
  return fondo ? BACKGROUND_FILTER_HZ : FILTER_HZ;
}

/** El frame más el estado de la pestaña, que resuelve este módulo. */
export type HumInput = HumFrame & {
  /** Pestaña oculta: el navegador suspende el audio en segundo plano (L10). */
  oculta: boolean;
};

/**
 * Nivel del zumbido, de 0 a 1.
 *
 * Recibe la cantidad de motores energizados y los ajustes —mute maestro e
 * interruptor propio— junto con los otros dos cortes de estado: la simulación
 * tiene que estar corriendo y la pestaña visible. Devuelve 0 en cualquiera de
 * los cinco cortes de S10, también con el zumbido de fondo.
 *
 * Con `fondo` el nivel no se corta: se atenúa. El dueño de la corrida sigue
 * sonando aunque se esté mirando otra pestaña, pero por debajo y más opaco (el
 * corte lo pone `humFilterHz`).
 */
export function humLevel(input: HumInput): number {
  if (input.ajustes.silenciado) return 0;
  if (!input.ajustes.sonidoMotor) return 0;
  if (!input.simulando) return 0;
  if (input.oculta) return 0;
  const motores = Number.isFinite(input.motoresEnergizados)
    ? Math.max(0, Math.floor(input.motoresEnergizados))
    : 0;
  if (motores === 0) return 0;
  const level = LEVELS[Math.min(motores, MAX_MOTORS)] ?? 0;
  return input.fondo ? level * BACKGROUND_ATTENUATION : level;
}

type Graph = { context: AudioContext; master: GainNode; filter: BiquadFilterNode };

let graph: Graph | null = null;
/** Último frame que informó la aplicación. */
let frame: HumFrame | null = null;
/** Nivel ya aplicado: si no cambia, no se reinicia la envolvente ni hace clic. */
let applied = 0;
/** Corte ya aplicado: mismo criterio que `applied`, para el filtro. */
let appliedHz = FILTER_HZ;
/** Pestaña oculta, resuelta acá porque es este módulo el que escucha el evento. */
let oculta = false;
let watching = false;

/** El constructor de `AudioContext` del navegador, si lo hay. */
function audioContextCtor(): typeof AudioContext | null {
  try {
    if (typeof AudioContext !== 'undefined') return AudioContext;
    const legacy = (globalThis as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
    return legacy ?? null;
  } catch {
    return null;
  }
}

/**
 * Arma el grafo una sola vez: las tres voces, el filtro y la ganancia maestra.
 *
 * Los osciladores quedan andando para siempre con la ganancia en 0 cuando no
 * hay nada que sonar: arrancarlos y frenarlos en cada flanco haría clic, y un
 * oscilador mudo no cuesta nada.
 */
function ensureGraph(): Graph | null {
  if (graph) return graph;
  try {
    const Ctor = audioContextCtor();
    if (!Ctor) return null;
    const context = new Ctor();
    const master = context.createGain();
    master.gain.value = 0;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = FILTER_HZ;
    filter.connect(master);
    master.connect(context.destination);
    const voice = (hz: number, level: number): void => {
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = hz;
      const gain = context.createGain();
      gain.gain.value = level;
      oscillator.connect(gain);
      gain.connect(filter);
      oscillator.start();
    };
    for (const [hz, level] of VOICES) voice(hz, level);
    graph = { context, master, filter };
    return graph;
  } catch {
    return null;
  }
}

/**
 * Escucha `visibilitychange` una sola vez y reaplica el último frame: al
 * ocultarse la pestaña el nivel baja a 0 y al volver se restaura si corresponde.
 */
function watchVisibility(): void {
  if (watching) return;
  watching = true;
  try {
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => {
      oculta = document.visibilityState === 'hidden';
      apply();
    });
  } catch {
    // Sin documento no hay pestaña que ocultar.
  }
}

/** Pasa el nivel y el corte del último frame al grafo con su envolvente. */
function apply(): void {
  const actual = frame;
  if (!actual) return;
  try {
    const level = humLevel({ ...actual, oculta });
    const cutoff = humFilterHz(actual.fondo);
    // Idempotente: el mismo estado no reinicia el ataque ni vuelve a rampar.
    // El primer plano y el fondo dan niveles distintos, así que cambiar de
    // pestaña sí es un cambio de estado: baja el nivel y baja el corte juntos,
    // en la misma rampa, y no hace clic.
    const gainChanged = level !== applied;
    // Con el zumbido en 0 un timbre no se oye: el corte se mueve sólo cuando hay
    // algo que escuchar, en vez de cambiar el sonido que ya se está yendo.
    const cutoffChanged = level > 0 && cutoff !== appliedHz;
    if (!gainChanged && !cutoffChanged) return;
    const audio = graph;
    // Sin contexto no hay nada que mover: crearlo fuera de un gesto dejaría el
    // audio mudo igual, así que se espera al `unlockAudio()` del próximo gesto.
    if (!audio) return;
    const now = audio.context.currentTime;
    const from = audio.master.gain.value;
    const target = level * HUM_GAIN;
    // La rampa la manda el nivel: subir es ataque, bajar es relajación. El
    // filtro la acompaña para que el fondo entre y salga con el mismo gesto.
    const ms = target > from ? ATTACK_MS : RELEASE_MS;
    const end = now + ms / 1000;
    if (gainChanged) {
      audio.master.gain.cancelScheduledValues(now);
      audio.master.gain.setValueAtTime(from, now);
      audio.master.gain.linearRampToValueAtTime(target, end);
      applied = level;
    }
    if (cutoffChanged) {
      const cutoffFrom = audio.filter.frequency.value;
      audio.filter.frequency.cancelScheduledValues(now);
      audio.filter.frequency.setValueAtTime(cutoffFrom, now);
      audio.filter.frequency.linearRampToValueAtTime(cutoff, end);
      appliedHz = cutoff;
    }
  } catch {
    // Un contexto cerrado no puede tumbar la simulación.
  }
}

/**
 * Crea o reanuda el `AudioContext` del zumbido. Se llama desde `unlockAudio()`,
 * que ya corre dentro de un gesto real (primer clic o tecla, y el botón de
 * simular), y desde el interruptor «Sonido del motor», cuyo clic también es un
 * gesto válido.
 *
 * Con el mute maestro puesto o el interruptor apagado no despierta nada: no hay
 * zumbido que desbloquear.
 */
export function resumeMotorHum(): void {
  try {
    const settings = getSettings();
    if (settings.silenciado || !settings.sonidoMotor) return;
    const audio = ensureGraph();
    if (!audio) return;
    if (audio.context.state === 'suspended') void audio.context.resume().catch(() => {});
    // Si ya había un frame pidiendo zumbido, ahora sí puede sonar.
    apply();
  } catch {
    // Sin Web Audio la aplicación sigue muda y funcionando.
  }
}

/**
 * Informa el estado del frame: cuántos motores están energizados, si la corrida
 * está andando, si su dueño no es el documento visible (`fondo`) y los dos
 * ajustes que cortan.
 *
 * Es idempotente: llamarlo con el mismo estado no reinicia el ataque ni hace
 * clic, así que la aplicación puede llamarlo en cada cambio de frame sin miedo.
 */
export function setMotorHum(next: HumFrame): void {
  frame = next;
  watchVisibility();
  apply();
}
