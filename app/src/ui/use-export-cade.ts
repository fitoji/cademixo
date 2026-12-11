import { useCallback } from 'react';
import type { EditorState } from '../editor/state.ts';
import { roundTrips } from '../model/project.ts';
import { hasFileSystemAccess, pickSaveHandle, suggestedSaveName, writeHandle } from './files.ts';
import { downloadCade } from './samples.ts';
import type { SoundEvent } from './sound.ts';

/** Copia limpia para CADe, sin cambiar el archivo ni el modo actual. */
export function useExportToCade(
  state: EditorState | null,
  fileName: string,
  flash: (message: string, sonido?: SoundEvent) => void,
): () => Promise<void> {
  return useCallback(async (): Promise<void> => {
    if (!state) return;
    if (!roundTrips(state.text)) {
      flash('no se exportó: el documento no re-parsea igual', 'error');
      return;
    }
    const name = suggestedSaveName(fileName, false);
    if (!hasFileSystemAccess()) {
      downloadCade(state.text, name);
      flash(`exportado ${name}`, 'guardar como');
      return;
    }
    let picked: FileSystemFileHandle | null;
    try {
      picked = await pickSaveHandle(name, false);
    } catch {
      flash('no se exportó: no se pudo abrir el selector de destino', 'error');
      return;
    }
    if (!picked) return;
    try {
      await writeHandle(picked, state.text);
      flash(`exportado ${picked.name}`, 'guardar como');
    } catch {
      flash('no se exportó: no se pudo escribir el archivo', 'error');
    }
  }, [state, fileName, flash]);
}
