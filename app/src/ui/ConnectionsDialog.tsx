/**
 * Diálogo «Ver → Tabla de conexiones».
 *
 * Muestra la netlist como las tablas que se dibujan en los planos: una fila por
 * red y una celda por borne. Cada circuito del plano (mando, fuerza…) recibe su
 * propia tabla. Es de sólo lectura; el documento no se toca.
 */

import { useMemo, type JSX } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { CadeRecordModel } from '../model/project.ts';
import {
  buildConnections,
  type ConnectionCircuit,
  type ConnectionCircuitKind,
  type ConnectionRow,
} from '../engine/index.ts';

const KIND_LABEL: Record<ConnectionCircuitKind, string> = {
  mando: 'Circuito de mando',
  fuerza: 'Circuito de fuerza',
  otro: 'Circuito',
};

function circuitTitle(circuit: ConnectionCircuit): string {
  const label = KIND_LABEL[circuit.kind];
  return circuit.supplies.length > 0 ? `${label} · ${circuit.supplies.join(' ')}` : label;
}

/** Una tabla de conexiones: el ancho lo decide la fila con más bornes. */
function ConnectionTable({ rows, title }: { rows: ConnectionRow[]; title: string }): JSX.Element {
  const columns = rows.reduce((max, row) => Math.max(max, row.terminals.length), 0);
  return (
    <div className="overflow-hidden rounded-md border border-border">
      <table className="w-full table-fixed border-collapse font-mono text-xs" aria-label={title}>
        <caption className="sr-only">Redes de «{title}» y bornes conectados a cada una.</caption>
        <tbody>
          {rows.map((row) => (
            <tr key={row.net} data-net={row.net}>
              {Array.from({ length: columns }, (_, index) => {
                const terminal = row.terminals[index];
                return (
                  <td
                    key={index}
                    className="border border-border px-1.5 py-1 align-middle leading-tight break-all"
                  >
                    {terminal?.label ?? ''}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ConnectionsDialog({
  open,
  onOpenChange,
  records,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  records: CadeRecordModel[];
}): JSX.Element {
  // La tabla se arma recién cuando el diálogo se abre: recorrer la netlist de
  // una hoja grande no tiene por qué costar en cada render del editor.
  const circuits = useMemo(() => (open ? buildConnections(records) : []), [open, records]);
  const rowCount = circuits.reduce((total, circuit) => total + circuit.rows.length, 0);
  const terminalCount = circuits.reduce(
    (total, circuit) =>
      total + circuit.rows.reduce((sum, row) => sum + row.terminals.length, 0),
    0,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:w-[min(760px,calc(100vw-2rem))]">
        <DialogHeader>
          <DialogTitle>Tabla de conexiones</DialogTitle>
          <DialogDescription>
            Una fila por red, con los bornes que están unidos. Se lee de arriba hacia abajo,
            como el plano; el riel de retorno queda al final y cada circuito tiene su tabla.
          </DialogDescription>
        </DialogHeader>

        {circuits.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Esta hoja no tiene conexiones para mostrar.
          </p>
        ) : (
          <div className="max-h-[62vh] space-y-5 overflow-auto pr-1">
            {circuits.map((circuit) => {
              const title = circuitTitle(circuit);
              return (
                <section key={circuit.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                      {title}
                    </h3>
                    <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                      {circuit.rows.length} {circuit.rows.length === 1 ? 'red' : 'redes'}
                    </span>
                  </div>
                  <ConnectionTable rows={circuit.rows} title={title} />
                </section>
              );
            })}
          </div>
        )}

        <DialogFooter className="items-center sm:justify-between">
          <span className="text-xs text-muted-foreground">
            {circuits.length} {circuits.length === 1 ? 'circuito' : 'circuitos'} · {rowCount}{' '}
            {rowCount === 1 ? 'red' : 'redes'} · {terminalCount}{' '}
            {terminalCount === 1 ? 'borne' : 'bornes'}
          </span>
          <Button size="sm" variant="ghost" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
