/**
 * Controles fijados: panel del borde del área de trabajo.
 *
 * Es una vista: recibe los fijados ya resueltos contra el dibujo actual y sólo
 * los dibuja. La lista es de `App`, no del panel ni del almacenamiento, y la
 * acción vuelve a pasar por `activateRecord`, así que este panel acciona
 * exactamente lo mismo que el lienzo y el atajo del componente.
 *
 * Tres decisiones que no negocia:
 *
 * - Los botones son `<button>` nativos. Espacio y Enter producen un clic y nada
 *   más: la tecla se corta acá para que no llegue al atajo global ni al del
 *   componente, que accionarían por segunda vez.
 * - Sin corrida no se acciona: fijar no es accionar, y el botón queda
 *   deshabilitado con el motivo en palabras.
 * - El estado eléctrico nunca se lee sólo por color: cada fila dice
 *   «accionado», «en reposo» o «posición 1/2».
 */
import type { JSX } from 'react';
import { PinOffIcon, XIcon } from 'lucide-react';

import type { PinnedControl, PinnedControlItem } from './pinned-controls.ts';

type Props = {
  items: PinnedControlItem[];
  running: boolean;
  onClose: () => void;
  onUse: (pin: PinnedControl) => void;
  onUnpin: (pin: PinnedControl) => void;
};

/**
 * La tecla de activación del botón enfocado es del botón: se corta la
 * propagación para que el atajo global (espacio) y el atajo del componente
 * (que también puede ser Enter) no accionen por segunda vez. El clic nativo
 * sigue saliendo igual.
 */
export function cortarTeclaDeAccion(event: { key: string; stopPropagation: () => void }): void {
  if (event.key === ' ' || event.key === 'Spacebar' || event.key === 'Enter') {
    event.stopPropagation();
  }
}

function Fila({
  item,
  onUse,
  onUnpin,
}: {
  item: PinnedControlItem;
  onUse: (pin: PinnedControl) => void;
  onUnpin: (pin: PinnedControl) => void;
}): JSX.Element {
  const detalle = item.reason ?? item.state;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-t border-border/60 px-3 py-1 first:border-t-0">
      <span className="min-w-0">
        <span className="block truncate text-[12.8px] text-foreground" title={item.label}>
          {item.label}
        </span>
        <span
          className={
            item.reason === null
              ? 'block font-mono text-[11px] tabular-nums text-muted-foreground'
              : 'block text-[11px] text-muted-foreground/80'
          }
        >
          {detalle}
        </span>
      </span>
      {item.reason === null ? (
        <button
          type="button"
          disabled={!item.usable}
          onClick={() => onUse(item.pin)}
          onKeyDown={cortarTeclaDeAccion}
          aria-label={`Accionar ${item.label}`}
          title={item.usable ? `Accionar ${item.label}` : 'Detené o iniciá la simulación para accionar'}
          className="rounded-sm border border-border px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
        >
          Accionar
        </button>
      ) : (
        <span className="text-[11px] text-muted-foreground/60" aria-hidden="true">
          sin acción
        </span>
      )}
      <button
        type="button"
        onClick={() => onUnpin(item.pin)}
        onKeyDown={cortarTeclaDeAccion}
        aria-label={`Soltar ${item.label}`}
        title={`Soltar ${item.label}`}
        className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <PinOffIcon className="size-3.5" aria-hidden="true" />
      </button>
    </li>
  );
}

export function VirtualControlsPanel({ items, running, onClose, onUse, onUnpin }: Props): JSX.Element {
  return (
    <section
      aria-label="Controles fijados"
      className="flex max-h-[28vh] shrink-0 flex-col border-t border-border bg-card text-foreground shadow-chrome-up"
    >
      <header className="flex h-7 shrink-0 items-center gap-2 border-b border-border px-3">
        <h2 className="text-[10px] font-semibold tracking-[0.5px] text-muted-foreground uppercase">
          Controles fijados
        </h2>
        <span className="font-mono text-[10px] tabular-nums text-muted-foreground/70">
          {items.length}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar controles fijados"
          className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <XIcon className="size-3.5" aria-hidden="true" />
        </button>
      </header>

      {items.length === 0 ? (
        <p className="px-3 py-4 text-[12.8px] text-muted-foreground">
          Sin controles fijados. Elegí un pulsador, un interruptor o un selector en el esquema y
          fijalo desde Propiedades para accionarlo desde acá, sin volver a buscarlo. Los fijados se
          vacían cuando el dibujo cambia.
        </p>
      ) : (
        <>
          {!running && (
            <p className="px-3 pt-2 text-[11.5px] text-muted-foreground">
              Iniciá la simulación para accionar los controles fijados.
            </p>
          )}
          <ol className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-label="Controles">
            {items.map((item) => (
              <Fila key={`${item.pin.recordId}-${item.pin.code}`} item={item} onUse={onUse} onUnpin={onUnpin} />
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
