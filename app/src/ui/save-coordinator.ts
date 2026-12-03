/**
 * Coordinación del guardado: qué se capturó al empezar, si una finalización
 * todavía puede decir que ESTE documento quedó guardado y qué implica cerrar
 * una pestaña con cambios.
 *
 * Es puro y no conoce el navegador. Cuatro resultados distintos:
 * `confirmed` (write + close verificados), `download-started` (el navegador se
 * quedó con la descarga, sin confirmación), `cancelled` y `failed`.
 *
 * La captura (`beginSave`) se toma **antes** de cualquier selector o espera y
 * viaja con el dueño (`documentId`) y la revisión de contenido y atajos: una
 * finalización vieja no puede limpiar la pestaña visible ni un documento nuevo
 * que tenga el mismo nombre, los mismos bytes o los mismos ids de registro.
 */

import type { DocumentId, DocumentMode } from './open-documents.ts';

export type SaveOutcome = 'confirmed' | 'download-started' | 'cancelled' | 'failed';

/** Contexto del documento que originó el guardado, tal como estaba al empezar. */
export interface SaveContext {
  readonly documentId: DocumentId;
  readonly revision: number;
  readonly text: string;
  readonly fileName: string;
  readonly mode: DocumentMode;
  /** Handle del archivo abierto; `null` en documentos sin dueño escribible. */
  readonly handle: FileSystemFileHandle | null;
  /** Handle del `.keys.json` hermano, si el documento ya eligió uno. */
  readonly sidecarHandle: FileSystemFileHandle | null;
  readonly bindings: Readonly<Record<string, string>>;
}

export interface SaveSnapshot extends SaveContext {
  readonly sequence: number;
  readonly bindingsKey: string;
}

/**
 * Lo que dejó la escritura: el desenlace y la identidad del sidecar que el
 * destino aporta. La app la adopta sólo si la finalización sigue vigente.
 */
export interface SaveWritten {
  readonly outcome: SaveOutcome;
  readonly sidecarHandle: FileSystemFileHandle | null;
}

/**
 * Lo que la app puede afirmar al terminar un guardado, sin releer el estado del
 * dueño (que en React puede llegar un render más tarde).
 */
export interface SaveResolution {
  readonly outcome: SaveOutcome;
  /** La escritura confirmada de la revisión capturada se adoptó en su dueño. */
  readonly applied: boolean;
  /** El dueño capturado sigue abierto y en la revisión capturada. */
  readonly unchanged: boolean;
}

/** Comparación de atajos independiente del orden de inserción de las claves. */
export function bindingsKey(bindings: Readonly<Record<string, string>>): string {
  return JSON.stringify(
    Object.entries(bindings).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}

/** Captura la revisión que se está guardando, antes de cualquier await. */
export function beginSave(context: SaveContext, sequence: number): SaveSnapshot {
  return {
    ...context,
    bindings: Object.freeze({ ...context.bindings }),
    bindingsKey: bindingsKey(context.bindings),
    sequence,
  };
}

/**
 * ¿El dueño capturado sigue siendo el que se guardó? Se consulta después de
 * cada espera (selector de destino, confirmación del usuario): si el documento
 * cambió o se cerró, la escritura no se empieza.
 */
export function isLiveSource(snapshot: SaveSnapshot, current: SaveContext | null): boolean {
  return (
    current !== null &&
    current.documentId === snapshot.documentId &&
    current.revision === snapshot.revision &&
    current.text === snapshot.text &&
    current.fileName === snapshot.fileName &&
    current.mode === snapshot.mode &&
    current.handle === snapshot.handle &&
    current.sidecarHandle === snapshot.sidecarHandle &&
    bindingsKey(current.bindings) === snapshot.bindingsKey
  );
}

/**
 * Sólo la escritura confirmada de la revisión que sigue siendo la actual puede
 * limpiar `dirty`. Un guardado anterior que termina después (secuencia vencida,
 * texto o atajos editados, otro documento o handle) no gana por llegar tarde.
 */
export function isCurrentSave(
  snapshot: SaveSnapshot,
  outcome: SaveOutcome,
  current: SaveContext | null,
  currentSequence: number,
): boolean {
  return outcome === 'confirmed' && currentSequence === snapshot.sequence && isLiveSource(snapshot, current);
}

/* ------------------------------------------------------------------ *
 * Revisiones: contenido y atajos, monótonos por documento.
 * ------------------------------------------------------------------ */

/** Firma barata del contenido y los atajos de un documento. */
export function revisionSignature(text: string, bindings: Readonly<Record<string, string>>): string {
  return `${bindingsKey(bindings)}\u0000${text}`;
}

export interface OwnerRevision {
  readonly revision: number;
  readonly signature: string;
}

export interface RevisionBook {
  /** Última revisión acuñada: las siguientes son siempre mayores. */
  readonly last: number;
  readonly byOwner: Readonly<Record<DocumentId, OwnerRevision>>;
}

export function emptyRevisions(): RevisionBook {
  return { last: 0, byOwner: {} };
}

/** Revisión conocida del dueño, o `null` si todavía no se observó. */
export function knownRevision(book: RevisionBook, documentId: DocumentId): number | null {
  return book.byOwner[documentId]?.revision ?? null;
}

/**
 * Observa el estado actual de un dueño y devuelve su revisión vigente. Si el
 * contenido o los atajos cambian, la revisión avanza: volver al texto anterior
 * con «Deshacer» tampoco revive una captura vieja, porque esa captura se hizo
 * sobre otra revisión del mismo documento.
 */
export function observeRevision(
  book: RevisionBook,
  documentId: DocumentId,
  text: string,
  bindings: Readonly<Record<string, string>>,
): { book: RevisionBook; revision: number } {
  const signature = revisionSignature(text, bindings);
  const current = book.byOwner[documentId];
  if (current !== undefined && current.signature === signature) {
    return { book, revision: current.revision };
  }
  const revision = book.last + 1;
  return {
    book: { last: revision, byOwner: { ...book.byOwner, [documentId]: { revision, signature } } },
    revision,
  };
}

/** Un documento cerrado deja de tener revisión: nadie puede observarlo. */
export function forgetRevision(book: RevisionBook, documentId: DocumentId): RevisionBook {
  if (book.byOwner[documentId] === undefined) return book;
  const byOwner = { ...book.byOwner };
  delete byOwner[documentId];
  return { last: book.last, byOwner };
}

/* ------------------------------------------------------------------ *
 * Destinos: un archivo abierto en otra pestaña no se sobrescribe.
 * ------------------------------------------------------------------ */

/** Resultado de comparar dos handles con `isSameEntry`. */
export type DestinationMatch = 'same' | 'different' | 'unknown';

/** Dueño de un handle escribible y qué tan probado está el parecido. */
export interface DestinationProbe {
  readonly ownerId: DocumentId;
  readonly match: DestinationMatch;
}

/**
 * `free`: ningún documento abierto lo tiene; `self`: es del propio dueño;
 * `other`: lo tiene otra pestaña; `unproven`: no se pudo comparar.
 */
export type DestinationOwnership = 'free' | 'self' | 'other' | 'unproven';

/**
 * Clasifica el destino elegido. Otra pestaña manda sobre la duda y la duda
 * manda sobre «es mío»: ante un destino que podría estar compartido y no se
 * puede probar, no se sobrescribe.
 */
export function destinationOwnership(
  sourceId: DocumentId,
  probes: readonly DestinationProbe[],
): DestinationOwnership {
  const same = (probe: DestinationProbe): boolean => probe.match === 'same';
  if (probes.some((probe) => probe.ownerId !== sourceId && same(probe))) return 'other';
  if (probes.some((probe) => probe.match === 'unknown')) return 'unproven';
  if (probes.some((probe) => probe.ownerId === sourceId && same(probe))) return 'self';
  return 'free';
}

/** Sólo un destino libre o del propio dueño se puede escribir. */
export function mayOverwrite(ownership: DestinationOwnership): boolean {
  return ownership === 'free' || ownership === 'self';
}

/* ------------------------------------------------------------------ *
 * Cierre de un documento con cambios sin guardar.
 * ------------------------------------------------------------------ */

export type CloseChoice = 'guardar' | 'descartar' | 'cancelar';

export interface CloseFacts {
  /** Resultado del guardado pedido; `null` si no se intentó. */
  readonly save: SaveOutcome | null;
  /** El objetivo sigue siendo el capturado: mismo documento y revisión. */
  readonly unchanged: boolean;
  /** El documento quedó limpio: sólo lo logra un guardado confirmado vigente. */
  readonly clean: boolean;
}

export interface CloseResolution {
  readonly close: boolean;
  readonly keepOpen: boolean;
  /** La descarga no está confirmada: hace falta un «sí» explícito más. */
  readonly askUnconfirmedDownload: boolean;
}

const KEEP_OPEN: CloseResolution = { close: false, keepOpen: true, askUnconfirmedDownload: false };
const CLOSE: CloseResolution = { close: true, keepOpen: false, askUnconfirmedDownload: false };
const ASK_DOWNLOAD: CloseResolution = { close: false, keepOpen: false, askUnconfirmedDownload: true };

/**
 * Qué pasa con una pestaña sucia cuando se elige Guardar, Descartar o Cancelar.
 *
 * `descartar` cierra sólo el objetivo nombrado; `guardar` cierra únicamente con
 * un guardado confirmado de la revisión sin cambios. Una descarga iniciada no
 * confirma el archivo: se avisa y se pide un «sí» aparte antes de perder la
 * copia en memoria. Cancelar, un guardado fallido o cancelado, o ediciones
 * posteriores a la captura dejan la pestaña abierta y sucia.
 */
export function resolveClose(choice: CloseChoice, facts: CloseFacts): CloseResolution {
  if (choice === 'cancelar') return KEEP_OPEN;
  if (choice === 'descartar') return CLOSE;
  if (!facts.unchanged) return KEEP_OPEN;
  if (facts.save === 'confirmed') return facts.clean ? CLOSE : KEEP_OPEN;
  if (facts.save === 'download-started') return ASK_DOWNLOAD;
  return KEEP_OPEN;
}
