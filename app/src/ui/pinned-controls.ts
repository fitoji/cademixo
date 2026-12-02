/**
 * Controles fijados: identidad, guardia y rótulos de los mandos del borde.
 *
 * Un control fijado es un **aparato del dibujo comprometido**, no una copia: se
 * guarda su identidad (registro, código y designador literal) y cada vez que se
 * dibuja o se acciona se vuelve a resolver contra los registros comprometidos.
 * La misma guardia decide si se puede fijar y si se puede accionar, así que un
 * control que dejó de ser elegible tampoco se acciona desde el panel.
 *
 * La vida del fijado es deliberadamente corta: vale para este documento abierto
 * y esta revisión del dibujo. Un id de registro se renumera al guardar en CADe y
 * un designador puede repetirse en hojas distintas, así que en vez de adivinar
 * se vacía la lista cuando el texto comprometido cambia (`App`).
 *
 * Sólo se fija lo que ya existe: pulsadores e interruptores mantenidos
 * (`isPushable`) y selectores sueltos (`isChangeover`). Quedan afuera las
 * protecciones —se accionan en el esquema, que es donde se ve el corte— y los
 * contactos auxiliares de una protección (`linkedProtection`), que siguen al
 * aparato y no se accionan por separado.
 */
import { isChangeover, isPushable } from '../model/component-spec.ts';
import type { CadeRecordModel } from '../model/project.ts';
import { isProtectionCode, linkedProtection } from '../engine/index.ts';

/** Identidad de un control fijado: registro, código y designador literal. */
export type PinnedControl = {
  recordId: number;
  code: number;
  designator: string;
};

/**
 * Motivo por el que un control no se puede fijar o no se puede resolver contra
 * el dibujo actual. El texto de la UI sale de `PIN_REJECTION_TEXT`.
 */
export type PinRejection =
  | 'no-componente'
  | 'sin-designador'
  | 'proteccion'
  | 'auxiliar-ligado'
  | 'sin-accion'
  | 'sin-registro'
  | 'ambiguo';

export type PinResolution = { ok: true; record: CadeRecordModel } | { ok: false; reason: PinRejection };

/** Una fila del panel: el fijado ya resuelto contra el dibujo actual. */
export type PinnedControlItem = {
  pin: PinnedControl;
  label: string;
  /** Estado observado en la corrida vigente, siempre con palabra. */
  state: string;
  /** Se puede accionar ahora: resuelto, elegible y con la corrida activa. */
  usable: boolean;
  /** Por qué no se puede accionar, cuando no se puede. */
  reason: string | null;
};

/** Texto de cada rechazo, en el idioma del taller. */
export const PIN_REJECTION_TEXT: Record<PinRejection, string> = {
  'no-componente': 'no es un componente del dibujo',
  'sin-designador': 'no tiene designador: no hay identidad estable para fijarlo',
  proteccion: 'es una protección: se acciona en el esquema',
  'auxiliar-ligado': 'es el contacto auxiliar de una protección: sigue al aparato',
  'sin-accion': 'no es un control accionable',
  'sin-registro': 'ya no está en el dibujo',
  ambiguo: 'hay más de un registro con esa identidad',
};

/** Identidad fijable de un registro. */
export function pinOf(rec: CadeRecordModel): PinnedControl {
  return { recordId: rec.id, code: rec.code, designator: rec.designator };
}

/** ¿Los dos fijados son el mismo aparato? */
export function sameControl(a: PinnedControl, b: PinnedControl): boolean {
  return a.recordId === b.recordId && a.code === b.code && a.designator === b.designator;
}

/**
 * ¿Se puede fijar `rec` en este dibujo? `null` cuando sí.
 *
 * El orden importa para el mensaje: primero se dice que no es un componente, y
 * recién después por qué un componente no sirve como mando del borde.
 */
export function pinRejection(
  records: readonly CadeRecordModel[],
  rec: CadeRecordModel,
): PinRejection | null {
  if (rec.kind !== 'component') return 'no-componente';
  // Sin designador no hay identidad: el id se renumera al guardar en CADe.
  if (rec.designator === '') return 'sin-designador';
  if (isProtectionCode(rec.code)) return 'proteccion';
  if (!isPushable(rec.code) && !isChangeover(rec.code)) return 'sin-accion';
  // El contacto auxiliar de una protección sigue al aparato (CADe los acciona
  // juntos): se acciona la protección, no su auxiliar.
  if (linkedProtection([...records], rec)) return 'auxiliar-ligado';
  return null;
}

/**
 * Resuelve el fijado contra los registros comprometidos. Exige **exactamente
 * un** registro con la identidad guardada: ni cero (el aparato ya no está) ni
 * dos (una identidad duplicada no se retargetea en silencio). El registro
 * encontrado vuelve a pasar la guardia, así que un cambio del dibujo que lo
 * dejó inelegible se ve en el panel antes de accionar nada.
 */
export function resolvePinned(
  records: readonly CadeRecordModel[],
  pin: PinnedControl,
): PinResolution {
  const found = records.filter((rec) => rec.kind === 'component' && rec.id === pin.recordId);
  if (found.length === 0) return { ok: false, reason: 'sin-registro' };
  if (found.length > 1) return { ok: false, reason: 'ambiguo' };
  const rec = found[0]!;
  // Mismo id con otro código o designador es otro aparato: el id se reusó.
  if (rec.code !== pin.code || rec.designator !== pin.designator) {
    return { ok: false, reason: 'sin-registro' };
  }
  const rejection = pinRejection(records, rec);
  return rejection === null ? { ok: true, record: rec } : { ok: false, reason: rejection };
}

/**
 * Rótulo del control en el panel: el designador, y cuando se repite en el
 * dibujo se agrega hoja y registro. Dos «-S» de hojas distintas se accionan
 * distinto, así que la etiqueta también tiene que distinguirlos.
 */
export function pinnedLabel(records: readonly CadeRecordModel[], rec: CadeRecordModel): string {
  if (rec.designator === '') return `Componente ${rec.id}`;
  const repetido = records.some(
    (other) =>
      other.kind === 'component' && other.id !== rec.id && other.designator === rec.designator,
  );
  return repetido ? `${rec.designator} · hoja ${rec.sheet + 1} · registro ${rec.id}` : rec.designator;
}

/**
 * Estado observado del control, siempre con palabra además del color.
 *
 * Se lee de la entrada de simulación vigente —los pulsadores accionados y la
 * posición de cada conmutador—, no del DOM ni del estado visual del lienzo.
 */
export function controlStateText(
  rec: CadeRecordModel,
  ctx: {
    running: boolean;
    pressed: ReadonlySet<number>;
    positions: Readonly<Record<string, number>>;
  },
): string {
  if (!ctx.running) return 'sin corrida';
  if (isChangeover(rec.code)) {
    return (ctx.positions[String(rec.id)] ?? 0) === 0 ? 'posición 1' : 'posición 2';
  }
  if (isPushable(rec.code)) return ctx.pressed.has(rec.id) ? 'accionado' : 'en reposo';
  return 'sin acción';
}
