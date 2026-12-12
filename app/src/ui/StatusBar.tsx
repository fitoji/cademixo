import type { JSX } from 'react';
import type { SimulationResult } from '../engine/index.ts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface StatusBarProps {
  fileName: string;
  dirty: boolean;
  recordCount: number;
  componentCount: number;
  wireCount: number;
  sheetCount: number;
  /** Hay alimentación detectada en el dibujo (`snapshot` no nulo). */
  powered: boolean;
  simulation: Pick<SimulationResult, 'stable' | 'energized'> | null;
  findingCount: number;
  onShowFindings: () => void;
  selectionCount: number;
  zoom: number;
  placing: number | null;
}

/** Barra de estado inferior: archivo, conteos, simulación, avisos, selección y zoom. */
export function StatusBar({
  fileName,
  dirty,
  recordCount,
  componentCount,
  wireCount,
  sheetCount,
  powered,
  simulation,
  findingCount,
  onShowFindings,
  selectionCount,
  zoom,
  placing,
}: StatusBarProps): JSX.Element {
  return (
    <footer className="relative z-10 flex h-[26px] shrink-0 items-center gap-3.5 border-t border-border bg-card px-3 font-mono text-[11px] tabular-nums text-muted-foreground shadow-chrome-up">
      <span className={cn('size-1.5 shrink-0 rounded-full', dirty ? 'bg-warn' : 'bg-wire')} aria-hidden="true" />
      <span>{fileName}</span>
      <span>{recordCount} registros</span>
      <span>{componentCount} componentes</span>
      <span>{wireCount} cables</span>
      <span>
        {sheetCount} hoja{sheetCount === 1 ? '' : 's'}
      </span>
      <span className="flex-1" />
      {powered ? <span>alimentación detectada</span> : <span>sin alimentación en el dibujo</span>}
      {simulation && (
        <Badge variant={simulation.stable ? 'secondary' : 'destructive'} className="h-4 px-1.5 text-[10px]">
          {simulation.stable ? 'simulación estable' : 'oscila'} · {simulation.energized.length}
        </Badge>
      )}
      {findingCount > 0 && (
        <Button variant="destructive" size="xs" className="h-4 px-1.5 text-[10px]" onClick={onShowFindings}>
          {findingCount} aviso{findingCount === 1 ? '' : 's'}
        </Button>
      )}
      {selectionCount > 0 && <span>{selectionCount} seleccionados</span>}
      <span>{Math.round(zoom * 100)}%</span>
      {placing !== null && <span>colocando código {placing} · esc para salir</span>}
    </footer>
  );
}
