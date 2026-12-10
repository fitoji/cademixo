/**
 * Grilla del plano.
 *
 * El formato de CADe no trae grilla: bornes, vértices de cable y posiciones de
 * aparato se direccionan en múltiplos de `GRID_BASE` (los polos de un aparato
 * caen cada 6, que son dos pasos). Una malla que no sea múltiplo de ese paso no
 * coincide con nada de lo que se dibuja encima, por más prolija que se vea.
 *
 * Al alejar el zoom una celda de 3 unidades cae por debajo del píxel y la malla
 * se vuelve ruido; al acercarlo, quedan celdas enormes con el dibujo perdido
 * adentro. Por eso el paso sube por la escalera `3 · 15 · 75 …` (×`GRID_LADDER`,
 * siempre múltiplo de `GRID_BASE`) hasta que la celda menor vuelve a ser
 * legible. La malla nunca se afina por debajo del paso del formato: no hay nada
 * que alinear ahí.
 */

/** Paso mínimo del formato, en unidades del plano. */
export const GRID_BASE = 3;

/** Lado mínimo de la celda menor en pantalla, en píxeles CSS. */
export const MIN_CELL_PX = 9;

/** Cuántas celdas menores entran en una mayor. */
export const GRID_LADDER = 5;

export type GridPattern = {
  /** Lado de la celda menor, en unidades del plano. */
  minor: number;
  /** Lado de la celda mayor, en unidades del plano. */
  major: number;
};

/**
 * Paso de malla para un zoom dado (`k` = píxeles por unidad del plano).
 *
 * `minor` es siempre múltiplo de `GRID_BASE` y `major = minor · GRID_LADDER`.
 */
export function gridPattern(k: number): GridPattern {
  const scale = Number.isFinite(k) && k > 0 ? k : 1;
  let minor = GRID_BASE;
  while (minor * scale < MIN_CELL_PX) minor *= GRID_LADDER;
  return { minor, major: minor * GRID_LADDER };
}
