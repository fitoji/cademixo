import { useCallback, type MutableRefObject, type RefObject } from 'react';
import { markSaved } from '../editor/state.ts';
import { isMixoFileName } from '../format/filename.ts';
import { buildVerifiedDocumentBytes } from '../format/mixo-revision.ts';
import { roundTrips } from '../model/project.ts';
import { drawingHash, serializeSidecar, writeComponentBindings } from './component-shortcuts.ts';
import {
  hasFileSystemAccess,
  normalizeSaveName,
  pickSaveHandle,
  planSaveAction,
  suggestedSaveName,
} from './files.ts';
import {
  documentById,
  type DocumentId,
  type OpenDocument,
  type OpenDocumentsState,
} from './open-documents.ts';
import { downloadBytes } from './samples.ts';
import {
  beginSave,
  isCurrentSave,
  isLiveSource,
  type SaveContext,
  type SaveOutcome,
  type SaveResolution,
  type SaveSnapshot,
  type SaveWritten,
} from './save-coordinator.ts';
import { cue, type SoundEvent } from './sound.ts';

export interface UseSaveDocumentInput {
  documentsRef: RefObject<OpenDocumentsState>;
  saveSequence: MutableRefObject<number>;
  saveChain: MutableRefObject<Promise<unknown>>;
  saveAsOwner: MutableRefObject<DocumentId | null>;
  saveAsRevision: MutableRefObject<number | null>;
  setSaveAsTarget: (target: 'cade' | 'mixo') => void;
  setSaveAsOpen: (open: boolean) => void;
  saveContextOf: (doc: OpenDocument) => SaveContext;
  liveContext: (id: DocumentId) => SaveContext | null;
  revisionFor: (doc: OpenDocument) => number;
  writeDocument: (
    capture: SaveSnapshot,
    destination: FileSystemFileHandle,
    sidecar: FileSystemFileHandle | null,
  ) => Promise<SaveWritten>;
  writeSidecar: (
    ownerId: DocumentId,
    text: string,
    sidecar: FileSystemFileHandle | null,
    cadName: string,
    bindings: Readonly<Record<string, string>>,
  ) => Promise<FileSystemFileHandle | null>;
  updateDoc: (id: DocumentId | null, update: (doc: OpenDocument) => OpenDocument) => void;
  flash: (message: string, sonido?: SoundEvent) => void;
}

/**
 * «Guardar» y «Guardar como…»: captura la revisión, elige destino, escribe en
 * orden y sólo adopta el resultado si la captura sigue vigente.
 */
export function useSaveDocument({
  documentsRef,
  saveSequence,
  saveChain,
  saveAsOwner,
  saveAsRevision,
  setSaveAsTarget,
  setSaveAsOpen,
  saveContextOf,
  liveContext,
  revisionFor,
  writeDocument,
  writeSidecar,
  updateDoc,
  flash,
}: UseSaveDocumentInput) {
  /**
   * «Guardar» y «Guardar como…» para UNA pestaña concreta.
   *
   * `'save'` puede reescribir el archivo abierto; `'save-as'` siempre pide
   * destino (o descarga). La validación va primero: escribir sobre el archivo
   * del usuario es irreversible, así que un documento que no re-parsea igual no
   * se escribe por ningún camino.
   *
   * Todo lo que identifica el guardado se captura ANTES del primer selector o
   * espera: dueño, revisión, texto, nombre, modo, handles y atajos inmutables. Un
   * selector que responde tarde no escribe en otra pestaña ni en otra revisión, y
   * una escritura en curso termina en su destino capturado pero sólo adopta
   * handle y limpia la marca si su dueño sigue siendo el capturado.
   */
  const saveDocumentFor = useCallback(
    async (
      ownerId: DocumentId | null,
      mode: 'save' | 'save-as',
      targetArg?: 'cade' | 'mixo',
    ): Promise<SaveResolution> => {
      const owner = ownerId === null ? null : documentById(documentsRef.current, ownerId);
      if (owner === null) return { outcome: 'failed', applied: false, unchanged: false };
      const target = targetArg ?? owner.mode;
      if (!roundTrips(owner.state.text)) {
        flash('no se guardó: el documento no re-parsea igual', 'error');
        return { outcome: 'failed', applied: false, unchanged: false };
      }
      const capture = beginSave(saveContextOf(owner), saveSequence.current + 1);
      saveSequence.current = capture.sequence;
      // «Guardar como…» NUNCA reescribe el archivo abierto, aunque haya handle:
      // siempre pide destino (o abre el diálogo de nombre en el fallback).
      const openHandle = mode === 'save' ? capture.handle : null;
      const action = planSaveAction({
        hasHandle: openHandle !== null,
        browserSupportsPickers: hasFileSystemAccess(),
      });

      let destination = openHandle;
      let sidecar = capture.sidecarHandle;
      if (action === 'pick-location') {
        // Se sugiere el `.cad` normalizado; el nombre que queda en pantalla es
        // el del archivo que el usuario eligió.
        try {
          destination = await pickSaveHandle(suggestedSaveName(capture.fileName, target === 'mixo'), target === 'mixo');
        } catch {
          flash('no se guardó: no se pudo abrir el selector de destino', 'error');
          return { outcome: 'failed', applied: false, unchanged: false };
        }
        if (destination === null) {
          flash('no se guardó: no se eligió destino', 'error');
          return { outcome: 'cancelled', applied: false, unchanged: false };
        }
        // El selector pudo tardar: si el documento cambió o se cerró mientras
        // estaba abierto, el destino elegido ya no corresponde a esta revisión.
        if (!isLiveSource(capture, liveContext(capture.documentId))) {
          flash('no se guardó: el documento cambió mientras se elegía el destino', 'error');
          return { outcome: 'cancelled', applied: false, unchanged: false };
        }
        // Otro archivo es otro sidecar: ese destino lo elige su propio guardado.
        sidecar = null;
      }

      // Sin selectores, «Guardar como…» pregunta el nombre en un diálogo propio.
      if (action === 'download' && mode === 'save-as') {
        saveAsOwner.current = capture.documentId;
        saveAsRevision.current = capture.revision;
        setSaveAsTarget(target);
        setSaveAsOpen(true);
        return { outcome: 'cancelled', applied: false, unchanged: true };
      }

      const native = destination ? isMixoFileName(destination.name) : target === 'mixo';
      const name = destination ? destination.name : suggestedSaveName(capture.fileName, native);

      // Dos guardados seguidos se escriben en orden: una finalización anterior no
      // puede sobrescribir la revisión posterior aunque termine más tarde.
      const run = async (): Promise<SaveWritten> => {
        if (destination !== null) return writeDocument(capture, destination, sidecar);
        const hash = drawingHash(capture.text);
        const bindings = capture.bindings;
        const payload = buildVerifiedDocumentBytes({
          drawing: capture.text,
          native,
          ...(native
            ? {
                keys: serializeSidecar({ version: 2, drawingHash: hash, sourceName: name, bindings }),
                manifest: { format: 'cademixo' as const, version: 1 as const, sourceName: name },
              }
            : {}),
        });
        if (payload === null) {
          flash('no se guardó: la revisión no coincide con los bytes a descargar', 'error');
          return { outcome: 'failed', sidecarHandle: sidecar };
        }
        downloadBytes(payload.bytes, name);
        if (native) {
          // Todo vive adentro del `.mixo` descargado: el sidecar hermano deja de
          // tener sentido para este documento.
          updateDoc(capture.documentId, (doc) => (doc.sidecarHandle === null ? doc : { ...doc, sidecarHandle: null }));
          writeComponentBindings(hash, bindings, { drawingHash: hash, sourceName: name });
          return { outcome: 'download-started', sidecarHandle: null };
        }
        const written = await writeSidecar(capture.documentId, capture.text, sidecar, name, bindings);
        writeComponentBindings(hash, bindings, { drawingHash: hash, sourceName: name });
        return { outcome: 'download-started', sidecarHandle: written };
      };
      const chained = saveChain.current.then(run, run);
      saveChain.current = chained.catch(() => {});
      const written = await chained;

      // La comparación final usa el estado del DUEÑO capturado, no el de la
      // pestaña visible: una finalización vieja no limpia otro documento.
      const live = liveContext(capture.documentId);
      const unchanged = isLiveSource(capture, live);
      const applied = isCurrentSave(capture, written.outcome, live, saveSequence.current);
      if (applied) {
        const adopted = destination;
        if (adopted !== null) {
          updateDoc(capture.documentId, (doc) => ({
            ...doc,
            fileHandle: adopted,
            name: adopted.name,
            mode: isMixoFileName(adopted.name) ? 'mixo' : 'cade',
            sidecarHandle: written.sidecarHandle,
            state: markSaved(doc.state),
          }));
          cue('guardar');
        }
      } else if (written.outcome === 'download-started') {
        flash(`descarga iniciada: ${name}; el archivo aún no está confirmado`);
      }
      return { outcome: written.outcome, applied, unchanged };
    },
    [flash, saveContextOf, liveContext, writeDocument, writeSidecar, updateDoc],
  );

  /** «Guardar» y «Guardar como…» de la pestaña visible. */
  const saveDocument = useCallback(
    async (mode: 'save' | 'save-as', targetArg?: 'cade' | 'mixo'): Promise<SaveOutcome> =>
      (await saveDocumentFor(documentsRef.current.activeId, mode, targetArg)).outcome,
    [saveDocumentFor],
  );

  /**
   * El nombre ya elegido en el diálogo: se descarga con ése y se adopta como
   * nombre del documento.
   *
   * La validación se repite acá y no se delega en `saveDocument`: el diálogo
   * puede haber quedado abierto mientras el documento cambiaba, y escribir sin
   * validar es irreversible. Tampoco se vuelve a llamar a `saveDocument` con
   * `'save-as'`, que reabriría el diálogo en un bucle. Limpio sólo si el texto
   * en pantalla sigue siendo el que se descargó.
   */
  const saveAsConfirmed = useCallback(
    (chosen: string): void => {
      setSaveAsOpen(false);
      // El diálogo pertenece a la pestaña que lo abrió, aunque el foco haya
      // cambiado mientras estaba visible.
      const ownerId = saveAsOwner.current;
      if (ownerId === null) return;
      const owner = documentById(documentsRef.current, ownerId);
      if (owner === null) return;
      // La descarga es de la revisión que se estaba guardando: si el documento
      // cambió mientras el diálogo estaba abierto, no se descarga otra cosa.
      const revision = saveAsRevision.current;
      if (revision === null || revisionFor(owner) !== revision) {
        flash('no se guardó: el documento cambió mientras se elegía el nombre', 'error');
        return;
      }
      if (!roundTrips(owner.state.text)) {
        flash('no se guardó: el documento no re-parsea igual', 'error');
        return;
      }
      const name = normalizeSaveName(chosen);
      if (name === null) return;
      const text = owner.state.text;
      const native = isMixoFileName(name);
      const hash = drawingHash(text);
      const bindings = owner.bindings;
      const payload = buildVerifiedDocumentBytes({
        drawing: text,
        native,
        ...(native
          ? {
              keys: serializeSidecar({ version: 2, drawingHash: hash, sourceName: name, bindings }),
              manifest: { format: 'cademixo' as const, version: 1 as const, sourceName: name },
            }
          : {}),
      });
      if (payload === null) {
        flash('no se guardó: la revisión no coincide con los bytes a descargar', 'error');
        return;
      }
      // Invalida cualquier guardado en vuelo: esta descarga es otra revisión.
      saveSequence.current += 1;
      downloadBytes(payload.bytes, name);
      if (native) {
        updateDoc(ownerId, (doc) => (doc.sidecarHandle === null ? doc : { ...doc, sidecarHandle: null }));
      } else {
        void writeSidecar(ownerId, text, owner.sidecarHandle, name, bindings);
      }
      writeComponentBindings(hash, bindings, { drawingHash: hash, sourceName: name });
      flash(`descarga iniciada: ${name}; el archivo aún no está confirmado`);
    },
    [flash, revisionFor, updateDoc, writeSidecar],
  );

  return { saveDocumentFor, saveDocument, saveAsConfirmed };
}
