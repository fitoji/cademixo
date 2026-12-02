/**
 * Conexiones en el Inspector: la sección con los pares del componente elegido.
 *
 * Es una sección del Inspector, no un tercer panel del lienzo. Lee la selección
 * comprometida —no hay un modelo de selección nuevo— y dibuja lo que la
 * proyección pura ya resolvió: por cada red del aparato, sus bornes y los otros
 * aparatos que la comparten. No infiere corriente, conducción ni estado.
 *
 * Dos reglas de costo y de alcance:
 *
 * - La topología llega ya calculada y recordada por el Inspector, que la arma
 *   con el dibujo comprometido **sólo mientras la sección se ve**. Acá sólo se
 *   filtra por la selección: elegir otro aparato no vuelve a recorrer la
 *   netlist, y la visibilidad del panel nunca es una dependencia de la red del
 *   motor.
 * - Ubicar un par es navegación: cambia de hoja y marca el aparato, nada más. No
 *   selecciona, no acciona y no ensucia el dibujo, ni en edición ni con la
 *   simulación en marcha.
 */

import type { JSX } from 'react';
import { XIcon } from 'lucide-react';

import type { CadeRecordModel } from '../model/project.ts';
import type { ConnectionCircuitKind } from '../sim/connections.ts';
import {
  canLocatePeer,
  connectionsOf,
  peerNote,
  type ComponentConnectionRow,
  type ComponentConnectionsTopology,
} from './component-connection-rows.ts';

type Props = {
  /** Topología del documento comprometido, ya calculada por el Inspector. */
  topology: ComponentConnectionsTopology;
  /** Selección comprometida del editor. */
  selected: readonly CadeRecordModel[];
  /** Oculta la sección por la misma preferencia que la casilla del menú. */
  onHide: () => void;
  /** Lleva el lienzo al aparato del otro lado, en su hoja. */
  onLocate: (recordId: number, sheet: number) => void;
};

const KIND_LABEL: Record<ConnectionCircuitKind, string> = {
  mando: 'Mando',
  fuerza: 'Fuerza',
  otro: 'Circuito',
};

/** Rótulo del aparato: el designador o, si no tiene, su registro. */
function rotulo(designator: string, recordId: number): string {
  return designator === '' ? `#${recordId}` : designator;
}

function Red({
  row,
  componentSheet,
  onLocate,
}: {
  row: ComponentConnectionRow;
  componentSheet: number;
  onLocate: (recordId: number, sheet: number) => void;
}): JSX.Element {
  return (
    <li className="flex flex-col gap-1 border-t border-border/60 px-2 py-1.5 first:border-t-0 first:pt-0">
      <div className="flex items-baseline gap-1.5">
        <span className="font-mono text-[11.5px] text-foreground">{row.pins.join(' · ')}</span>
        <span className="text-[10px] tracking-[0.5px] text-muted-foreground uppercase">
          {KIND_LABEL[row.circuitKind]}
        </span>
      </div>
      {row.peers.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">Sin otros aparatos en esta red.</p>
      ) : (
        <ul className="flex flex-col gap-0.5" aria-label={`Pares del borne ${row.pins.join(', ')}`}>
          {row.peers.map((peer) => {
            const nota = peerNote(peer, componentSheet);
            const destino = peer.identity.kind === 'unico' ? peer.identity : null;
            const ubicable = destino !== null && canLocatePeer(peer);
            return (
              <li key={`${peer.identity.recordId}-${peer.label}-${peer.x},${peer.y}`} className="flex items-baseline gap-1.5">
                <span className="min-w-0 truncate font-mono text-[11.5px] text-foreground" title={peer.label}>
                  {peer.label}
                </span>
                {nota !== null && (
                  <span className="truncate text-[10.5px] text-muted-foreground">{nota}</span>
                )}
                {ubicable && destino ? (
                  <button
                    type="button"
                    onClick={() => onLocate(destino.recordId, destino.sheet)}
                    aria-label={`Ir a ${peer.label}, hoja ${destino.sheet + 1}`}
                    title={`Ir a ${peer.label} en la hoja ${destino.sheet + 1}`}
                    className="ml-auto rounded-sm px-1.5 py-0.5 text-[11px] font-medium text-primary-foreground underline-offset-2 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    Ir
                  </button>
                ) : (
                  <span className="ml-auto text-[10.5px] text-muted-foreground/60">sin ubicación</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

export function ComponentConnectionsPanel({
  topology,
  selected,
  onHide,
  onLocate,
}: Props): JSX.Element {
  // Filtro puro sobre la proyección ya calculada: la selección no reconstruye
  // nada, sólo elige qué componente se lee.
  const state = connectionsOf(topology, selected);

  const cantidad = state.kind === 'conexiones' ? state.component.rows.length : 0;
  const pares = state.kind === 'conexiones'
    ? state.component.rows.reduce((total, row) => total + row.peers.length, 0)
    : 0;

  return (
    <section
      aria-label="Conexiones en el Inspector"
      className="flex flex-col gap-1.5 rounded-md border border-border bg-muted/20 p-2"
    >
      <header className="flex items-center gap-2">
        <h3 className="text-[10px] font-semibold tracking-[0.7px] text-muted-foreground uppercase">
          Conexiones
        </h3>
        {state.kind === 'conexiones' && (
          <span className="font-mono text-[10px] tabular-nums text-muted-foreground/70">
            {cantidad} {cantidad === 1 ? 'red' : 'redes'} · {pares} {pares === 1 ? 'par' : 'pares'}
          </span>
        )}
        <span className="flex-1" />
        <button
          type="button"
          onClick={onHide}
          aria-label="Ocultar conexiones del Inspector"
          title="Ocultar la sección. El Inspector sigue abierto."
          className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <XIcon className="size-3.5" aria-hidden="true" />
        </button>
      </header>

      {state.kind === 'pide-seleccion' && (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">
            Selecciona un componente para ver sus conexiones
          </p>
          {state.ambiguo && (
            <p className="text-[11px] text-muted-foreground">
              El registro de esta pieza aparece más de una vez en el archivo: no se puede saber a
              cuál de las dos pertenece cada borne.
            </p>
          )}
        </div>
      )}

      {state.kind === 'sin-conexiones' && (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">No hay conexiones registradas para este componente</p>
          <p className="text-[11px] text-muted-foreground">
            {rotulo(state.designator, state.recordId)} · hoja {state.sheet + 1}. La tabla de
            conexiones no tiene ninguna red con sus bornes.
          </p>
        </div>
      )}

      {state.kind === 'conexiones' && (
        <>
          <p className="text-[11px] text-muted-foreground">
            {rotulo(state.component.designator, state.component.recordId)} · hoja{' '}
            {state.component.sheet + 1}
          </p>
          <ul className="flex flex-col gap-1.5" aria-label="Redes del componente">
            {state.component.rows.map((row) => (
              <Red key={row.net} row={row} componentSheet={state.component.sheet} onLocate={onLocate} />
            ))}
          </ul>
          <p className="text-[10.5px] text-muted-foreground/80">
            Ubicar mueve la vista al aparato del otro lado: no lo selecciona ni lo acciona.
          </p>
        </>
      )}
    </section>
  );
}
