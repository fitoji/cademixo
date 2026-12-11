import type { JSX } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { CloseRequest } from './app-helpers.ts';
import type { CloseChoice } from './save-coordinator.ts';

/** Cierre de una pestaña con cambios: Guardar / Descartar / Cancelar. */
export function CloseRequestDialog({
  closeRequest,
  onDismiss,
  onResolve,
}: {
  closeRequest: CloseRequest | null;
  /** El diálogo se cerró sin elegir (Escape, clic fuera): equivale a no decidir. */
  onDismiss: () => void;
  onResolve: (choice: CloseChoice) => void;
}): JSX.Element {
  return (
    <Dialog
      open={closeRequest !== null}
      onOpenChange={(next) => {
        if (next) return;
        onDismiss();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {closeRequest?.step === 'unconfirmed'
              ? 'La descarga no está confirmada'
              : 'Cerrar con cambios sin guardar'}
          </DialogTitle>
          <DialogDescription>
            {closeRequest?.step === 'unconfirmed'
              ? `El navegador inició la descarga de «${closeRequest.name}», pero no confirma que el archivo se haya escrito. Si descartás el documento, la copia en memoria se pierde y sólo queda esa descarga.`
              : `«${closeRequest?.name ?? ''}» tiene cambios sin guardar. Guardá una copia antes de cerrarlo o descartá esos cambios.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          {closeRequest?.step === 'unconfirmed' ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => onResolve('cancelar')}>
                Volver al documento
              </Button>
              <Button size="sm" onClick={() => onResolve('descartar')}>
                Descartar de todos modos
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="secondary" onClick={() => onResolve('cancelar')}>
                Cancelar
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onResolve('descartar')}>
                Descartar
              </Button>
              <Button size="sm" onClick={() => onResolve('guardar')}>
                Guardar
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
