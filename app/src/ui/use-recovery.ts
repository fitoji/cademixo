import { useCallback, useState } from 'react';
import { recoveryStore } from './app-constants.ts';
import { projectIdFor, type RecoveryEntry } from './recovery-store.ts';
import { downloadBytes } from './samples.ts';
import type { SoundEvent } from './sound.ts';

/**
 * Copias buenas conservadas en el navegador, independientes del archivo actual.
 * Nada de lo que hace este hook modifica el archivo del documento.
 */
export function useRecovery(
  fileNameRef: { readonly current: string },
  flash: (message: string, sonido?: SoundEvent) => void,
) {
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryEntries, setRecoveryEntries] = useState<RecoveryEntry[]>([]);

  /** Abre el inventario de copias; nunca modifica el archivo del documento. */
  const openRecovery = useCallback(async (): Promise<void> => {
    setRecoveryEntries(await recoveryStore.list(projectIdFor(fileNameRef.current)));
    setRecoveryOpen(true);
  }, [fileNameRef]);

  /** Abre el inventario con entradas ya leídas (aviso tras un rechazo al abrir). */
  const showRecovery = useCallback((entries: RecoveryEntry[]): void => {
    setRecoveryEntries(entries);
    setRecoveryOpen(true);
  }, []);

  const closeRecovery = useCallback((): void => setRecoveryOpen(false), []);

  const downloadRecovery = useCallback(
    (entry: RecoveryEntry): void => {
      // La copia conserva su extensión: si es un `.mixo`, sus bytes incluyen
      // dibujo, atajos y manifiesto; renombrarla a `.cad` los perdería al
      // volver a guardar.
      const name = entry.name;
      downloadBytes(entry.bytes, name);
      flash(`descarga iniciada: ${name}; el archivo original no se reparó`);
    },
    [flash],
  );

  const deleteRecovery = useCallback(
    async (entry: RecoveryEntry): Promise<void> => {
      await recoveryStore.delete({ projectId: entry.projectId, revisionId: entry.revisionId });
      setRecoveryEntries(await recoveryStore.list(projectIdFor(fileNameRef.current)));
    },
    [fileNameRef],
  );

  return {
    recoveryOpen,
    recoveryEntries,
    openRecovery,
    showRecovery,
    closeRecovery,
    downloadRecovery,
    deleteRecovery,
  };
}
