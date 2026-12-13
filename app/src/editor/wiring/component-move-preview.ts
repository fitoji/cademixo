/**
 * Cálculo geométrico del gesto de mover, fuera de React.
 *
 * El lienzo dibuja el preview desde acá y App confirma la edición con
 * `applyDragResult`: este módulo no muta el documento, no valida la edición
 * final y no conoce la UI ni los ajustes. Dos etapas, como los memos del
 * Canvas: el contexto depende del documento, la selección, los bornes, la red
 * y el modo; la proyección depende además del desplazamiento del puntero.
 *
 * Los gestos de tramo y vértice no pasan por acá: conservan su preview en el
 * lienzo hasta caracterizar su respaldo por documento.
 */
import type { CadeRecordModel } from '../../model/project.ts';
import type { Point } from '../pins.ts';
import type { Network } from '../network.ts';
import { moveDelta, type MoveDelta } from '../state.ts';
import {
  cablePlanToDelta,
  planCableMove,
  prepareCableMove,
  routerOf,
  type CableHandling,
  type CableMoveContext,
  type CableMovePlan,
} from './cable-move.ts';

/** Rechazo del router, con la misma forma que ya devuelve `planCableMove`. */
export type MoveRejection = Extract<CableMovePlan, { ok: false }>;

/** Resultado del preview: reposo, delta aceptado o rechazo con su motivo. */
export type ComponentMovePreview =
  | { kind: 'idle' }
  | { kind: 'accepted'; delta: MoveDelta }
  | ({ kind: 'rejected' } & MoveRejection);

export interface ComponentMoveContext {
  mode: CableHandling;
  records: readonly CadeRecordModel[];
  pins: Map<number, Point[]>;
  selection: ReadonlySet<number>;
  /** Contexto del router; `null` en el modo `actual`, que no lo necesita. */
  cable: CableMoveContext | null;
}

/**
 * Etapa estable del gesto: se prepara una vez al empezar el arrastre y se
 * reutiliza mientras sólo cambie el desplazamiento. En ortogonal arma el
 * contexto del router con la misma preparación que usa el lienzo (`groups:
 * false`): no reconstruye la red ni vuelve a preparar el trazado por evento.
 */
export function prepareComponentMovePreview(
  records: readonly CadeRecordModel[],
  selection: ReadonlySet<number>,
  pins: Map<number, Point[]>,
  network: Network,
  mode: CableHandling,
): ComponentMoveContext {
  return {
    mode,
    records,
    pins,
    selection,
    cable:
      mode !== 'actual'
        ? prepareCableMove(records, selection, pins, network, { groups: false, router: routerOf(mode) })
        : null,
  };
}

/**
 * Proyección por evento: mismo criterio que el commit, sin tocar el documento.
 * Un rechazo se informa como rechazo, nunca como un desplazamiento nulo.
 */
export function projectComponentMovePreview(
  context: ComponentMoveContext,
  motion: { dx: number; dy: number } | null,
): ComponentMovePreview {
  if (motion === null) return { kind: 'idle' };

  if (context.mode === 'actual') {
    return {
      kind: 'accepted',
      delta: moveDelta(context.records, context.pins, context.selection, motion.dx, motion.dy),
    };
  }

  if (context.cable === null) return { kind: 'idle' };

  const plan = planCableMove(context.cable, motion.dx, motion.dy, { validate: false });
  return plan.ok
    ? { kind: 'accepted', delta: cablePlanToDelta(plan.proposal) }
    : { kind: 'rejected', ...plan };
}
