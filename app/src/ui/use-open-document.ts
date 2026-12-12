import { useCallback, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { toast } from 'sonner';
import { createEditor } from '../editor/state.ts';
import { blankDocument } from '../format/blank.ts';
import { DEFAULT_FILE_NAME, cadFileName } from '../format/filename.ts';
import { recoveryStore } from './app-constants.ts';
import { drawingHash, readBindingsForDocument, writeComponentBindings } from './component-shortcuts.ts';
import { hasFileSystemAccess, pickOpenHandle } from './files.ts';
import { canAttemptOpen, inspectTextForOpen } from './mixo-open.ts';
import {
  documentById,
  findWriterFor,
  openDocument as openDocumentTab,
  type DocumentId,
  type DocumentMode,
  type OpenDocumentsState,
} from './open-documents.ts';
import { projectIdFor, type RecoveryEntry } from './recovery-store.ts';
import { downloadCade, loadFile } from './samples.ts';
import { cue, type SoundEvent } from './sound.ts';

export interface UseOpenDocumentInput {
  documentsRef: RefObject<OpenDocumentsState>;
  fileInput: RefObject<HTMLInputElement | null>;
  setDocuments: Dispatch<SetStateAction<OpenDocumentsState>>;
  resetViewTransients: () => void;
  focusTab: (id: DocumentId) => void;
  showRecovery: (entries: RecoveryEntry[]) => void;
  flash: (message: string, sonido?: SoundEvent) => void;
}

/**
 * Abrir documentos: un solo camino validado (`openText` / `openLoaded`) y sus
 * entradas (selector, drop, «Nuevo»). Abrir anexa una pestaña; nunca reemplaza
 * ni guarda lo que ya estaba abierto.
 */
export function useOpenDocument({
  documentsRef,
  fileInput,
  setDocuments,
  resetViewTransients,
  focusTab,
  showRecovery,
  flash,
}: UseOpenDocumentInput) {
  /**
   * Anexa un documento ya validado y lo activa. Es el único camino de
   * apertura: input, selector, drop, ejemplos y «Nuevo» pasan por acá. Abrir no
   * reemplaza ni guarda: agrega una pestaña y deja las demás intactas.
   */
  const openText = useCallback(
    (
      text: string,
      name: string,
      handle: FileSystemFileHandle | null = null,
      options: { bindings?: Record<string, string>; mode?: DocumentMode } = {},
    ) => {
      const mode = options.mode ?? 'cade';
      const hash = drawingHash(text);
      const bindings = options.bindings
        ? writeComponentBindings(hash, options.bindings, { drawingHash: hash, sourceName: name }).bindings
        : readBindingsForDocument(name, hash).bindings;
      setDocuments(
        (docs) =>
          openDocumentTab(docs, {
            state: createEditor(text),
            name,
            mode,
            fileHandle: handle,
            sidecarHandle: null,
            bindings,
            activeSheet: 0,
            viewport: null,
            rowVisibility: null,
          }).state,
      );
      // Abrir no detiene nada: una corrida pertenece a su documento y sigue con
      // él aunque la pestaña nueva pase a estar adelante.
      resetViewTransients();
    },
    [resetViewTransients],
  );

  /**
   * Abre un archivo cargado: si es un `.mixo`, extrae el dibujo y las keys; si
   * es un `.cad`/`.cade`, sigue el camino compatible. Devuelve si abrió.
   */
  const openLoaded = useCallback(
    (text: string, name: string, handle: FileSystemFileHandle | null = null): boolean => {
      const inspection = inspectTextForOpen(text);
      if (inspection.kind === 'rejected') {
        if (inspection.reason === 'bad-keys' && inspection.drawing !== null) {
          // El documento actual NO se toca y el archivo original NO se reescribe.
          // La recuperación es una copia nueva con nombre de `.cad`.
          const drawing = inspection.drawing;
          toast('no se cargó: los atajos del proyecto no son válidos', {
            duration: 8000,
            action: {
              label: 'Recuperar dibujo como copia',
              onClick: () => {
                downloadCade(drawing, cadFileName(name));
                toast('dibujo recuperado como copia; el archivo original no se tocó');
              },
            },
          });
          void recoveryStore.list(projectIdFor(name)).then((entries) => {
            if (entries.length > 0) {
              toast(`hay ${entries.length} copia(s) recuperable(s) en este navegador`, {
                action: {
                  label: 'Ver copias',
                  onClick: () => {
                    showRecovery(entries);
                  },
                },
              });
            }
          });
        } else {
          flash('no se cargó: el proyecto no contiene un esquema CADe_SIMU', 'error');
        }
        return false;
      }
      if (inspection.kind === 'mixo-valid') {
        openText(inspection.bundle.drawing, name, handle, {
          bindings: inspection.keys.bindings,
          mode: 'mixo',
        });
        return true;
      }
      openText(text, name, handle);
      return true;
    },
    [flash, openText, showRecovery],
  );

  /**
   * El contenido es abrible si es un `.cad` o un `.mixo` con dibujo CADe. Un
   * sidecar roto llega hasta `openLoaded`, que ofrece recuperar el dibujo; un
   * archivo que ni siquiera es CADe se corta antes de preguntar por guardar.
   */
  const isValidOpenText = useCallback((text: string): boolean => canAttemptOpen(text), []);

  /** «Nuevo»: un dibujo en blanco independiente, por el mismo camino validado. */
  const newProject = useCallback(() => {
    if (!openLoaded(blankDocument(), DEFAULT_FILE_NAME)) return;
    flash('proyecto nuevo', 'proyecto nuevo');
  }, [openLoaded, flash]);

  /**
   * Abrir: con selectores se conserva el handle para poder reescribir después
   * ese mismo archivo. Sin soporte queda el input oculto de siempre.
   *
   * Abrir nunca reemplaza ni guarda: anexa una pestaña y deja las demás como
   * estaban, incluida su marca de cambios. Por eso ya no hay pregunta previa por
   * un documento sucio; la decisión vive en el cierre de esa pestaña.
   *
   * Cancelar es silencio; que el selector no se pueda abrir es otra cosa y se
   * avisa, porque si no el usuario ve que no pasa nada y no sabe por qué.
   */
  const openDocument = useCallback(async (): Promise<void> => {
    if (!hasFileSystemAccess()) {
      fileInput.current?.click();
      return;
    }
    let picked: Awaited<ReturnType<typeof pickOpenHandle>>;
    try {
      picked = await pickOpenHandle();
    } catch {
      flash('no se pudo abrir el selector de archivos', 'error');
      return;
    }
    if (!picked) return;
    // Dos selecciones de la MISMA entrada escribible no crean dos escritores:
    // se enfoca la pestaña que ya la tiene. La igualdad la prueba el navegador.
    const sameWriter = await findWriterFor(documentsRef.current, picked.handle);
    if (sameWriter !== null) {
      focusTab(sameWriter);
      toast(`«${documentById(documentsRef.current, sameWriter)?.name ?? ''}» ya está abierto`);
      return;
    }
    const { text, name } = await loadFile(picked.file);
    if (!isValidOpenText(text)) {
      flash('no se cargó: el archivo no parece un esquema CADe_SIMU', 'error');
      return;
    }
    if (!openLoaded(text, name, picked.handle)) return;
    cue('abrir archivo');
  }, [openLoaded, isValidOpenText, flash, focusTab]);

  /**
   * Drop de un archivo CADe sobre la app (S1). La extensión no importa: se
   * valida el contenido, así también entra un `.cad` renombrado.
   *
   * Abrir anexa: el documento que ya estaba abierto conserva sus cambios y su
   * marca. Descartar trabajo es una decisión del cierre de esa pestaña, no un
   * efecto colateral de abrir otro archivo.
   */
  const openDropped = useCallback(
    async (file: File): Promise<void> => {
      const { text, name } = await loadFile(file);
      if (!isValidOpenText(text)) {
        flash('no se cargó: el archivo no parece un esquema CADe_SIMU', 'error');
        return;
      }
      if (!openLoaded(text, name)) return;
      cue('abrir archivo');
      toast(`abierto ${name}`);
    },
    [flash, openLoaded, isValidOpenText],
  );

  return { openText, openLoaded, isValidOpenText, newProject, openDocument, openDropped };
}
