import { useCallback } from 'react';
import { isMixoFileName } from '../format/filename.ts';
import { buildVerifiedDocumentBytes } from '../format/mixo-revision.ts';
import { recoveryStore } from './app-constants.ts';
import { drawingHash, serializeSidecar, writeComponentBindings } from './component-shortcuts.ts';
import type { DocumentId } from './open-documents.ts';
import { publishRevision } from './save-adapter.ts';
import {
  mayOverwrite,
  type DestinationOwnership,
  type SaveSnapshot,
  type SaveWritten,
} from './save-coordinator.ts';
import type { SoundEvent } from './sound.ts';

export interface UseWriteDocumentInput {
  flash: (message: string, sonido?: SoundEvent) => void;
  ownershipOfDestination: (ownerId: DocumentId, destination: FileSystemFileHandle) => Promise<DestinationOwnership>;
  writeSidecar: (
    ownerId: DocumentId,
    text: string,
    sidecar: FileSystemFileHandle | null,
    cadName: string,
    bindings: Readonly<Record<string, string>>,
  ) => Promise<FileSystemFileHandle | null>;
}

export function useWriteDocument({ flash, ownershipOfDestination, writeSidecar }: UseWriteDocumentInput) {
  /**
   * Escribe la revisión capturada en el destino capturado. Devuelve el desenlace
   * y la identidad del sidecar que ese destino aporta; adoptar handle, nombre y
   * marca de limpio es tarea de la finalización, que es la única que sabe si la
   * captura sigue vigente.
   *
   * Antes de tocar el archivo se comprueba que el destino no pertenezca a otra
   * pestaña abierta: pisar el archivo de otro documento perdería datos que el
   * usuario no eligió perder. Se escriben los MISMOS bytes que se verificaron; no
   * se vuelve a serializar después de la comprobación.
   */
  const writeDocument = useCallback(
    async (
      capture: SaveSnapshot,
      destination: FileSystemFileHandle,
      sidecar: FileSystemFileHandle | null,
    ): Promise<SaveWritten> => {
      const ownership = await ownershipOfDestination(capture.documentId, destination);
      if (!mayOverwrite(ownership)) {
        flash(
          ownership === 'other'
            ? `no se guardó: «${destination.name}» pertenece a otro documento abierto`
            : `no se guardó: no se pudo comprobar que «${destination.name}» no pertenezca a otro documento abierto`,
          'error',
        );
        return { outcome: 'failed', sidecarHandle: null };
      }
      // Los atajos son los capturados al empezar, aunque la pestaña visible haya
      // cambiado o el editor haya seguido trabajando.
      const native = isMixoFileName(destination.name);
      const hash = drawingHash(capture.text);
      const bindings = capture.bindings;
      const payload = buildVerifiedDocumentBytes({
        drawing: capture.text,
        native,
        ...(native
          ? {
              keys: serializeSidecar({ version: 2, drawingHash: hash, sourceName: destination.name, bindings }),
              manifest: { format: 'cademixo' as const, version: 1 as const, sourceName: destination.name },
            }
          : {}),
      });
      if (payload === null) {
        flash('no se guardó: la revisión no coincide con los bytes a escribir', 'error');
        return { outcome: 'failed', sidecarHandle: null };
      }
      // El adaptador conserva primero la generación previa, escribe y espera
      // el cierre, y confirma por relectura antes de rotar las copias.
      const published = await publishRevision({ handle: destination, bytes: payload.bytes, store: recoveryStore });
      if (!published.ok) {
        const advice =
          published.reason === 'preserve-failed'
            ? ' no se tocó el archivo; probá Guardar como…'
            : '';
        flash(`no se guardó: ${published.detail}.${advice}`, 'error');
        return { outcome: 'failed', sidecarHandle: null };
      }
      writeComponentBindings(hash, bindings, { drawingHash: hash, sourceName: destination.name });
      // Todo vive adentro del `.mixo`: el sidecar hermano deja de tener sentido.
      const written = native
        ? null
        : await writeSidecar(capture.documentId, capture.text, sidecar, destination.name, bindings);
      return { outcome: 'confirmed', sidecarHandle: written };
    },
    [flash, ownershipOfDestination, writeSidecar],
  );

  return writeDocument;
}
