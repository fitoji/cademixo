/**
 * Modelo de dominio de cadeMixo.
 *
 * Principio: el `Project` es una VISTA sobre los registros crudos del archivo,
 * no una reconstrucción. Cada registro conserva su texto original, y la
 * serialización concatena esos raw en orden. Consecuencias:
 *
 *  - abrir → modelar → serializar devuelve los mismos bytes siempre;
 *  - editar es reemplazar un registro, no regenerar el archivo;
 *  - un código desconocido nunca se pierde: sigue siendo un registro opaco.
 *
 * Layout de un registro de componente (12 campos al partir el raw por '#'):
 *   [0]  *<id>*<código>
 *   [1]  designador (texto libre: "-KM1", "KM1", "RELE", "ITM")
 *   [2]  vacío
 *   [3..] bornes, cantidad variable (6 en un contactor, U1/V1/W1/PE en un motor)
 *   [n]  geometría: 24 números, primer campo con '*' inicial
 *   [n+1] vacío (el raw termina en '#')
 */

import { parse } from '../format/cade.ts';
import type { CadeDocument, CadeRecord } from '../format/cade.ts';
import { hasColorSlot, hasTimerSlot } from './component-spec.ts';
import { transformFromSlot, transformBox, isIdentity, IDENTITY, type Transform } from './transform.ts';
import { CATALOG } from '../symbols/catalog.ts';
import { symbolFor } from '../symbols/library.ts';

export type RecordKind = 'component' | 'connection' | 'text' | 'sheet-title' | 'config' | 'unknown';

/** Posiciones verificadas dentro del bloque de geometría (24 números). */
export const GEOMETRY = {
  x: 8,
  y: 9,
  x2: 10,
  y2: 11,
  offsetX: 12,
  offsetY: 13,
  width: 14,
  height: 15,
  /**
   * Orientación del componente: bitfield `giro | espejo` (ver `transform.ts`).
   * Es el campo 11 del registro y el número 18 del bloque. Se escribe junto con
   * `geometry[12..15]` para los códigos con tabla verificada (`orientation.ts`);
   * un slot sin sus métricas deja la pieza in-seleccionable en CADe.
   */
  transform: 17,
} as const;

/**
 * Color de la señalización óptica (códigos 9008 y 9009).
 *
 * El archivo guarda un índice, no un nombre: la cabecera del registro lleva un
 * token numérico justo después de los bornes (`#X1#X2#2#####`). El mapeo se
 * verificó sobre diez archivos de una sola lámpara guardados desde CADe_SIMU:
 * cada valor coincide con el color elegido en la app, en las dos familias.
 */
export const LAMP_COLORS = ['verde', 'rojo', 'amarillo', 'azul', 'gris'] as const;

export type LampColor = 0 | 1 | 2 | 3 | 4;

/**
 * Escala de temporización de una bobina 9004-9007, tal como la guarda CADe.
 *
 * El token numérico de la cabecera no es el multiplicador directo: el índice
 * `0` es x1 s, `1` es x10 s, `2` es x60 s y `3` es x0,1 s. Lo verificó la
 * prueba en CADe_SIMU V4 sobre `CADESIMU3.cad`: el diálogo mostraba x1 s con
 * `0#10` y al elegir x10 s / x60 s / x0,1 s el archivo pasó a `1#10`, `2#10`
 * y `3#10` respectivamente.
 */
export type TimerScale = 0 | 1 | 2 | 3;

export interface TimerSetting {
  scale: TimerScale;
  /** valor mostrado en el diálogo de CADe (10 = diez unidades de la escala) */
  value: number;
}

export const TIMER_SCALE_MS: Readonly<Record<TimerScale, number>> = {
  0: 1000,
  1: 10000,
  2: 60000,
  3: 100,
};

/** Opciones en el mismo orden que el diálogo «Temporizadores» de CADe_SIMU. */
export const TIMER_SCALES: ReadonlyArray<{ scale: TimerScale; label: string }> = [
  { scale: 3, label: 'x 0,1 Seg' },
  { scale: 0, label: 'x 1 Seg' },
  { scale: 1, label: 'x 10 Seg' },
  { scale: 2, label: 'x 60 Seg' },
];

/** Retardo total en milisegundos de una temporización guardada. */
export function timerDelayMs(setting: TimerSetting | null | undefined): number | null {
  if (!setting) return null;
  return setting.value * TIMER_SCALE_MS[setting.scale];
}

export interface CadeRecordModel {
  id: number;
  code: number;
  kind: RecordKind;
  /** designador tal cual aparece, sin normalizar. Vacío si no tiene. */
  designator: string;
  /** bornes en orden de aparición, sin vacíos. Puede estar vacío. */
  pins: string[];
  /**
   * Visibilidad por borne, en el orden de `pins`. CADe_SIMU la guarda en los
   * primeros campos de la geometría (1 visible, 0 oculto); verificado con las
   * muestras `samples/bornesocultos` guardadas desde CADe.
   */
  pinVisible: boolean[];
  /**
   * Flag de rótulos del registro (geometría[19]). En CADe esconde los nombres de
   * todos los bornes; la app lo usa para el **designador** —no tiene slot propio—
   * y deja los nombres de los bornes al check «Ocultar» de cada uno
   * (`docs/cade-format.md`, «Desviación de la app»).
   */
  pinLabelsVisible: boolean;
  /**
   * Color guardado de una lámpara con slot de color (`hasColorSlot`). `null`
   * en todo lo demás, y también cuando el archivo trae un valor fuera de
   * rango: preferimos no pintar antes que inventar un color.
   */
  lampColor: LampColor | null;
  /** Texto del campo «Función» de la cabecera (CADe lo guarda tras el nombre). */
  functionLabel?: string;
  /** El layout estándar tiene campo Función; el extendido usa ese slot como borne. */
  functionField?: boolean;
  /** Visibilidad del campo «Función» (geometría[20]). */
  functionVisible?: boolean;
  /**
   * Temporización guardada de una bobina 9004-9007 (`hasTimerSlot`). `null`
   * cuando el registro no trae los dos tokens de escala y valor.
   */
  timerSetting?: TimerSetting | null;
  /**
   * Orientación guardada en el registro (`geometry[17]`), ya interpretada.
   * Se deriva del texto en `modelOfRecord`: nunca es un valor inventado por la
   * app, y no se reescribe al modelar ni al serializar.
   */
  transform: Transform;
  /** 24 números de geometría; [] si el registro no tiene bloque de geometría */
  geometry: number[];
  /** texto libre de las etiquetas (código 8) */
  text: string;
  /** texto original exacto del registro */
  raw: string;
  /** índice de la hoja a la que pertenece el registro; la geometría es por hoja */
  sheet: number;
}

/**
 * Clave del aparato al que pertenece un registro: **el designador tal cual**.
 *
 * CADe_SIMU empareja por texto literal. Medido en el binario V4
 * (`docs/pruebas-cadesimu-windows.md`):
 *
 *  - serie F: todos los componentes con el mismo designador son UN aparato, y
 *    se accionan juntos; no hay "el primero" ni "el más cercano";
 *  - serie G: `-F`, `F`, `-f` y ` F` son aparatos distintos (mayúsculas, guion
 *    y espacios cuentan);
 *  - serie I: lo mismo vale para bobina y contactos. Una bobina `KM1` enclava
 *    con un contacto `KM1` y no con un `-KM1`, y el contactor de potencia
 *    `-KM1` no cierra.
 *
 * Por eso no se normaliza: recortar espacios o sacar el guion inicial uniría
 * aparatos que CADe mantiene separados.
 *
 * Los registros sin designador no forman grupo: CADe no los empareja con nadie,
 * así que cada uno lleva una clave propia y no comparte estado con los demás.
 */
export function apparatusKey(rec: CadeRecordModel): string {
  return rec.designator === '' ? `#id:${rec.id}` : rec.designator;
}

export interface Sheet {
  index: number;
  /** rango de registros [start, end) dentro de project.records */
  startRecord: number;
  endRecord: number;
  /** registro del bloque de título, si la hoja lo tiene */
  titleBlock: CadeRecordModel | null;
}

export interface Project {
  hasMagic: boolean;
  prefix: string;
  /** registros en orden: fuente de verdad para serializar */
  records: CadeRecordModel[];
  sheets: Sheet[];
}

const WIRE_CODES = new Set([4000, 4001, 4002, 4003, 4004, 4009, 4010, 4018, 4019]);

const COMPONENT_CODES = new Set([
  1000, 2001, 3000, 3001, 3003, 3005, 6001, 6002, 6003, 6007, 6009, 7000, 7001, 8000, 8001, 8012,
  8013, 8016, 8017, 8018, 9000, 9003,
]);

export function classify(code: number): RecordKind {
  if (code === 8) return 'text';
  if (code === 20000) return 'sheet-title';
  // 10501 es el bloque «Simu» de CADe: un simulador del circuito con bornes de
  // E/S (no un config sin dibujo). Lo catalogan como actuador de doble efecto,
  // pero en `inversion-giro-cej.cade` aparece con designador "Simu" y pines
  // `-S3/-S4/EV1/EV2`: hay que dibujarlo y conectarlo como un componente.
  if (code === 10501) return 'component';
  // Los cables viven en 4xxx, pero no todo 4xxx es un cable: las regletas y
  // conectores (4011-4017) son componentes con bornes.
  if (WIRE_CODES.has(code)) return 'connection';
  // El resto del catálogo (extraído del binario) son componentes dibujables.
  if (CATALOG[code] !== undefined) return 'component';
  if (COMPONENT_CODES.has(code)) return 'component';
  return 'unknown';
}

function splitNumbers(field: string): number[] {
  return field
    .split('*')
    .map((t) => t.trim())
    .filter((t) => t !== '')
    .map(Number)
    .filter((n) => Number.isFinite(n));
}

interface HeaderSlot {
  /** Índice del token dentro de `raw.split('#')`. */
  field: number;
  token: string;
}

interface HeaderTimer {
  scaleField: number;
  valueField: number;
  setting: TimerSetting;
}

/**
 * Tokens de la cabecera con su posición exacta en el raw. Lo comparten el
 * parser y `withPinName`: si el renombre calculase el índice por su cuenta,
 * el slot de color de las lámparas (justo después de los bornes) corría todo
 * el listado al reparsear.
 *
 * El campo 2 es el texto de «Función» en CADe_SIMU (entre el designador y el
 * primer borne): no es un borne aunque venga cargado. Los dos tokens numéricos
 * finales de las bobinas 9004-9007 son escala y valor de temporización, no
 * bornes. El slot de color de las lámparas vive en el mismo hueco de cabecera.
 */
function headerSlots(
  raw: string,
  code: number,
): {
  slots: HeaderSlot[];
  geoIdx: number;
  fields: string[];
  color: LampColor | null;
  timer: HeaderTimer | null;
  functionLabel: string;
  extended: boolean;
} {
  const fields = raw.split('#');
  let geoIdx = -1;
  for (let i = 1; i < fields.length; i++) {
    if (fields[i].indexOf('*') !== -1) {
      geoIdx = i;
      break;
    }
  }
  const slots: HeaderSlot[] = [];
  if (geoIdx === -1) {
    return { slots, geoIdx, fields, color: null, timer: null, functionLabel: '', extended: false };
  }

  // El layout extendido (11 textos, p. ej. 10500..10550) pega el último texto
  // al primer número de la geometría y no tiene campo Función: su texto en [2]
  // es el primer borne. En el layout estándar [2] es Función y no es un borne.
  const extended = fields[geoIdx]!.indexOf('*') > 0;
  const functionLabel = extended ? '' : (fields[2] ?? '');
  // [0] cabecera, [1] designador, [2] Función (sólo layout estándar).
  for (let i = extended ? 2 : 3; i <= geoIdx; i++) {
    const field = fields[i];
    const star = field.indexOf('*');
    const token = i === geoIdx && star !== -1 ? field.slice(0, star) : field;
    if (token !== '') slots.push({ field: i, token });
  }

  let color: LampColor | null = null;
  if (hasColorSlot(code) && slots.length >= 3) {
    const last = slots.at(-1)!.token;
    if (/^\d+$/.test(last)) {
      const value = Number(last);
      if (value >= 0 && value < LAMP_COLORS.length) {
        color = value as LampColor;
        slots.pop();
      }
    }
  }

  let timer: HeaderTimer | null = null;
  if (hasTimerSlot(code) && slots.length >= 2) {
    const scaleSlot = slots.at(-2)!;
    const valueSlot = slots.at(-1)!;
    if (/^\d+$/.test(scaleSlot.token) && /^\d+$/.test(valueSlot.token)) {
      const scale = Number(scaleSlot.token);
      const value = Number(valueSlot.token);
      if (scale >= 0 && scale <= 3 && Number.isFinite(value)) {
        timer = { scaleField: scaleSlot.field, valueField: valueSlot.field, setting: { scale: scale as TimerScale, value } };
        slots.pop();
        slots.pop();
      }
    }
  }
  return { slots, geoIdx, fields, color, timer, functionLabel, extended };
}

/** Devuelve el raw con el borne `index` renombrado; otros índices son no-op. */
export function withPinName(rec: CadeRecordModel, index: number, name: string): string {
  const next = name.trim();
  if (rec.kind !== 'component' || next === '' || index < 0 || index >= rec.pins.length) return rec.raw;
  const { slots, fields } = headerSlots(rec.raw, rec.code);
  const slot = slots[index];
  if (!slot || slot.token === next) return rec.raw;

  const field = fields[slot.field];
  const star = field.indexOf('*');
  fields[slot.field] = next + (star === -1 ? '' : field.slice(star));
  return fields.join('#');
}

/** Muestra u oculta un borne escribiendo su flag de geometría. */
export function withPinVisible(rec: CadeRecordModel, index: number, visible: boolean): string {
  if (rec.kind !== 'component' || index < 0 || index >= rec.pins.length || rec.geometry.length <= index) {
    return rec.raw;
  }
  const next = visible ? 1 : 0;
  if (rec.geometry[index] === next) return rec.raw;
  const geometry = [...rec.geometry];
  geometry[index] = next;
  return withGeometry(rec, geometry);
}

/** Muestra u oculta los nombres de todos los bornes del componente. */
export function withPinLabelsVisible(rec: CadeRecordModel, visible: boolean): string {
  if (rec.kind !== 'component' || rec.geometry.length <= 19) return rec.raw;
  const next = visible ? 1 : 0;
  if (rec.geometry[19] === next) return rec.raw;
  const geometry = [...rec.geometry];
  geometry[19] = next;
  return withGeometry(rec, geometry);
}

export function modelOfRecord(rec: CadeRecord, sheet = 0): CadeRecordModel {
  const kind = classify(rec.code);
  const fields = rec.raw.split('#');
  const base: CadeRecordModel = {
    id: rec.id,
    code: rec.code,
    kind,
    designator: kind === 'text' ? '' : (fields[1] ?? ''),
    pins: [],
    pinVisible: [],
    pinLabelsVisible: true,
    lampColor: null,
    transform: IDENTITY,
    geometry: [],
    text: '',
    raw: rec.raw,
    sheet,
  };

  if (kind === 'text') {
    // El texto libre cierra el registro, pegado tras el último '#'. La
    // geometría va en el bloque de '*' que sigue a la cabecera, con el mismo
    // layout que un componente: para una etiqueta es la caja del renglón
    // (`x1,y1`–`x2,y2`) y su alto es el tamaño de la fuente. Verificado
    // contra CADe_SIMU: el texto arranca en `x1` y `y2-y1` coincide con el alto.
    const end = rec.raw.lastIndexOf('#');
    const star = rec.raw.indexOf('*', rec.raw.indexOf('#'));
    if (star !== -1 && star < end) base.geometry = splitNumbers(rec.raw.slice(star, end));
    base.text = rec.raw.slice(end + 1);
    return base;
  }

  // El bloque de geometría empieza con '*', pero en los códigos con layout
  // extendido (11 textos, p. ej. 1052/10500..10550) el último texto queda
  // pegado al primer número: `...#EV1*1*1*...`. `headerSlots` busca el primer
  // '*' dentro del campo, no solo al inicio.
  const { slots, geoIdx, fields: headerFields, color, timer, functionLabel, extended } = headerSlots(rec.raw, rec.code);
  base.functionLabel = functionLabel;
  base.functionField = !extended;
  if (geoIdx === -1) return base;

  // El slot de color de las lámparas no es un borne: si se cuenta como tal, el
  // editor dibuja un pin fantasma al lado de X1 y X2.
  base.lampColor = color;
  base.timerSetting = timer?.setting ?? null;
  base.pins = slots.map((slot) => slot.token);
  base.geometry = splitNumbers(headerFields[geoIdx].slice(headerFields[geoIdx].indexOf('*')));
  // Los flags de visibilidad viven al principio de la geometría. Un registro
  // sin ese campo (o más corto que sus bornes) se lee como todo visible, que es
  // el valor con el que CADe guarda un componente recién insertado.
  base.pinVisible = base.pins.map((_, i) => base.geometry[i] !== 0);
  base.pinLabelsVisible = base.geometry[19] !== 0;
  base.functionVisible = base.geometry[20] !== 0;
  // La orientación se lee del slot 17; si el bloque no llega hasta ahí, el
  // registro no declara transformación y se dibuja como vino (S7).
  const slot = base.geometry[rec.code === 10501 ? 18 : GEOMETRY.transform];
  if (slot !== undefined) base.transform = transformFromSlot(slot);
  return base;
}

export function buildProject(doc: CadeDocument): Project {
  // Los rangos de hoja se calculan sobre los códigos, antes de construir los
  // modelos: cada registro necesita saber a qué hoja pertenece porque la
  // geometría (y por lo tanto las redes) es por hoja.
  const titleIndexes: number[] = [];
  doc.records.forEach((rec, i) => {
    if (classify(rec.code) === 'sheet-title') titleIndexes.push(i);
  });

  const ranges: { start: number; end: number; title: number | null }[] = [];
  let start = 0;
  for (const title of titleIndexes) {
    ranges.push({ start, end: title + 1, title });
    start = title + 1;
  }

  // Lo que queda después del último bloque de título pertenece a ESA hoja, no a
  // una nueva. Evidencia: `ej0def.cad` tiene su bloque de título en el registro
  // 14 y dieciséis registros dibujados después, sobre la misma página. El bloque
  // de título se escribe al guardar; seguir dibujando después es lo normal.
  //
  // Sin esto, cualquier registro agregado caía en una hoja sin título que no se
  // estaba mirando, y la edición parecía no haber hecho nada.
  if (start < doc.records.length) {
    const last = ranges.at(-1);
    if (last) last.end = doc.records.length;
    else ranges.push({ start: 0, end: doc.records.length, title: null });
  }

  const sheetOf = new Array<number>(doc.records.length).fill(0);
  ranges.forEach((range, index) => {
    for (let i = range.start; i < range.end; i++) sheetOf[i] = index;
  });

  const records = doc.records.map((rec, i) => modelOfRecord(rec, sheetOf[i] ?? 0));
  const sheets: Sheet[] = ranges.map((range, index) => ({
    index,
    startRecord: range.start,
    endRecord: range.end,
    titleBlock: range.title === null ? null : (records[range.title] ?? null),
  }));
  return { hasMagic: doc.hasMagic, prefix: doc.prefix, records, sheets };
}

export function serializeProject(project: Project): string {
  const magic = project.hasMagic ? 'CADe_SIMU' : '';
  return magic + project.prefix + project.records.map((r) => r.raw).join('');
}

/** Registros dibujables de una hoja: componentes y conexiones. */
export function drawablesOf(project: Project, sheet?: Sheet): CadeRecordModel[] {
  const slice = sheet ? project.records.slice(sheet.startRecord, sheet.endRecord) : project.records;
  return slice.filter((r) => r.kind === 'component' || r.kind === 'connection');
}

/** Solo componentes (sin cables ni uniones). */
export function componentsOf(project: Project, sheet?: Sheet): CadeRecordModel[] {
  return drawablesOf(project, sheet).filter((r) => r.kind === 'component');
}

export function componentsByCode(project: Project): Map<number, CadeRecordModel[]> {
  const byCode = new Map<number, CadeRecordModel[]>();
  for (const rec of project.records) {
    if (rec.kind !== 'component' && rec.kind !== 'connection') continue;
    const list = byCode.get(rec.code) ?? [];
    list.push(rec);
    byCode.set(rec.code, list);
  }
  return byCode;
}

export interface WirePoints {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Puntos de un cable/segmento. `null` si el registro no define un segundo punto. */
export function wirePoints(rec: CadeRecordModel): WirePoints | null {
  if (rec.kind !== 'connection') return null;
  const g = rec.geometry;
  if (g.length <= GEOMETRY.y2) return null;
  const pts = { x1: g[GEOMETRY.x], y1: g[GEOMETRY.y], x2: g[GEOMETRY.x2], y2: g[GEOMETRY.y2] };
  if (pts.x1 === pts.x2 && pts.y1 === pts.y2) return null;
  return pts;
}

/** Anchura y altura declaradas de un componente. `null` si no aplica. */
export function boxOf(rec: CadeRecordModel): { width: number; height: number } | null {
  const g = rec.geometry;
  // El bloque 10501 usa el layout extendido de 11 textos: x/y y w/h van una
  // posición después que en un componente normal (ver `modelOfRecord`).
  const wIdx = rec.code === 10501 ? 15 : GEOMETRY.width;
  const hIdx = rec.code === 10501 ? 16 : GEOMETRY.height;
  if (g.length <= hIdx) return null;
  const width = g[wIdx];
  const height = g[hIdx];
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

// --- edición -----------------------------------------------------------------
//
// Editar es reescribir UN registro, nunca regenerar el archivo. Estas funciones
// devuelven el `raw` nuevo y dejan intacto todo lo que no tocaron.

/** Índice del campo de geometría dentro de la lista de campos separada por `#`. */
function geometryFieldIndex(raw: string): number {
  const fields = raw.split('#');
  return fields.findIndex((f, i) => i > 0 && f.includes('*'));
}

/** Devuelve `raw` con el bloque de geometría reemplazado por `geometry`. */
export function withGeometry(rec: CadeRecordModel, geometry: number[]): string {
  const idx = geometryFieldIndex(rec.raw);
  if (idx === -1) return rec.raw;
  const fields = rec.raw.split('#');
  const star = fields[idx].indexOf('*');
  // Preserva el texto que precede al bloque en el layout extendido.
  fields[idx] = fields[idx].slice(0, star) + '*' + geometry.join('*');
  return fields.join('#');
}

/**
 * Devuelve `raw` con el índice de color de la lámpara.
 *
 * El token vive al final de la cabecera (después de los bornes, antes de la
 * geometría). Si la cabecera todavía no lo tiene —una lámpara insertada desde
 * la paleta— se agrega en el primer hueco libre, sin tocar ningún otro campo.
 */
export function withLampColor(rec: CadeRecordModel, color: LampColor): string {
  if (!hasColorSlot(rec.code)) return rec.raw;
  const idx = geometryFieldIndex(rec.raw);
  if (idx === -1) return rec.raw;
  const fields = rec.raw.split('#');
  // En el layout extendido el bloque de geometría viene pegado a un texto;
  // las lámparas no lo usan y no hay forma segura de ubicar el token.
  if (fields[idx]!.indexOf('*') > 0) return rec.raw;
  let last = -1;
  for (let i = 3; i < idx; i++) if (fields[i] !== '') last = i;
  if (last === -1) return rec.raw;
  // Sólo se reemplaza el token que el parser ya reconoció como color: un
  // último token numérico fuera de rango es un borne (97/98 de la paleta).
  if (rec.lampColor !== null && /^\d+$/.test(fields[last]!)) {
    fields[last] = String(color);
  } else {
    let pos = last + 1;
    while (pos < idx && fields[pos] !== '') pos++;
    if (pos < idx) fields[pos] = String(color);
    else fields.splice(idx, 0, String(color));
  }
  return fields.join('#');
}

/** Texto del campo «Función» de la cabecera (campo 2, sólo layout estándar). */
export function withFunctionLabel(rec: CadeRecordModel, value: string): string {
  if (rec.kind !== 'component' || rec.functionField === false) return rec.raw;
  const fields = rec.raw.split('#');
  if (fields.length < 3 || fields[2] === value) return rec.raw;
  fields[2] = value;
  return fields.join('#');
}

/** Muestra u oculta el campo «Función» (geometría[20] en CADe). */
export function withFunctionVisible(rec: CadeRecordModel, visible: boolean): string {
  if (rec.kind !== 'component' || rec.functionField === false || rec.geometry.length <= 20) return rec.raw;
  const next = visible ? 1 : 0;
  if (rec.geometry[20] === next) return rec.raw;
  const geometry = [...rec.geometry];
  geometry[20] = next;
  return withGeometry(rec, geometry);
}

/**
 * Escribe la escala y el valor de temporización de una bobina 9004-9007.
 *
 * CADe_SIMU guarda los dos tokens numéricos después de los bornes, antes de la
 * geometría: `#A1#A2#<escala>#<valor>####*...`. Si el registro todavía no los
 * trae (bobina sintetizada desde la paleta), se escriben en los dos primeros
 * huecos libres tras los bornes, sin mover los bornes ni la geometría.
 */
export function withTimerSetting(rec: CadeRecordModel, setting: TimerSetting): string {
  if (rec.kind !== 'component' || !hasTimerSlot(rec.code)) return rec.raw;
  if (![0, 1, 2, 3].includes(setting.scale)) return rec.raw;
  if (!Number.isFinite(setting.value) || setting.value < 0) return rec.raw;
  const idx = geometryFieldIndex(rec.raw);
  if (idx === -1) return rec.raw;
  const fields = rec.raw.split('#');
  // En el layout extendido la geometría viene pegada a un texto; no hay hueco
  // seguro para insertar los tokens.
  if (fields[idx]!.indexOf('*') > 0) return rec.raw;

  const scaleToken = String(setting.scale);
  const valueToken = String(setting.value);
  const { timer } = headerSlots(rec.raw, rec.code);
  if (timer) {
    if (fields[timer.scaleField] === scaleToken && fields[timer.valueField] === valueToken) return rec.raw;
    fields[timer.scaleField] = scaleToken;
    fields[timer.valueField] = valueToken;
    return fields.join('#');
  }

  let pos = 3 + rec.pins.length;
  while (pos + 1 < idx && (fields[pos] !== '' || fields[pos + 1] !== '')) pos++;
  if (pos + 1 < idx) {
    fields[pos] = scaleToken;
    fields[pos + 1] = valueToken;
  } else {
    fields.splice(idx, 0, scaleToken, valueToken);
  }
  return fields.join('#');
}

/** Devuelve `raw` con el id reemplazado. */
export function withId(rec: CadeRecordModel, id: number): string {
  const m = /^\*(\d+)\*/.exec(rec.raw);
  if (!m) return rec.raw;
  return '*'.concat(String(id), rec.raw.slice(m[0].length - 1));
}

export function withPosition(rec: CadeRecordModel, x: number, y: number): string {
  const g = [...rec.geometry];
  if (g.length <= GEOMETRY.y) return rec.raw;
  g[GEOMETRY.x] = x;
  g[GEOMETRY.y] = y;
  return withGeometry(rec, g);
}

export function withWirePoints(rec: CadeRecordModel, pts: WirePoints): string {
  const g = [...rec.geometry];
  if (g.length <= GEOMETRY.y2) return rec.raw;
  g[GEOMETRY.x] = pts.x1;
  g[GEOMETRY.y] = pts.y1;
  g[GEOMETRY.x2] = pts.x2;
  g[GEOMETRY.y2] = pts.y2;
  return withGeometry(rec, g);
}

/**
 * Serializa reemplazando los registros indicados.
 *
 * Se indexa por posición dentro de `project.records`, que es 1:1 con el orden
 * del archivo. Todo registro ausente del mapa se escribe tal cual.
 */
export function serializeWith(project: Project, edits: Map<number, string>): string {
  const magic = project.hasMagic ? 'CADe_SIMU' : '';
  const parts: string[] = [];
  project.records.forEach((rec, i) => parts.push(edits.get(i) ?? rec.raw));
  return magic + project.prefix + parts.join('');
}

/** Id libre siguiente: los ids del archivo son estrictamente crecientes. */
export function nextId(project: Project): number {
  return project.records.reduce((max, r) => Math.max(max, r.id), 0) + 1;
}

/**
 * Caja BASE del dibujo: el tamaño con el que se dibuja el símbolo ANTES de
 * aplicarle la orientación del registro. Está anclada en el origen del registro
 * (`geometry[8..9]`), que es donde CADe_SIMU pone el primer borne.
 *
 * Sin orientación la base es la caja declarada del registro: todo queda
 * exactamente igual que antes (S7).
 *
 * Con orientación la base es el tamaño CANÓNICO del símbolo (`symbolFor(code).size`).
 * Las métricas que el archivo guarda por variante (12×15 → 3×12 / 15×3 / 15×15)
 * son de CADe_SIMU, no describen el dibujo: con ellas la pieza girada salía
 * aplastada a 3 de ancho, mientras que la captura `samples/rotacion/
 * automaticoin.png` muestra las cinco piezas del mismo tamaño y sólo la
 * orientación distinta. El valor guardado en `geometry[12..15]` no se toca.
 *
 * Un código sin `size` declarado (símbolo genérico) no tiene tamaño canónico:
 * cae a la caja del registro, que es lo que hacía antes.
 */
export function baseBoxOf(rec: CadeRecordModel): { x: number; y: number; w: number; h: number } | null {
  const declared = declaredBoxOf(rec);
  if (declared === null) return null;
  if (isIdentity(rec.transform)) return declared;
  const size = symbolFor(rec.code)?.size;
  if (!size) return declared;
  return { x: declared.x, y: declared.y, w: size.w, h: size.h };
}

/**
 * Origen del registro en coordenadas de hoja. El bloque 10501 (`Simu`) usa el
 * layout extendido: x/y están en `geometry[9..10]`, un slot después que en un
 * componente normal (ver `boxOf`).
 */
export function originOf(rec: CadeRecordModel): { x: number; y: number } {
  return {
    x: rec.geometry[rec.code === 10501 ? 9 : GEOMETRY.x] ?? 0,
    y: rec.geometry[rec.code === 10501 ? 10 : GEOMETRY.y] ?? 0,
  };
}

/** Caja declarada del registro (`geometry[8..9]` + `geometry[14..15]`). */
function declaredBoxOf(rec: CadeRecordModel): { x: number; y: number; w: number; h: number } | null {
  const box = boxOf(rec);
  if (!box) return null;
  const { x, y } = originOf(rec);
  return { x, y, w: box.width, h: box.height };
}

/**
 * Caja que ocupa un componente en coordenadas de hoja, ya transformada.
 *
 * El dibujo sale de la caja base cuando el registro trae orientación, así que la
 * caja que usan la selección, el encuadre y el enganche de cables es la del
 * DIBUJO transformado, no la del registro. Sin transformación devuelve
 * exactamente la caja declarada, que es lo que hacía antes (S7). El valor
 * guardado en el archivo (`geometry[12..15]`) no se toca.
 */
export function boundsOf(rec: CadeRecordModel): { x: number; y: number; w: number; h: number } | null {
  const base = baseBoxOf(rec);
  return base === null ? null : transformBox(base, rec.transform);
}

/**
 * Caja de una etiqueta de texto (código 8). El registro guarda el renglón como
 * `x1,y1`–`x2,y2`: el texto se dibuja alineado a la izquierda en `x1` y su
 * alto (`y2-y1`) es el tamaño de la fuente. `null` si el registro no trae la
 * caja, para no inventar una posición.
 */
export function textBoxOf(rec: CadeRecordModel): { x: number; y: number; w: number; h: number } | null {
  if (rec.kind !== 'text') return null;
  const g = rec.geometry;
  if (g.length <= GEOMETRY.y2) return null;
  const x = Math.min(g[GEOMETRY.x]!, g[GEOMETRY.x2]!);
  const y = Math.min(g[GEOMETRY.y]!, g[GEOMETRY.y2]!);
  const w = Math.abs(g[GEOMETRY.x2]! - g[GEOMETRY.x]!);
  const h = Math.abs(g[GEOMETRY.y2]! - g[GEOMETRY.y]!);
  if (w === 0 && h === 0) return null;
  return { x, y, w, h };
}

/**
 * Invariante de compatibilidad: el texto se puede abrir y volver a serializar
 * sin cambiar un byte. Es la garantía que sostiene el ida y vuelta con
 * CADe_SIMU; si falla, guardar rompería el archivo.
 */
export function roundTrips(text: string): boolean {
  try {
    return serializeProject(buildProject(parse(text))) === text;
  } catch {
    return false;
  }
}
