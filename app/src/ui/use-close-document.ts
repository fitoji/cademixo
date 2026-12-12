import { useCallback, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from 'react';
import { createEditor } from '../editor/state.ts';
import { blankDocument } from '../format/blank.ts';
import { DEFAULT_FILE_NAME } from '../format/filename.ts';
import { withoutFaultMark, type CloseRequest } from './app-helpers.ts';
import { closeOwner, type DocumentSessions, type DocumentSimulationState } from './document-simulation.ts';
import {
  closeDocument,
  documentById,
  openDocument as openDocumentTab,
  type DocumentId,
  type OpenDocument,
  type OpenDocumentsState,
} from './open-documents.ts';
import {
  forgetRevision,
  resolveClose,
  type CloseChoice,
  type RevisionBook,
  type SaveResolution,
} from './save-coordinator.ts';
import type { SoundEvent } from './sound.ts';

export interface UseCloseDocumentInput {
  documentsRef: RefObject<OpenDocumentsState>;
  simulationRef: RefObject<DocumentSimulationState>;
  revisions: MutableRefObject<RevisionBook>;
  closeRequestRef: MutableRefObject<CloseRequest | null>;
  sessions: DocumentSessions;
  updateSimulation: (
    update: (state: DocumentSimulationState) => DocumentSimulationState,
  ) => DocumentSimulationState;
  setFaultMarkRevision: Dispatch<SetStateAction<Readonly<Record<DocumentId, string>>>>;
  setDocuments: Dispatch<SetStateAction<OpenDocumentsState>>;
  setCloseRequest: (request: CloseRequest | null) => void;
  resetViewTransients: () => void;
  revisionFor: (doc: OpenDocument) => number;
  saveDocumentFor: (
    ownerId: DocumentId | null,
    mode: 'save' | 'save-as',
    targetArg?: 'cade' | 'mixo',
  ) => Promise<SaveResolution>;
  flash: (message: string, sonido?: SoundEvent) => void;
}

/**
 * Cerrar pestañas: quitar una ya decidida, pedir el cierre (un documento sucio
 * abre Guardar / Descartar / Cancelar sobre ESA pestaña) y resolver esa decisión.
 */
export function useCloseDocument({
  documentsRef,
  simulationRef,
  revisions,
  closeRequestRef,
  sessions,
  updateSimulation,
  setFaultMarkRevision,
  setDocuments,
  setCloseRequest,
  resetViewTransients,
  revisionFor,
  saveDocumentFor,
  flash,
}: UseCloseDocumentInput) {
  /**
   * Quita una pestaña ya decidida: cerrar el activo elige la de la derecha y, si
   * no hay, la de la izquierda; cerrar una de fondo no cambia la activa. Cerrar
   * la última deja una vista en blanco utilizable.
   */
  const closeTarget = useCallback(
    (id: DocumentId): void => {
      revisions.current = forgetRevision(revisions.current, id);
      // Cerrar el dueño invalida su sesión y cancela lo que hubiera agendado.
      sessions.close(id);
      updateSimulation((state) => closeOwner(state, id));
      setFaultMarkRevision((prev) => withoutFaultMark(prev, id));
      // Cerrar una pestaña de fondo no toca la vista ni los transitorios de la
      // activa: sólo se descartan cuando el cierre cambia lo que se muestra.
      if (documentsRef.current.activeId === id) resetViewTransients();
      setDocuments((docs) => {
        const next = closeDocument(docs, id);
        if (next.activeId !== null) return next;
        return openDocumentTab(next, { state: createEditor(blankDocument()), name: DEFAULT_FILE_NAME }).state;
      });
    },
    [resetViewTransients, sessions, updateSimulation],
  );

  /**
   * Pide cerrar una pestaña. Un documento sucio no se descarta por su cuenta: se
   * abre la decisión Guardar / Descartar / Cancelar sobre ESA pestaña. Un
   * participante de la simulación no se cierra: primero se detiene.
   */
  const requestClose = useCallback(
    (id: DocumentId): void => {
      const target = documentById(documentsRef.current, id);
      if (target === null) return;
      const sim = simulationRef.current;
      const isParticipant = sim.ownerId === id || (sim.mode === 'all' && sim.participants.includes(id));
      if (isParticipant) {
        flash('no se puede cerrar el documento en simulación: detené la simulación primero', 'rechazo');
        return;
      }
      if (!target.state.dirty) {
        closeTarget(id);
        return;
      }
      const request: CloseRequest = { id, name: target.name, step: 'choose', revision: revisionFor(target) };
      closeRequestRef.current = request;
      setCloseRequest(request);
    },
    [closeTarget, revisionFor, flash],
  );

  /**
   * Decide el cierre pendiente de una pestaña sucia.
   *
   * `descartar` cierra sólo el objetivo nombrado. `guardar` cierra únicamente
   * con un guardado confirmado de la revisión sin cambios; si el navegador sólo
   * inició una descarga, se avisa que el archivo no está confirmado y se pide un
   * «sí» aparte. Cancelar, un guardado fallido o cancelado, o ediciones
   * posteriores a la captura dejan la pestaña abierta y sucia.
   */
  const resolveCloseRequest = useCallback(
    async (choice: CloseChoice): Promise<void> => {
      const request = closeRequestRef.current;
      if (request === null) return;
      const decide = (next: CloseRequest | null): void => {
        closeRequestRef.current = next;
        setCloseRequest(next);
      };
      if (choice === 'cancelar') {
        decide(null);
        return;
      }
      const live = documentById(documentsRef.current, request.id);
      if (live === null) {
        decide(null);
        return;
      }
      if (choice === 'descartar') {
        // La confirmación se dio sobre una revisión concreta: si el documento
        // cambió mientras el aviso estaba abierto, lo nuevo no se pierde.
        if (request.step === 'unconfirmed' && revisionFor(live) !== request.revision) {
          flash(`no se cerró «${request.name}»: cambió mientras decidías`, 'rechazo');
          decide(null);
          return;
        }
        decide(null);
        closeTarget(request.id);
        return;
      }
      // «Guardar» guarda ESA pestaña, no la que esté visible. La decisión usa lo
      // que el guardado afirma de sí mismo: el estado de React puede llegar un
      // render después del await.
      const resolution = await saveDocumentFor(request.id, 'save');
      const decision = resolveClose('guardar', {
        save: resolution.outcome,
        unchanged: resolution.unchanged,
        clean: resolution.applied,
      });
      if (decision.askUnconfirmedDownload) {
        decide({ ...request, step: 'unconfirmed', revision: request.revision });
        return;
      }
      decide(null);
      if (decision.close) {
        closeTarget(request.id);
        return;
      }
      if (resolution.outcome === 'failed' || resolution.outcome === 'cancelled') return;
      flash(`no se cerró «${request.name}»: el guardado no confirmó esta revisión`, 'rechazo');
    },
    [closeTarget, flash, revisionFor, saveDocumentFor],
  );

  return { closeTarget, requestClose, resolveCloseRequest };
}
