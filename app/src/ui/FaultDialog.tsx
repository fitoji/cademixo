import type { JSX } from 'react';
import type { SimulationFault } from '../engine/index.ts';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/** Corte detectado y, si la corrida es de otra pestaña, el nombre de su dueño. */
export interface FaultDialogState {
  fault: SimulationFault;
  source: string | null;
}

/** Destello de pantalla y diálogo de error de un corte de simulación. */
export function FaultDialog({
  faultDialog,
  onClose,
}: {
  faultDialog: FaultDialogState | null;
  onClose: () => void;
}): JSX.Element {
  return (
    <>
      {faultDialog !== null && (
        <div className="fault-flash pointer-events-none fixed inset-0 z-40" aria-hidden="true" />
      )}

      <Dialog open={faultDialog !== null} onOpenChange={(open) => !open && onClose()}>
        <DialogContent aria-describedby="fault-description">
          <DialogHeader>
            <DialogTitle>Error</DialogTitle>
            <DialogDescription id="fault-description">
              {faultDialog?.fault.kind === 'earth'
                ? 'Se ha producido una derivación a tierra'
                : 'Se ha producido un cortocircuito'}
            </DialogDescription>
          </DialogHeader>
          {/* La corrida puede ser de otra pestaña: el corte se atribuye a su
              dueño en vez de aparentar que es del documento visible. */}
          {faultDialog?.source !== null && faultDialog !== null && (
            <p className="text-xs text-foreground">
              en «{faultDialog.source}», que sigue abierto en otra pestaña
            </p>
          )}
          {faultDialog?.fault.shortNode ? (
            <p className="text-xs text-muted-foreground">
              Cruce de conductores en la hoja {faultDialog.fault.shortNode.sheet + 1}
            </p>
          ) : faultDialog && faultDialog.fault.recordIds.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              Registros implicados: {faultDialog.fault.recordIds.join(', ')}
            </p>
          ) : null}
          <DialogFooter>
            <Button onClick={onClose}>Aceptar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
