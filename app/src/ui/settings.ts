/**
 * Ajustes de apariencia del simulador.
 *
 * Trece preferencias: cómo se dibuja el esquema y cómo se comporta la paleta —el
 * tamaño de los bornes, el grosor de los cables, la forma de trazar un cable, la
 * orientación de los paneles de componentes y el auto cierre—, qué suena
 * (`sonidosInterfaz`, `sonidosSimulacion`, S7), con su mute maestro
 * (`silenciado`, S9), el zumbido del motor (`sonidoMotor`, S10) y la visibilidad
 * de las vistas de simulación (`registroSimulacion`, `controlesFijados`,
 * `controlesDetectados` y `conexionesInspector`, 011). Viven fuera de React para que el diálogo de
 * configuración, el lienzo, la paleta y el motor de sonido compartan el valor;
 * la UI se suscribe con `useSyncExternalStore`.
 *
 * Las tres vistas de 011 son preferencias independientes: `registroSimulacion` y
 * `controlesFijados` (los paneles del borde) y `conexionesInspector` (la sección
 * del Inspector) no se encienden ni se apagan entre sí, y ni la lista de
 * controles fijados ni la topología se guardan acá.
 *
 * Sin `localStorage` disponible (tests en node, modo privado) todo cae a los
 * valores por defecto sin romper la aplicación.
 */

import { getBrowserConfig, subscribeConfigView } from '../config/browser.ts';
import { legacySettings, SETTINGS_KEY } from '../config/preference-storage.ts';
import { BASE_SETTINGS, type Style } from '../config/resolve.ts';
import type { GridShape } from './appearance.ts';
import type { CableHandling } from '../editor/wiring/cable-move.ts';

export type PinSize = 'chico' | 'normal' | 'grande';
export type WireWidth = 'fino' | 'normal' | 'grueso';
/** Orientación de la barra de componentes: arriba (horizontal) o al costado. */
export type Paneles = 'horizontal' | 'vertical';
/**
 * Gesto para trazar un cable desde la paleta: `clics` marca el origen y el
 * destino con dos clics; `arrastre` aprieta en el origen, dibuja y suelta en el
 * destino. Es sólo el gesto: la geometría y la conectividad no cambian.
 */
export type WireDraw = 'clics' | 'arrastre';

export type Settings = {
  pinSize: PinSize;
  wireWidth: WireWidth;
  paneles: Paneles;
  autoCierre: boolean;
  /**
   * Muestra el registro de simulación en el borde del área de trabajo. Es sólo
   * visibilidad: esconderlo no detiene la corrida ni descarta el registro.
   * Arranca apagado y ausente/ inválido cae a apagado.
   */
  registroSimulacion: boolean;
  /**
   * Muestra los controles fijados en el borde del área de trabajo. Es sólo
   * visibilidad: la lista de fijados vive en la App, no en el almacenamiento.
   * Arranca apagado y ausente/inválido cae a apagado.
   */
  controlesFijados: boolean;
  /**
   * Muestra los mandos detectados en el dibujo (pulsadores, interruptores,
   * conmutadores y lámparas) en el borde del área de trabajo. Es sólo
   * visibilidad: la detección se recalcula del documento comprometido.
   * Arranca apagada y ausente/inválido cae a apagada.
   */
  controlesDetectados: boolean;
  /**
   * Muestra la sección «Conexiones» dentro del Inspector de Propiedades. Es sólo
   * visibilidad: no elige la vista del Inspector, no cambia la tabla flotante y
   * no guarda topología. Arranca apagada y ausente/inválido cae a apagada.
   */
  conexionesInspector: boolean;
  /** Cues de la interfaz: abrir, guardar, errores, aparatos, colocar (S7). */
  sonidosInterfaz: boolean;
  /** Cues de la simulación: flancos de bobinas y protecciones (S7). */
  sonidosSimulacion: boolean;
  /**
   * Mute maestro de la barra (S9): apaga todo el sonido sin tocar los dos
   * interruptores por canal, que conservan su preferencia y vuelven a valer al
   * reactivar.
   */
  silenciado: boolean;
  /**
   * Zumbido continuo del motor (S10). Interruptor propio y encendido por
   * defecto: nunca es la única señal, el motor ya se ve girando.
   */
  sonidoMotor: boolean;
  /**
   * Manejo de cables al mover componentes: `actual` (geometría de siempre) u
   * `ortogonal` (deformación local + router de Wybrow) o `rejilla` (misma
   * deformación, pero rutas con A* sobre la rejilla). Ausente o desconocido
   * cae a `actual`.
   */
  cableHandling: CableHandling;
  /**
   * Gesto para trazar cada cable desde la paleta: dos clics (origen y destino) o
   * arrastrar con el botón apretado. Ausente o desconocido cae a `clics`.
   */
  wireDraw: WireDraw;
  /** Dibujo de la malla del lienzo: puntos (CADe_SIMU) o líneas. */
  gridShape: GridShape;
};

export const DEFAULT_SETTINGS: Settings = BASE_SETTINGS;
export { SETTINGS_KEY };

/** Lee un objeto de ajustes tolerando basura: campo inválido, default del campo. */
export function parseSettings(raw: string | null): Settings {
  return { ...DEFAULT_SETTINGS, ...legacySettings(raw) };
}

export function serializeSettings(settings: Settings): string {
  return JSON.stringify({
    pinSize: settings.pinSize,
    wireWidth: settings.wireWidth,
    paneles: settings.paneles,
    autoCierre: settings.autoCierre,
    registroSimulacion: settings.registroSimulacion,
    controlesFijados: settings.controlesFijados,
    controlesDetectados: settings.controlesDetectados,
    conexionesInspector: settings.conexionesInspector,
    sonidosInterfaz: settings.sonidosInterfaz,
    sonidosSimulacion: settings.sonidosSimulacion,
    silenciado: settings.silenciado,
    sonidoMotor: settings.sonidoMotor,
    cableHandling: settings.cableHandling,
    wireDraw: settings.wireDraw,
    gridShape: settings.gridShape,
  });
}

export function getSettings(): Settings {
  return getBrowserConfig().getSnapshot().settings;
}

/** Cambios explícitos de Configuración: por encima de los defaults del tema. */
export function setSettings(patch: Partial<Settings>): void {
  getBrowserConfig().patchUi({ settings: patch });
}

export function setStyleDefaults(style: Style): void {
  getBrowserConfig().setStyle(style);
}

export function subscribeSettings(listener: () => void): () => void {
  return subscribeConfigView('settings', listener);
}

/** Radio de los puntos de borne del glifo del símbolo. */
export function pinRadius(size: PinSize): number {
  if (size === 'chico') return 1.1;
  if (size === 'grande') return 1.9;
  return 1.4;
}

/** Radio de los puntos de conexión dibujados en el lienzo. */
export function attachPinRadius(size: PinSize): number {
  if (size === 'chico') return 0.7;
  if (size === 'grande') return 1.2;
  return 0.9;
}

/**
 * Ancho del aro de los puntos de borne.
 *
 * Proporcional al radio (misma razón para el glifo y el lienzo): con un ancho
 * fijo el punto chico se lee como un aro pesado. Normal conserva el 0,42 de
 * siempre, que es el valor del fallback de `.pin` en `diagram.css`.
 */
export function pinStroke(size: PinSize): number {
  if (size === 'chico') return 0.33;
  if (size === 'grande') return 0.57;
  return 0.42;
}

/**
 * Ancho de trazo de todos los conductores del lienzo.
 *
 * Normal y grueso duplican su valor anterior (0,17 → 0,34 y 0,24 → 0,48): los
 * cables se leían demasiado finos al lado de la tinta del símbolo. Fino queda
 * en 0,12, que es el piso para no perder el hilo en documentos densos.
 */
export function wireStroke(width: WireWidth): number {
  if (width === 'fino') return 0.12;
  if (width === 'grueso') return 0.48;
  return 0.34;
}

/**
 * Reducer de los paneles de la paleta.
 *
 * Con auto cierre prendido sólo queda abierto el último panel elegido y volver
 * a tocar el abierto lo cierra; apagado es el comportamiento de siempre, con
 * varios paneles abiertos a la vez.
 */
export function nextOpenCats(prev: string[], key: string, autoCierre: boolean): string[] {
  const abierto = prev.includes(key);
  if (autoCierre) return abierto ? [] : [key];
  return abierto ? prev.filter((k) => k !== key) : [...prev, key];
}

/**
 * Valor controlado del acordeón vertical de la paleta.
 *
 * Radix entrega el conjunto de paneles abiertos después del clic, no cuál se
 * tocó; con auto cierre prendido sólo sobrevive el panel recién abierto, y
 * cerrar sigue cerrando. Apagado, el acordeón hace lo que el usuario abrió
 * (varios paneles a la vez), igual que la barra horizontal.
 */
export function nextOpenAccordion(
  prev: string[],
  values: string[],
  autoCierre: boolean,
): string[] {
  if (!autoCierre) return values;
  const nuevo = values.find((value) => !prev.includes(value));
  return nuevo === undefined ? values : nextOpenCats(prev, nuevo, autoCierre);
}
