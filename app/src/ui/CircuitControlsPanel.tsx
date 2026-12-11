/**
 * Mandos detectados del circuito de mando.
 *
 * Es una vista: `App` resuelve los registros del dibujo comprometido y pasa
 * filas ya calculadas. Los pulsadores accionan el mismo `activateRecord` que el
 * lienzo; las lámparas son sólo indicación y no se pueden accionar. El estado
 * siempre se dice con palabras —la luz es redundante, nunca la única señal—.
 */
import type { JSX } from 'react';
import { XIcon } from 'lucide-react';

import { cortarTeclaDeAccion } from './VirtualControlsPanel.tsx';

export type CircuitButtonRow = {
  id: number;
  label: string;
  state: string;
  on: boolean;
  usable: boolean;
};

export type CircuitLampRow = {
  id: number;
  label: string;
  lit: boolean;
  color: string | null;
};

type Props = {
  buttons: CircuitButtonRow[];
  lamps: CircuitLampRow[];
  running: boolean;
  onClose: () => void;
  onUse: (id: number) => void;
};

function Lampara({ on, color }: { on: boolean; color: string | null }): JSX.Element {
  return (
    <span
      aria-hidden="true"
      data-lamp-on={on ? 'true' : 'false'}
      data-lamp-color={color ?? undefined}
      className="mando-lampara relative inline-block size-6 shrink-0 rounded-full border-2"
    />
  );
}

export function CircuitControlsPanel({
  buttons,
  lamps,
  running,
  onClose,
  onUse,
}: Props): JSX.Element {
  const total = buttons.length + lamps.length;
  return (
    <section
      aria-label="Mandos del circuito"
      className="mandos-card flex max-h-[28vh] shrink-0 flex-col border-t border-border bg-card text-foreground shadow-chrome-up"
    >
      <header className="flex h-7 shrink-0 items-center gap-2 border-b border-border px-3">
        <h2 className="text-[10px] font-semibold tracking-[0.5px] text-muted-foreground uppercase">
          Mandos del circuito
        </h2>
        <span className="font-mono text-[10px] tabular-nums text-muted-foreground/70">{total}</span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar mandos del circuito"
          className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <XIcon className="size-3.5" aria-hidden="true" />
        </button>
      </header>

      {total === 0 ? (
        <p className="px-3 py-4 text-[12.8px] text-muted-foreground">
          Esta hoja no tiene pulsadores ni lámparas. Los mandos se detectan del dibujo abierto.
        </p>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-2 divide-x divide-border/60 overflow-y-auto overscroll-contain">
          <div role="group" aria-label="Pulsadores e interruptores" className="min-w-0">
            <h3 className="border-b border-border/60 px-3 py-1 text-[10px] font-semibold text-muted-foreground uppercase">
              Mandos
            </h3>
            {buttons.length === 0 ? (
              <p className="px-3 py-2 text-[11.5px] text-muted-foreground">Sin mandos accionables.</p>
            ) : (
              <ol aria-label="Pulsadores e interruptores">
                {buttons.map((row) => (
                  <li key={row.id} className="border-b border-border/60 last:border-b-0">
                    <button
                      type="button"
                      disabled={!row.usable}
                      onClick={() => onUse(row.id)}
                      onKeyDown={cortarTeclaDeAccion}
                      aria-label={`Accionar ${row.label}, ${row.state}`}
                      title={row.usable ? `Accionar ${row.label}` : 'Iniciá la simulación para accionar'}
                      className="mando-fila-boton grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-3 py-1 text-left focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Lampara on={row.on} color={null} />
                      <span className="min-w-0">
                        <span className="block truncate text-[12.8px] text-foreground" title={row.label}>
                          {row.label}
                        </span>
                        <span className="block font-mono text-[11px] tabular-nums text-muted-foreground">
                          {row.state}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div role="group" aria-label="Lámparas" className="min-w-0">
            <h3 className="border-b border-border/60 px-3 py-1 text-[10px] font-semibold text-muted-foreground uppercase">
              Luces
            </h3>
            {lamps.length === 0 ? (
              <p className="px-3 py-2 text-[11.5px] text-muted-foreground">Sin lámparas en esta hoja.</p>
            ) : (
              <ol aria-label="Lámparas">
                {lamps.map((row) => {
                  const detalle = row.color === null
                    ? (row.lit ? 'encendida' : 'apagada')
                    : `${row.color} · ${row.lit ? 'encendida' : 'apagada'}`;
                  return (
                    <li
                      key={row.id}
                      className="flex items-center gap-2 border-b border-border/60 px-3 py-1 last:border-b-0"
                    >
                      <Lampara on={row.lit} color={row.color} />
                      <span className="min-w-0">
                        <span className="block truncate text-[12.8px] text-foreground" title={row.label}>
                          {row.label}
                        </span>
                        <span className="block font-mono text-[11px] tabular-nums text-muted-foreground">
                          {detalle}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      )}

      {!running && total > 0 && (
        <p className="shrink-0 border-t border-border/60 px-3 py-1 text-[11px] text-muted-foreground">
          Iniciá la simulación para accionar los mandos y ver las luces.
        </p>
      )}
    </section>
  );
}