/**
 * Nueva hoja: un bloque de título canónico agregado al final del documento.
 *
 * El modelo cierra una hoja en cada registro de título (código 20000) y todo lo
 * que sigue al último título sigue perteneciendo a ESA hoja
 * (`buildProject`, `project.ts`). Por eso agregar un título al final sólo crea
 * una página cuando el último registro ya es un bloque de título: si hay
 * dibujos después, la hoja nueva se los llevaría y la página vieja quedaría
 * partida. Ese es el único caso que se acepta acá; el resto se rechaza con un
 * motivo, sin tocar el documento.
 *
 * El candidato se construye y se verifica como valor puro, igual que
 * `applyDragResult`: no muta nada, no lanza desde un evento de UI y no devuelve
 * texto a medias. Nada renumera ids, normaliza textos ni reescribe el bloque de
 * título existente: los bytes viejos quedan idénticos y la página nueva arranca
 * sin dibujos.
 *
 * Queda fuera de alcance borrar, reordenar, renumerar o duplicar hojas, escribir
 * el bloque de título de una página anterior y crear documentos.
 */

import { blankDocument } from '../format/blank.ts';
import { parse, serialize } from '../format/cade.ts';
import {
  buildProject,
  drawablesOf,
  nextId,
  roundTrips,
  withId,
  type CadeRecordModel,
  type Project,
  type Sheet,
} from '../model/project.ts';
import { parseTitleBlock, type TitleBlock } from '../model/title-block.ts';

const TITLE_CODE = 20000;

export type AddSheetReason =
  /** no hay nada que abrir como documento CADe */
  | 'empty'
  /** el texto no empieza con la cabecera `CADe_SIMU` */
  | 'no-magic'
  /** hoja implícita: sin bloque de título, sumar uno se lleva todos los registros */
  | 'no-title'
  /** hay dibujos después del último bloque de título */
  | 'title-not-terminal'
  /** `nextId` deja de ser un entero seguro */
  | 'unsafe-id'
  /** el archivo no vuelve a serializarse byte a byte */
  | 'not-round-trip'
  /** el candidato no cumple las invariantes de la hoja nueva */
  | 'invalid-candidate';

export interface AddSheetRejected {
  readonly ok: false;
  readonly reason: AddSheetReason;
  readonly message: string;
}

export interface AddSheetAccepted {
  readonly ok: true;
  /** documento completo con la hoja nueva al final */
  readonly text: string;
  /** índice de la hoja nueva; siempre la última */
  readonly sheetIndex: number;
  /** id del registro de título agregado */
  readonly titleId: number;
  /** registro de título agregado, tal cual se concatenó al documento */
  readonly titleText: string;
}

export type AddSheetResult = AddSheetAccepted | AddSheetRejected;

/** Motivo en prosa de cada rechazo, sin el prefijo común. */
const DETAIL: Record<AddSheetReason, string> = {
  empty: 'el documento está vacío',
  'no-magic': 'el archivo no tiene cabecera CADe_SIMU',
  'no-title': 'el documento no tiene bloque de título y la hoja nueva se quedaría con todos sus registros',
  'title-not-terminal': 'hay registros después del último bloque de título y la hoja nueva se los quedaría',
  'unsafe-id': 'no queda un id entero seguro para el bloque de título',
  'not-round-trip': 'el documento no vuelve a serializarse igual',
  'invalid-candidate': 'la verificación de la hoja nueva no dio igual',
};

function reject(reason: AddSheetReason, detail: string = DETAIL[reason]): AddSheetRejected {
  return { ok: false, reason, message: `no se agregó la hoja: ${detail}` };
}

/** Mensaje de rechazo; el mismo texto que devuelve el candidato. */
export function addSheetMessage(reason: AddSheetReason): string {
  return `no se agregó la hoja: ${DETAIL[reason]}`;
}

/**
 * Preflight estructural barato sobre un `Project` ya construido: el mismo que
 * usa `addSheetCandidate` antes de armar el candidato.
 *
 * Existe para que la UI sepa si la acción está disponible sin reconstruir el
 * candidato en cada render. Devuelve el motivo, o `null` si la hoja se puede
 * pedir (la verificación completa del candidato sigue siendo obligatoria).
 */
export function addSheetBlockReason(project: Project): AddSheetReason | null {
  if (!project.hasMagic) return 'no-magic';
  if (project.records.length === 0) return 'empty';
  if (!project.sheets.some((sheet) => sheet.titleBlock !== null)) return 'no-title';
  if (project.records.at(-1)!.code !== TITLE_CODE) return 'title-not-terminal';
  if (!Number.isSafeInteger(nextId(project))) return 'unsafe-id';
  return null;
}

/**
 * Un candidato de hoja nueva para `text`, o el motivo por el que no se puede.
 *
 * `now` fija la fecha del bloque de título (CADe_SIMU la reescribe al guardar);
 * los tests la pasan para que el resultado sea determinista.
 */
export function addSheetCandidate(text: string, now: Date = new Date()): AddSheetResult {
  if (text.length === 0) return reject('empty', 'el documento está vacío');

  let before: Project;
  try {
    before = buildProject(parse(text));
  } catch {
    return reject('empty', 'el documento no se puede leer');
  }
  if (!before.hasMagic) return reject('no-magic');
  if (before.records.length === 0) return reject('empty');
  const blocked = addSheetBlockReason(before);
  if (blocked !== null) return reject(blocked);
  if (!roundTrips(text)) return reject('not-round-trip');

  const titleId = nextId(before);
  if (!Number.isSafeInteger(titleId)) return reject('unsafe-id');

  const template = canonicalTitleRecord(now);
  if (template === null) return reject('invalid-candidate', 'no se pudo derivar el bloque de título canónico');
  const titleText = withId(template, titleId);
  if (titleText === template.raw) {
    return reject('invalid-candidate', 'el bloque de título canónico no acepta el id nuevo');
  }

  const candidate = text + titleText;
  const problem = verifyCandidate(before, text, candidate, titleId, titleText);
  if (problem !== null) return problem;
  return { ok: true, text: candidate, sheetIndex: before.sheets.length, titleId, titleText };
}

/** Hoja en la que vive `titleText` después de agregarlo, para el mensaje de UI. */
export function addedSheetLabel(result: AddSheetAccepted): string {
  return `Hoja ${result.sheetIndex + 1}`;
}

/**
 * El trailer del bloque de título de la hoja `sheetIndex`, si su propio rango
 * tiene uno.
 *
 * `parseTitleBlock` busca el ÚLTIMO trailer del texto que recibe, así que
 * pasarle el documento entero devuelve el de la última página. Recortar al
 * rango de la hoja devuelve el suyo. Los bloques de título que escribe CADe_SIMU
 * no traen trailer (ocupan 73 bytes y el trailer se escribe aparte, al final del
 * rango), por eso esto devuelve `null` en vez de inventar uno.
 */
export function titleBlockOfSheet(project: Project, sheetIndex: number): TitleBlock | null {
  const sheet = project.sheets[sheetIndex];
  if (sheet === undefined) return null;
  const raws = project.records.slice(sheet.startRecord, sheet.endRecord).map((rec) => rec.raw);
  return parseTitleBlock(raws.join(''));
}

/**
 * Registro de título canónico de la app: el que genera `blankDocument`.
 *
 * Se deriva del documento en blanco en vez de copiar un bloque del archivo
 * abierto para no heredar nombre de proyecto, fecha ni banderas de otro dibujo.
 */
function canonicalTitleRecord(now: Date): CadeRecordModel | null {
  const blank = buildProject(parse(blankDocument(now)));
  const record = blank.records[0];
  if (record === undefined || record.code !== TITLE_CODE) return null;
  return record;
}

/**
 * Verifica el candidato real, no el EOF que parecía seguro.
 *
 * Todo lo que estaba tiene que seguir igual —bytes, orden, identidad aunque los
 * ids se repitan, hoja de cada registro, rangos y títulos— y lo agregado tiene
 * que ser exactamente un bloque de título nuevo en una hoja final vacía.
 */
function verifyCandidate(
  before: Project,
  text: string,
  candidate: string,
  titleId: number,
  titleText: string,
): AddSheetRejected | null {
  let after: Project;
  try {
    after = buildProject(parse(candidate));
  } catch {
    return reject('invalid-candidate', 'el documento con la hoja nueva no se puede leer');
  }
  const invalid = (detail: string): AddSheetRejected => reject('invalid-candidate', detail);

  if (candidate !== text + titleText || candidate.slice(0, text.length) !== text) {
    return invalid('los bytes viejos cambiarían');
  }
  if (after.hasMagic !== before.hasMagic || after.prefix !== before.prefix) {
    return invalid('cambiaría la cabecera del documento');
  }
  if (after.records.length !== before.records.length + 1) {
    return invalid('el documento no gana exactamente un registro');
  }
  for (let i = 0; i < before.records.length; i++) {
    if (!sameRecord(before.records[i]!, after.records[i]!)) {
      return invalid('cambiaría un registro existente');
    }
  }
  if (after.sheets.length !== before.sheets.length + 1) {
    return invalid('el documento no gana exactamente una hoja');
  }
  for (let i = 0; i < before.sheets.length; i++) {
    if (!sameSheet(before.sheets[i]!, after.sheets[i]!)) {
      return invalid('cambiarían los rangos o títulos de una hoja existente');
    }
  }

  const added = after.records[after.records.length - 1]!;
  const page = after.sheets[after.sheets.length - 1]!;
  const firstNew = before.records.length;
  if (added.code !== TITLE_CODE || added.id !== titleId || added.raw !== titleText) {
    return invalid('el registro agregado no es el bloque de título esperado');
  }
  if (page.index !== before.sheets.length || page.startRecord !== firstNew || page.endRecord !== firstNew + 1) {
    return invalid('la hoja nueva no contiene exactamente su bloque de título');
  }
  if (page.titleBlock !== added) return invalid('la hoja nueva no reconoce su bloque de título');
  if (drawablesOf(after, page).length !== 0) return invalid('la hoja nueva heredó dibujos');
  if (titleBlockOfSheet(after, page.index) === null) return invalid('el título de la hoja nueva no se puede leer');
  if (!roundTrips(candidate)) return invalid('el documento con la hoja nueva no vuelve a serializarse igual');
  if (serialize(parse(candidate)) !== candidate) return invalid('el documento con la hoja nueva no se reescribe igual');
  return null;
}

function sameRecord(a: CadeRecordModel, b: CadeRecordModel): boolean {
  return a.raw === b.raw && a.id === b.id && a.code === b.code && a.kind === b.kind && a.sheet === b.sheet;
}

function sameSheet(a: Sheet, b: Sheet): boolean {
  if (a.index !== b.index || a.startRecord !== b.startRecord || a.endRecord !== b.endRecord) return false;
  if (a.titleBlock === null || b.titleBlock === null) return a.titleBlock === b.titleBlock;
  return a.titleBlock.id === b.titleBlock.id && a.titleBlock.raw === b.titleBlock.raw;
}
