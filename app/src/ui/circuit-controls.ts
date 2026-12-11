/**
 * Detección de los mandos del circuito de mando en una hoja del dibujo.
 *
 * No hay lista persistida: la identidad y el orden salen de los registros
 * comprometidos. Los códigos deciden qué es mando y qué es lámpara, con los
 * mismos predicados que usa el Inspector; por eso un fijado que dejó de ser
 * accionable desaparece en cuanto cambia el dibujo.
 */
import { isChangeover, isLamp, isPushable } from '../model/component-spec.ts';
import type { CadeRecordModel } from '../model/project.ts';

export type CircuitControls = {
  /** Pulsadores, interruptores mantenidos, selectores y conmutadores sueltos. */
  buttons: CadeRecordModel[];
  /** Lámparas de mando y de señalización: son sólo indicación, no se accionan. */
  lamps: CadeRecordModel[];
};

export function detectCircuitControls(
  records: readonly CadeRecordModel[],
  sheet: number,
): CircuitControls {
  const buttons: CadeRecordModel[] = [];
  const lamps: CadeRecordModel[] = [];
  for (const rec of records) {
    if (rec.kind !== 'component' || rec.sheet !== sheet) continue;
    if (isLamp(rec.code)) lamps.push(rec);
    else if (isPushable(rec.code) || isChangeover(rec.code)) buttons.push(rec);
  }
  const byId = (a: CadeRecordModel, b: CadeRecordModel) => a.id - b.id;
  buttons.sort(byId);
  lamps.sort(byId);
  return { buttons, lamps };
}

/**
 * La lámpara de un mando refleja el estado observado, nunca una suposición:
 * accionado (pulsador o interruptor mantenido) o una posición de conmutador.
 * El texto de estado sigue siendo la señal accesible; la luz es redundante.
 */
export function controlLampOn(state: string): boolean {
  return state === 'accionado' || state.startsWith('posición ');
}
