/**
 * Ventana flotante «Ver → Tabla de conexiones».
 *
 * Muestra la netlist como las tablas que se dibujan en los planos: una fila por
 * red y una celda por borne. Cada circuito del plano (mando, fuerza…) recibe su
 * propia tabla. Es de sólo lectura; el documento no se toca.
 *
 * Es una ventana flotante y no un diálogo modal: sin superposición ni foco
 * bloqueado, así que el usuario puede ver el circuito del lienzo mientras la
 * tabla está abierta.
 */

import { GripHorizontalIcon } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type JSX, type PointerEvent } from 'react';
import { Button } from '@/components/ui/button';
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

const WINDOW_EDGE = 12;
const KEYBOARD_STEP = 16;
const ARROW_OFFSETS: Record<string, readonly [number, number]> = {
  ArrowUp: [0, -KEYBOARD_STEP],
  ArrowDown: [0, KEYBOARD_STEP],
  ArrowLeft: [-KEYBOARD_STEP, 0],
  ArrowRight: [KEYBOARD_STEP, 0],
};

function moveWindow(panel: HTMLDialogElement, left: number, top: number): void {
  const maxLeft = Math.max(WINDOW_EDGE, document.documentElement.clientWidth - panel.offsetWidth - WINDOW_EDGE);
  const maxTop = Math.max(WINDOW_EDGE, window.innerHeight - panel.offsetHeight - WINDOW_EDGE);
  panel.style.left = `${Math.max(WINDOW_EDGE, Math.min(left, maxLeft))}px`;
  panel.style.top = `${Math.max(WINDOW_EDGE, Math.min(top, maxTop))}px`;
  panel.style.right = 'auto';
}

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
  const panelRef = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const id = useId();
  const [announcement, setAnnouncement] = useState('');

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (!open) {
      if (panel.open) panel.close();
      return;
    }
    // Modeless and outside the top layer so existing modal dialogs can still take priority.
    if (!panel.open) panel.show();
    const keepInView = () => {
      const { left, top } = panel.getBoundingClientRect();
      moveWindow(panel, left, top);
    };
    keepInView();
    const resize = new ResizeObserver(keepInView);
    resize.observe(panel);
    window.addEventListener('resize', keepInView);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', keepInView);
    };
  }, [open]);

  const endDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    if (current.moved) setAnnouncement('Tabla de conexiones movida.');
    suppressClick.current = current.moved;
    drag.current = null;
    delete event.currentTarget.dataset.dragging;
  };

  // La tabla se arma recién cuando se abre la ventana: recorrer la netlist de
  // una hoja grande no tiene por qué costar en cada render del editor.
  const circuits = useMemo(() => (open ? buildConnections(records) : []), [open, records]);
  const rowCount = circuits.reduce((total, circuit) => total + circuit.rows.length, 0);
  const terminalCount = circuits.reduce(
    (total, circuit) =>
      total + circuit.rows.reduce((sum, row) => sum + row.terminals.length, 0),
    0,
  );

  return (
    <dialog
      ref={panelRef}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      className="fixed inset-auto top-16 right-3 z-40 m-0 max-h-[min(42rem,calc(100dvh-1.5rem))] w-[min(38rem,calc(100%-1.5rem))] max-w-none flex-col overflow-hidden rounded-lg border border-border bg-background p-0 text-foreground shadow-float open:flex"
      onClose={(event) => {
        if (open && !event.currentTarget.open) onOpenChange(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onOpenChange(false);
      }}
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-border bg-muted/40 px-3 py-2">
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          className="cursor-grab touch-none [-webkit-user-select:none] select-none data-dragging:cursor-grabbing"
          aria-label="Mover tabla de conexiones. Usa las flechas o pulsa para cambiar de lado."
          title="Arrastra o usa las flechas para mover. Pulsa para cambiar de lado."
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary || !panelRef.current) return;
            const { left, top } = panelRef.current.getBoundingClientRect();
            suppressClick.current = false;
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left, top, moved: false };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const current = drag.current;
            const panel = panelRef.current;
            if (!panel || !current || current.id !== event.pointerId) return;
            const dx = event.clientX - current.x;
            const dy = event.clientY - current.y;
            if (!current.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
            current.moved = true;
            event.currentTarget.dataset.dragging = '';
            moveWindow(panel, current.left + dx, current.top + dy);
          }}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
          onClick={(event) => {
            const panel = panelRef.current;
            // A captured pointer can still synthesize a click after dragging.
            if (!panel || (event.detail !== 0 && (suppressClick.current || drag.current?.moved))) return;
            const bounds = panel.getBoundingClientRect();
            const width = document.documentElement.clientWidth;
            const moveLeft = bounds.left + bounds.width / 2 >= width / 2;
            moveWindow(panel, moveLeft ? WINDOW_EDGE : width - bounds.width - WINDOW_EDGE, bounds.top);
            setAnnouncement(moveLeft ? 'Tabla ubicada a la izquierda.' : 'Tabla ubicada a la derecha.');
          }}
          onKeyDown={(event) => {
            const offsets = ARROW_OFFSETS[event.key];
            const panel = panelRef.current;
            if (!offsets || !panel) return;
            event.preventDefault();
            event.stopPropagation();
            const { left, top } = panel.getBoundingClientRect();
            moveWindow(panel, left + offsets[0], top + offsets[1]);
            const moved = panel.getBoundingClientRect();
            if (moved.left !== left || moved.top !== top) setAnnouncement('Tabla de conexiones movida.');
          }}
        >
          <GripHorizontalIcon aria-hidden="true" />
        </Button>
        <h2 id={`${id}-title`} className="min-w-0 flex-1 truncate text-sm font-semibold">
          Tabla de conexiones
        </h2>
        <Button type="button" size="sm" variant="ghost" onClick={() => onOpenChange(false)}>
          Cerrar
        </Button>
      </div>

      <div className="min-h-0 overflow-auto overscroll-contain px-4 py-3">
        <p id={`${id}-description`} className="mb-3 text-xs text-muted-foreground">
          Una fila por red, con los bornes que están unidos. Se lee de arriba hacia abajo,
          como el plano; el riel de retorno queda al final y cada circuito tiene su tabla.
        </p>
        {circuits.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Esta hoja no tiene conexiones para mostrar.
          </p>
        ) : (
          <div className="flex flex-col gap-5">
            {circuits.map((circuit) => {
              const title = circuitTitle(circuit);
              return (
                <section key={circuit.id} className="flex flex-col gap-1.5">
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
      </div>

      <div className="shrink-0 border-t border-border px-4 py-2 text-xs text-muted-foreground">
        {circuits.length} {circuits.length === 1 ? 'circuito' : 'circuitos'} · {rowCount}{' '}
        {rowCount === 1 ? 'red' : 'redes'} · {terminalCount}{' '}
        {terminalCount === 1 ? 'borne' : 'bornes'}
      </div>
      <span className="sr-only" role="status">{announcement}</span>
    </dialog>
  );
}
