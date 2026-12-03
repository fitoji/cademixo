/**
 * Documentos abiertos: la colección pura que da identidad a cada archivo o
 * dibujo sin título abierto en la app.
 *
 * Un documento es UNA instancia abierta, no un archivo. Su identidad es un
 * `DocumentId` opaco acuñado al abrirlo: dos selecciones del mismo nombre, los
 * mismos bytes o ids de registro que colisionan siguen siendo documentos
 * distintos. Nada acá deriva la identidad del nombre ni del contenido.
 *
 * La colección guarda por dueño todo lo que pertenece al documento —el
 * `EditorState` con su historial, nombre y modo, atajos, handles, la hoja
 * activa, la vista del lienzo y el historial detenido del registro de
 * simulación— y se actualiza **sólo** por id explícito. Los proyectos
 * derivados (`buildProject`) no viven acá: se recalculan por documento.
 */

import type { EditorState } from '../editor/state.ts';
import type { SimulationEventLog } from './simulation-events.ts';
import { emptyLog } from './simulation-events.ts';
import type { PinnedControl } from './pinned-controls.ts';

/** Identidad opaca de una instancia abierta. */
export type DocumentId = string;

export type DocumentMode = 'cade' | 'mixo';

/** Vista del lienzo recordada por documento: nunca se hereda de otro. */
export interface DocumentViewport {
  readonly x: number;
  readonly y: number;
  readonly k: number;
}

/** Controles fijados, atados al texto comprometido de ESTE documento. */
export interface DocumentPins {
  readonly revision: string | null;
  readonly items: readonly PinnedControl[];
}

/** Marca de «Ir» del registro o de las conexiones, atada a la revisión. */
export interface DocumentLocate {
  readonly revision: string;
  readonly ids: readonly number[];
}

export interface OpenDocument {
  readonly id: DocumentId;
  readonly state: EditorState;
  readonly name: string;
  readonly mode: DocumentMode;
  /** Handle nativo del archivo abierto; `null` en ejemplos, «Nuevo» y drop. */
  readonly fileHandle: FileSystemFileHandle | null;
  /** Handle del `.keys.json` hermano, si se eligió uno. */
  readonly sidecarHandle: FileSystemFileHandle | null;
  readonly bindings: Readonly<Record<string, string>>;
  readonly activeSheet: number;
  readonly viewport: DocumentViewport | null;
  readonly rowVisibility: readonly boolean[] | null;
  readonly eventLog: SimulationEventLog;
  readonly eventLogHash: string | null;
  readonly locate: DocumentLocate | null;
  readonly pins: DocumentPins;
}

/** Lo mínimo que hace falta para abrir; el resto arranca en blanco. */
export interface OpenDocumentSpec {
  readonly state: EditorState;
  readonly name: string;
  readonly mode?: DocumentMode;
  readonly fileHandle?: FileSystemFileHandle | null;
  readonly sidecarHandle?: FileSystemFileHandle | null;
  readonly bindings?: Readonly<Record<string, string>>;
  readonly activeSheet?: number;
  readonly viewport?: DocumentViewport | null;
  readonly rowVisibility?: readonly boolean[] | null;
  readonly eventLog?: SimulationEventLog;
  readonly eventLogHash?: string | null;
  readonly locate?: DocumentLocate | null;
  readonly pins?: DocumentPins;
}

export interface OpenDocumentsState {
  /** Orden visual de las pestañas. */
  readonly ids: readonly DocumentId[];
  readonly byId: Readonly<Record<DocumentId, OpenDocument>>;
  readonly activeId: DocumentId | null;
}

let sequence = 0;

/** Acuña una identidad nueva; no mira nombre, bytes ni registros. */
export function mintDocumentId(): DocumentId {
  sequence += 1;
  return `doc-${sequence}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptyDocuments(): OpenDocumentsState {
  return { ids: [], byId: {}, activeId: null };
}

export function documentById(state: OpenDocumentsState, id: DocumentId): OpenDocument | null {
  return state.byId[id] ?? null;
}

export function activeDocument(state: OpenDocumentsState): OpenDocument | null {
  return state.activeId === null ? null : documentById(state, state.activeId);
}

function withDocument(state: OpenDocumentsState, doc: OpenDocument): OpenDocumentsState {
  return { ...state, byId: { ...state.byId, [doc.id]: doc } };
}

export function openDocument(
  state: OpenDocumentsState,
  spec: OpenDocumentSpec,
): { state: OpenDocumentsState; id: DocumentId } {
  const id = mintDocumentId();
  const doc: OpenDocument = {
    id,
    state: spec.state,
    name: spec.name,
    mode: spec.mode ?? 'cade',
    fileHandle: spec.fileHandle ?? null,
    sidecarHandle: spec.sidecarHandle ?? null,
    bindings: spec.bindings ?? {},
    activeSheet: spec.activeSheet ?? 0,
    viewport: spec.viewport ?? null,
    rowVisibility: spec.rowVisibility ?? null,
    eventLog: spec.eventLog ?? emptyLog(),
    eventLogHash: spec.eventLogHash ?? null,
    locate: spec.locate ?? null,
    pins: spec.pins ?? { revision: null, items: [] },
  };
  return {
    state: { ids: [...state.ids, id], byId: { ...state.byId, [id]: doc }, activeId: id },
    id,
  };
}

/** Cambia la pestaña activa; un id desconocido no toca nada. */
export function selectDocument(state: OpenDocumentsState, id: DocumentId): OpenDocumentsState {
  if (state.activeId === id || documentById(state, id) === null) return state;
  return { ...state, activeId: id };
}

/** Actualiza un documento por dueño explícito; un id desconocido no toca nada. */
export function updateDocument(
  state: OpenDocumentsState,
  id: DocumentId,
  update: (doc: OpenDocument) => OpenDocument,
): OpenDocumentsState {
  const current = documentById(state, id);
  if (current === null) return state;
  const next = update(current);
  if (next === current) return state;
  return withDocument(state, { ...next, id });
}

export function updateActiveDocument(
  state: OpenDocumentsState,
  update: (doc: OpenDocument) => OpenDocument,
): OpenDocumentsState {
  return state.activeId === null ? state : updateDocument(state, state.activeId, update);
}

export function updateEditor(
  state: OpenDocumentsState,
  id: DocumentId,
  update: (editor: EditorState) => EditorState,
): OpenDocumentsState {
  return updateDocument(state, id, (doc) => {
    const editor = update(doc.state);
    return editor === doc.state ? doc : { ...doc, state: editor };
  });
}

/** Índice de hoja válido para la cantidad disponible (0 si no hay hojas). */
export function clampSheet(index: number, sheetCount: number): number {
  if (!Number.isFinite(sheetCount) || sheetCount <= 0) return 0;
  const max = Math.floor(sheetCount) - 1;
  const value = Math.floor(Number.isFinite(index) ? index : 0);
  return Math.max(0, Math.min(max, value));
}

/** Recuerda la hoja activa del dueño, limitada a las hojas que existen. */
export function setDocumentSheet(
  state: OpenDocumentsState,
  id: DocumentId,
  index: number,
  sheetCount: number,
): OpenDocumentsState {
  return updateDocument(state, id, (doc) => {
    const activeSheet = clampSheet(index, sheetCount);
    return activeSheet === doc.activeSheet ? doc : { ...doc, activeSheet };
  });
}

export function setDocumentViewport(
  state: OpenDocumentsState,
  id: DocumentId,
  viewport: DocumentViewport | null,
): OpenDocumentsState {
  return updateDocument(state, id, (doc) => ({ ...doc, viewport }));
}

/**
 * Cierra el dueño indicado. Si era el activo, elige la pestaña de la derecha y,
 * si no hay, la de la izquierda. Cerrar una pestaña de fondo no cambia la
 * activa. Cerrar la última deja la colección vacía: la app decide qué vista
 * en blanco mostrar.
 */
export function closeDocument(state: OpenDocumentsState, id: DocumentId): OpenDocumentsState {
  if (documentById(state, id) === null) return state;
  const index = state.ids.indexOf(id);
  const ids = state.ids.filter((candidate) => candidate !== id);
  const byId: Record<DocumentId, OpenDocument> = {};
  for (const candidate of ids) byId[candidate] = state.byId[candidate]!;
  if (state.activeId !== id) return { ids, byId, activeId: state.activeId };
  const next = ids[index] ?? ids[index - 1] ?? null;
  return { ids, byId, activeId: next };
}

/**
 * ¿La selección nativa apunta a un archivo que ya tiene un dueño con handle?
 *
 * La igualdad la decide el navegador (`isSameEntry`), nunca el nombre ni el
 * contenido, y sólo se compara contra documentos con handle nativo: un archivo
 * que llegó por drop o input no tiene dueño escribible y no puede compartirse.
 */
export async function findWriterFor(
  state: OpenDocumentsState,
  handle: FileSystemFileHandle,
): Promise<DocumentId | null> {
  for (const id of state.ids) {
    const candidate = state.byId[id]!;
    if (candidate.fileHandle === null) continue;
    if (candidate.fileHandle === handle) return id;
    try {
      if (await candidate.fileHandle.isSameEntry(handle)) return id;
    } catch {
      // Sin comparación no se prueba identidad: no se enfoca ni se comparte.
    }
  }
  return null;
}
