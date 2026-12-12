import { useCallback } from 'react';
import type { EditorState } from '../editor/state.ts';
import {
  downloadSidecar,
  drawingHash,
  parseSidecar,
  serializeSidecar,
  sidecarFileName,
  writeComponentBindings,
  type ComponentShortcuts,
} from './component-shortcuts.ts';
import { hasFileSystemAccess, pickSidecarHandle, writeHandle } from './files.ts';
import type { DocumentId } from './open-documents.ts';
import { mayOverwrite, type DestinationOwnership } from './save-coordinator.ts';
import type { SoundEvent } from './sound.ts';

export interface UseSidecarInput {
  state: EditorState | null;
  fileName: string;
  componentShortcuts: ComponentShortcuts;
  setComponentShortcuts: (
    next: ComponentShortcuts | ((prev: ComponentShortcuts) => ComponentShortcuts),
  ) => void;
  flash: (message: string, sonido?: SoundEvent) => void;
  ownershipOfDestination: (ownerId: DocumentId, destination: FileSystemFileHandle) => Promise<DestinationOwnership>;
}

/**
 * Atajos de componentes en su archivo aparte (sidecar): escribirlo junto al
 * `.cad`, exportarlo e importarlo. Nada de esto toca el dibujo.
 */
export function useSidecar({
  state,
  fileName,
  componentShortcuts,
  setComponentShortcuts,
  flash,
  ownershipOfDestination,
}: UseSidecarInput) {
  /**
   * Escribe el sidecar de atajos junto al destino. La primera vez pide el
   * handle; después reescribe el mismo. Sin selectores, lo descarga.
   *
   * Devuelve el handle que el destino deja reutilizable, o `null` si no hay uno.
   * Adoptarlo es tarea de la finalización, la única que sabe si esta escritura
   * sigue siendo la vigente del documento capturado.
   */
  const writeSidecar = useCallback(
    async (
      ownerId: DocumentId,
      text: string,
      sidecar: FileSystemFileHandle | null,
      cadName: string,
      bindings: Readonly<Record<string, string>>,
    ): Promise<FileSystemFileHandle | null> => {
      const hasBindings = Object.keys(bindings).length > 0;
      if (!hasBindings && sidecar === null) return null;
      const hash = drawingHash(text);
      const metadata: ComponentShortcuts = { version: 2, drawingHash: hash, sourceName: cadName, bindings };
      writeComponentBindings(hash, bindings, { drawingHash: hash, sourceName: cadName });
      if (!hasFileSystemAccess()) {
        if (hasBindings) downloadSidecar(cadName, metadata);
        return sidecar;
      }
      let handle = sidecar;
      if (handle === null) {
        try {
          handle = await pickSidecarHandle(sidecarFileName(cadName));
        } catch {
          flash('el .cad se guardó sin los atajos: no se pudo abrir el selector del sidecar', 'error');
          return null;
        }
        if (handle === null) {
          flash('el .cad se guardó sin el archivo de atajos', 'error');
          return null;
        }
      }
      // Los atajos de otra pestaña no se pisan: el destino tiene que estar libre
      // o ser el del propio documento, y sin prueba tampoco se escribe.
      const ownership = await ownershipOfDestination(ownerId, handle);
      if (!mayOverwrite(ownership)) {
        flash(
          ownership === 'other'
            ? `el .cad se guardó sin los atajos: «${handle.name}» pertenece a otro documento abierto`
            : `el .cad se guardó sin los atajos: no se pudo comprobar que «${handle.name}» no sea de otra pestaña`,
          'error',
        );
        return sidecar;
      }
      try {
        await writeHandle(handle, serializeSidecar(metadata));
        return handle;
      } catch {
        flash('el .cad se guardó pero falló la escritura de los atajos', 'error');
        return sidecar;
      }
    },
    [flash, ownershipOfDestination],
  );

  const exportComponentShortcuts = useCallback((): void => {
    const bindings = componentShortcuts.bindings;
    if (Object.keys(bindings).length === 0) {
      flash('no hay atajos para exportar');
      return;
    }
    const hash = state ? drawingHash(state.text) : '';
    downloadSidecar(fileName, { version: 2, drawingHash: hash, sourceName: fileName, bindings });
  }, [componentShortcuts, state, fileName, flash]);

  const importSidecarFile = useCallback(
    async (file: File): Promise<void> => {
      const parsed = parseSidecar(await file.text());
      if (!parsed) {
        flash('el archivo de atajos no es válido', 'error');
        return;
      }
      const hash = state ? drawingHash(state.text) : '';
      if (parsed.drawingHash && hash !== parsed.drawingHash) {
        flash('los atajos son de otro dibujo; revisalos', 'error');
      }
      setComponentShortcuts(writeComponentBindings(hash, parsed.bindings, { drawingHash: hash, sourceName: fileName }));
      flash(`${Object.keys(parsed.bindings).length} atajos importados`, 'abrir archivo');
    },
    [state, fileName, flash],
  );

  const importComponentShortcuts = useCallback((): void => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) void importSidecarFile(file);
    };
    input.click();
  }, [importSidecarFile]);

  return { writeSidecar, exportComponentShortcuts, importComponentShortcuts };
}
