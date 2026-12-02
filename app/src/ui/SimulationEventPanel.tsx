/**
 * Registro de simulación: panel del borde del área de trabajo.
 *
 * Es una vista, no un dueño del estado: recibe el registro que `App` observó y
 * sólo lo dibuja. Cerrarlo apaga la preferencia de visibilidad por el mismo
 * setter que la casilla del menú Ver; no detiene la corrida ni descarta filas.
 *
 * De taller, no de demo: se lee de arriba abajo, con la secuencia y el reloj en
 * mono tabular, y cada fila con rótulo verificado ofrece «Ir» para volver al
 * aparato en su hoja. Sin región viva que anuncie cada evento: el registro no
 * interrumpe la lectura del esquema.
 */
import type { JSX } from 'react';
import { XIcon } from 'lucide-react';

import {
  MAX_EVENTS,
  type SimulationEvent,
  type SimulationEventKind,
  type SimulationEventLog,
  type SimulationEventTarget,
} from './simulation-events.ts';

type Props = {
  log: SimulationEventLog;
  /** El dibujo cambió desde la corrida: el texto queda, las acciones no. */
  canLocate: boolean;
  onClose: () => void;
  onLocate: (target: SimulationEventTarget) => void;
};

const ROTULO: Record<SimulationEventKind, string> = {
  inicio: 'Inicio',
  energizado: 'Energizado',
  desenergizado: 'Desenergizado',
  proteccion: 'Protección',
  falla: 'Falla',
  fin: 'Fin',
};

/** El color acompaña, nunca informa solo: la palabra está siempre. */
const TONO: Record<SimulationEventKind, string> = {
  inicio: 'text-muted-foreground',
  energizado: 'text-wire',
  desenergizado: 'text-muted-foreground',
  proteccion: 'text-warn',
  falla: 'text-destructive',
  fin: 'text-muted-foreground',
};

function segundos(ms: number): string {
  return `${(ms / 1000).toFixed(2)} s`;
}

function Fila({
  event,
  canLocate,
  onLocate,
}: {
  event: SimulationEvent;
  canLocate: boolean;
  onLocate: (target: SimulationEventTarget) => void;
}): JSX.Element {
  const target = event.target;
  const destino = target ? `${target.label}, hoja ${target.sheet + 1}` : null;
  return (
    <li className="grid grid-cols-[2.5rem_4.5rem_6.5rem_minmax(0,1fr)_auto] items-center gap-2 border-t border-border/60 px-3 py-1 first:border-t-0">
      <span className="text-right font-mono text-[11px] tabular-nums text-muted-foreground/70">
        {event.seq}
      </span>
      <span className="text-right font-mono text-[11px] tabular-nums text-muted-foreground">
        {segundos(event.ms)}
      </span>
      <span className={`text-[10px] font-semibold uppercase tracking-[0.5px] ${TONO[event.kind]}`}>
        {ROTULO[event.kind]}
      </span>
      <span className="truncate text-[12.8px] text-foreground" title={event.detail}>
        {event.detail}
        {target && (
          <span className="ml-1.5 text-[11px] text-muted-foreground">
            · hoja {target.sheet + 1}
          </span>
        )}
      </span>
      {target && canLocate ? (
        <button
          type="button"
          className="rounded-sm px-1.5 py-0.5 text-[11px] font-medium text-primary-foreground underline-offset-2 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          onClick={() => onLocate(target)}
          aria-label={`Ir a ${destino}`}
        >
          Ir
        </button>
      ) : (
        <span className="text-[11px] text-muted-foreground/60" aria-hidden="true">
          {target ? 'sin acción' : ''}
        </span>
      )}
    </li>
  );
}

export function SimulationEventPanel({ log, canLocate, onClose, onLocate }: Props): JSX.Element {
  const vacio = log.events.length === 0;
  return (
    <section
      aria-label="Registro de simulación"
      className="flex max-h-[38vh] shrink-0 flex-col border-t border-border bg-card text-foreground shadow-chrome-up"
    >
      <header className="flex h-7 shrink-0 items-center gap-2 border-b border-border px-3">
        <h2 className="text-[10px] font-semibold tracking-[0.5px] text-muted-foreground uppercase">
          Registro de simulación
        </h2>
        {log.omitted > 0 && (
          <span className="font-mono text-[10px] tabular-nums text-muted-foreground/70">
            {log.omitted} evento{log.omitted === 1 ? '' : 's'} anterior
            {log.omitted === 1 ? '' : 'es'} omitido{log.omitted === 1 ? '' : 's'}
          </span>
        )}
        <span className="flex-1" />
        <span className="font-mono text-[10px] tabular-nums text-muted-foreground/70">
          {log.events.length}/{MAX_EVENTS}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar registro de simulación"
          className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <XIcon className="size-3.5" aria-hidden="true" />
        </button>
      </header>

      {vacio ? (
        <p className="px-3 py-4 text-[12.8px] text-muted-foreground">
          Sin eventos de simulación. Iniciá la simulación y acá queda qué se energizó, qué se
          desenergizó y cuándo terminó.
        </p>
      ) : (
        <ol className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-label="Eventos">
          {log.events.map((event) => (
            <Fila key={event.seq} event={event} canLocate={canLocate} onLocate={onLocate} />
          ))}
        </ol>
      )}
    </section>
  );
}
