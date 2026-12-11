import { isProtectionCode, type SimulationResult } from '../engine/index.ts';
import type { EditorState } from '../editor/state.ts';
import { apparatusKey, type CadeRecordModel } from '../model/project.ts';
import { isChangeover, isPushable } from '../model/component-spec.ts';
import { resolveSymbol } from '../symbols/library.ts';
import type { DocumentId } from './open-documents.ts';
import type { DestinationMatch } from './save-coordinator.ts';
import type { SimulationEventTarget } from './simulation-events.ts';

/**
 * Prioridad al accionar un designador compartido por varias piezas: primero la
 * protección (el disyuntor real), después el pulsador y al final el conmutador.
 * El contacto auxiliar de una protección no se acciona por separado.
 */
export function activationRank(code: number): number {
  if (isProtectionCode(code)) return 0;
  if (isPushable(code)) return 1;
  if (isChangeover(code)) return 2;
  return 3;
}

/**
 * Rótulo verificado de un registro del dibujo, para el registro de simulación.
 * Se resuelve contra los registros del documento dueño de la corrida, no contra
 * la hoja visible.
 */
export function eventTargetIn(records: readonly CadeRecordModel[], id: string): SimulationEventTarget | null {
  const recordId = Number(id);
  if (!Number.isInteger(recordId)) return null;
  const rec = records.find((candidate) => candidate.id === recordId && candidate.kind === 'component');
  if (!rec) return null;
  return {
    recordId: rec.id,
    designator: rec.designator,
    sheet: rec.sheet,
    label: rec.designator === '' ? `Componente ${rec.id}` : rec.designator,
  };
}

/**
 * Motores energizados de un paso aceptado, contados sobre los registros que se
 * simularon: los mismos que el lienzo dibuja girando.
 *
 * Es la cuenta del zumbido (S10) y se hace sobre el dueño de la corrida —sus
 * registros comprometidos y su paso aceptado—, no sobre la hoja visible: el
 * zumbido sigue a la corrida, no a la pestaña que se mira.
 */
export function energizedMotorsOf(
  records: readonly CadeRecordModel[],
  result: SimulationResult | null,
): number {
  if (result === null) return 0;
  const loaded = new Set<number>();
  for (const id of result.loads) loaded.add(Number(id.split(':')[0]));
  let motores = 0;
  for (const rec of records) {
    if (rec.kind !== 'component') continue;
    if (!result.energized.includes(apparatusKey(rec)) && !loaded.has(rec.id)) continue;
    if (resolveSymbol(rec.code, rec.pins).group === 'motor') motores += 1;
  }
  return motores;
}

/**
 * Undo/redo devuelven el texto restaurado sin tocar `dirty`, así que una pestaña
 * guardada podía quedar limpia mostrando otro contenido. Si el texto cambió, la
 * marca vuelve.
 */
export function keepDirty(before: EditorState, after: EditorState): EditorState {
  return after.text === before.text || after.dirty ? after : { ...after, dirty: true };
}

/**
 * Olvida la revisión de la marca de corte de un documento: la clave del mapa
 * desaparece. Sin corte retenido no había marca, así que no cambia nada visible.
 */
export function withoutFaultMark(
  marks: Readonly<Record<DocumentId, string>>,
  id: DocumentId,
): Readonly<Record<DocumentId, string>> {
  if (!(id in marks)) return marks;
  const next = { ...marks };
  delete next[id];
  return next;
}

/**
 * Compara dos entradas nativas antes de escribir. Dos nombres distintos son dos
 * archivos distintos —el nombre es el de la entrada—, así que eso se prueba sin
 * comparar handles. Con el mismo nombre sólo `isSameEntry` puede decidir; si el
 * navegador no puede, el destino queda sin prueba y no se sobrescribe.
 */
export async function sameEntry(owned: FileSystemFileHandle, candidate: FileSystemFileHandle): Promise<DestinationMatch> {
  if (owned === candidate) return 'same';
  if (owned.name !== candidate.name) return 'different';
  if (typeof owned.isSameEntry !== 'function') return 'unknown';
  try {
    return (await owned.isSameEntry(candidate)) ? 'same' : 'different';
  } catch {
    return 'unknown';
  }
}

/** Cierre pedido sobre UNA pestaña, todavía sin decidir. */
export interface CloseRequest {
  readonly id: DocumentId;
  readonly name: string;
  /**
   * `choose`: Guardar / Descartar / Cancelar. `unconfirmed`: el navegador sólo
   * inició una descarga y hace falta un «sí» explícito antes de perder la copia
   * en memoria.
   */
  readonly step: 'choose' | 'unconfirmed';
  /** Revisión que se le mostró al usuario al pedir la confirmación. */
  readonly revision: number;
}
