/**
 * Apariencia de la app: día/noche y estilo visual se guardan por separado.
 *
 * - `mode` (día / noche) gobierna la clase `.dark` en `<html>` y, con ella,
 *   todos los tokens de color.
 * - `style` (clásico / moderno / neon / clara) gobierna los tokens de interfaz.
 *   Neon se muestra en oscuro y Clara en claro, sin sobrescribir la preferencia
 *   de día/noche guardada.
 *
 * Vivir fuera de React permite aplicar la preferencia antes del primer render
 * y compartirla entre el menú, la barra de herramientas y el arranque. Sin
 * `localStorage` (tests en node, modo privado) todo cae a noche + clásico sin
 * romper la aplicación.
 */

import { STYLE_SETTINGS, type Style } from '../config/resolve.ts';

export type Mode = 'dark' | 'light';
export type StyleMode = Style;

export const MODE_KEY = 'simuelectro:mode';
export const STYLE_KEY = 'simuelectro:estilo';

/** Sólo 'light' enciende el día; cualquier otro valor (basura incluida) es noche. */
export function parseMode(raw: string | null): Mode {
  return raw === 'light' ? 'light' : 'dark';
}

export function parseStyle(raw: string | null): StyleMode {
  return raw === 'moderno' || raw === 'neon' || raw === 'clara' ? raw : 'clasico';
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Modo privado o storage bloqueado: la elección vale sólo para esta sesión.
  }
}

export function readMode(): Mode {
  return parseMode(read(MODE_KEY));
}

export function readStyle(): StyleMode {
  return parseStyle(read(STYLE_KEY));
}

export function persistMode(mode: Mode): void {
  write(MODE_KEY, mode);
}

export function persistStyle(style: StyleMode): void {
  write(STYLE_KEY, style);
}

/**
 * Orientación natural de la paleta para cada estilo: clásico la lleva arriba,
 * como el CADe_SIMU original; moderno y neon la llevan al costado.
 */
export function panelesForStyle(style: StyleMode): 'horizontal' | 'vertical' {
  return STYLE_SETTINGS[style].paneles;
}

/**
 * Grosor de cable natural de cada estilo: el clásico imita el pelo de CADe_SIMU,
 * el moderno usa el trazo legible y Neon va grueso. Mismo contrato que la
 * paleta: funciona como valor base debajo de las preferencias explícitas.
 */
export function wireWidthForStyle(style: StyleMode): 'fino' | 'normal' | 'grueso' {
  return STYLE_SETTINGS[style].wireWidth;
}

/**
 * Grilla natural de cada estilo: el lienzo del clásico, moderno y Neon es
 * cuadriculado; Clara entra con la grilla apagada porque su superficie es papel
 * limpio. Mismo contrato que la paleta y el grosor de cable: se aplica al
 * entrar y al cambiar de estilo, y el interruptor manual manda hasta el próximo
 * cambio de estilo.
 */
export function gridForStyle(style: StyleMode): boolean {
  return style !== 'clara';
}

/**
 * Dibujo de la malla: el clásico imita el punto de CADe_SIMU; los demás estilos
 * conservan la cuadrícula de trazos. Es el default del estilo, que Configuración
 * puede sobrescribir con una preferencia explícita.
 */
export type GridShape = 'lineas' | 'puntos';

export function gridShapeForStyle(style: StyleMode): GridShape {
  return STYLE_SETTINGS[style].gridShape;
}

/**
 * Aplica los dos ejes al documento. Se llama en el arranque (antes de pintar)
 * y en cada cambio; el `toggle` con un booleano es idempotente.
 */
export function applyAppearance(mode: Mode, style: StyleMode): void {
  const root = document.documentElement;
  // Neon y Clara fijan su luminosidad sin sobrescribir el modo guardado.
  const dark = style === 'neon' ? true : style === 'clara' ? false : mode === 'dark';
  root.classList.toggle('dark', dark);
  root.classList.toggle('moderno', style === 'moderno');
  root.classList.toggle('neon', style === 'neon');
  root.classList.toggle('clara', style === 'clara');
}
