import { useEffect, useRef } from 'react';
import { NO_RECORDS } from './app-constants.ts';
import { eventTargetIn } from './app-helpers.ts';
import type { DocumentRun } from './document-simulation.ts';
import type { DocumentId, OpenDocument } from './open-documents.ts';
import { cue } from './sound.ts';
import { observeSample } from './simulation-events.ts';

/** Paso ya aceptado de la corrida que se muestra: lo que oyen y registran los efectos. */
export interface RunFrame {
  readonly documentId: DocumentRun['documentId'];
  readonly token: DocumentRun['token'];
  readonly records: DocumentRun['records'];
  readonly state: NonNullable<DocumentRun['accepted']>;
  readonly tripped: DocumentRun['tripped'];
  readonly fault: DocumentRun['fault'];
}

type UpdateDoc = (id: DocumentId | null, update: (doc: OpenDocument) => OpenDocument) => void;

/**
 * Efectos de un paso ya aceptado: los cues de audio y el registro de simulación.
 * Ninguno vuelve a llamar al solver ni lee el DOM.
 */
export function useRunFrameFeedback(runFrame: RunFrame | null, updateDoc: UpdateDoc): void {
  /**
   * Último frame que sonó (S5). La simulación se recalcula cada 100 ms aunque
   * nada cambie, así que los cues de simulación salen de comparar contra este
   * ref —bobinas que se energizan o se desenergizan, protecciones que
   * disparan— y nunca de un re-render (S4).
   */
  const audioFrame = useRef<{ energized: ReadonlySet<string>; tripped: ReadonlySet<number> }>({
    energized: new Set<string>(),
    tripped: new Set<number>(),
  });

  /**
   * Estado retenido del paso anterior: se avanza en un efecto, no durante el
   * render, para que un doble render (StrictMode) no lo adelante dos pasos.
   * El solver igual lee el paso ANTERIOR: el efecto se aplica después del commit
   * y React vacía los efectos pendientes antes del próximo render, así que la
   * secuencia de conjuntos energizados es la misma que antes.
   *
   * El reinicio también vive acá (sin paso cuando se detiene): así el último
   * efecto del último commit es siempre el que deja el valor, y un efecto
   * pendiente del tick anterior no puede reponer el estado de una corrida vieja.
   */
  useEffect(() => {
    const energized: ReadonlySet<string> = runFrame
      ? new Set<string>(runFrame.state.energized)
      : new Set<string>();
    const tripped: ReadonlySet<number> = new Set<number>(runFrame?.tripped ?? NO_RECORDS);
    const previous = audioFrame.current;
    audioFrame.current = { energized, tripped };
    // Detener la simulación no es un flanco: sin paso no hay nada que sonar.
    if (!runFrame) return;
    for (const part of energized) {
      if (!previous.energized.has(part)) cue('bobina energizada');
    }
    for (const part of previous.energized) {
      if (!energized.has(part)) cue('bobina desenergizada');
    }
    for (const id of tripped) {
      if (!previous.tripped.has(id)) cue('protección disparada');
    }
  }, [runFrame]);

  /**
   * Registro de simulación: observa el paso **ya aceptado** y las protecciones
   * disparadas, sin volver a llamar al solver ni leer el DOM. Sólo anota
   * cambios de la muestra: un frame repetido no inventa flancos. Se escribe en
   * el registro del DUEÑO, así el de A no aparece en B ni al revés.
   */
  useEffect(() => {
    if (!runFrame) return;
    const ownerId = runFrame.documentId;
    const records = runFrame.records;
    const now = performance.now();
    updateDoc(ownerId, (doc) => {
      const log = observeSample(
        doc.eventLog,
        {
          energized: runFrame.state.energized,
          tripped: runFrame.tripped.map(String),
          fault: runFrame.fault ? { detail: 'Falla eléctrica detectada' } : null,
        },
        now,
        (id) => eventTargetIn(records, id),
      );
      return log === doc.eventLog ? doc : { ...doc, eventLog: log };
    });
  }, [runFrame, updateDoc]);
}
