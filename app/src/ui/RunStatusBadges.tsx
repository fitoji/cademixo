import type { JSX } from 'react';

export interface RunStatusBadgesProps {
  runActive: boolean;
  /** Documento dueño de la corrida (puede no ser el que se mira). */
  runOwnerId: string | null;
  allMode: boolean;
  runName: string;
  /** `true`: ya corre; `false`: arrancando. */
  runStarted: boolean;
  /** Documento cuya falla detuvo el conjunto, o `null`. */
  stoppedBy: string | null;
  stoppedByName: string;
  onAcknowledgeStop: () => void;
}

/**
 * Marcas de la corrida en la barra: a QUÉ documento pertenece, porque la
 * pestaña que simula puede no ser la que se está mirando, y la parada
 * etiquetada por la falla de un documento. Las palabras acompañan al punto:
 * nunca se informa sólo con color.
 */
export function RunStatusBadges({
  runActive,
  runOwnerId,
  allMode,
  runName,
  runStarted,
  stoppedBy,
  stoppedByName,
  onAcknowledgeStop,
}: RunStatusBadgesProps): JSX.Element {
  return (
    <>
      {runActive && (
        <span
          role="status"
          data-run-document={runOwnerId ?? undefined}
          data-run-mode={allMode ? 'all' : 'single'}
          aria-label={`Simulación en curso en «${runName}»`}
          title={`Simulación en curso en «${runName}»`}
          className="flex h-[18px] max-w-[190px] shrink-0 items-center gap-1 rounded-[min(var(--radius-sm),4px)] border border-border bg-muted/70 px-1.5 font-mono text-[10.5px] whitespace-nowrap text-muted-foreground"
        >
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-wire" />
          <span className="shrink-0">{runStarted ? 'simulando' : 'iniciando'}</span>
          <span className="truncate text-foreground">{runName}</span>
        </span>
      )}

      {/* Parada etiquetada (S2): el conjunto se detuvo por la falla de un
          documento concreto. El aviso se descarta; el corte retenido del
          documento queda, porque son cosas distintas. */}
      {stoppedBy !== null && (
        <span
          role="status"
          data-run-stopped-by={stoppedBy}
          aria-label={`La falla de «${stoppedByName}» detuvo el conjunto`}
          title={`La falla de «${stoppedByName}» detuvo el conjunto`}
          className="flex h-[18px] max-w-[240px] shrink-0 items-center gap-1 rounded-[min(var(--radius-sm),4px)] border border-border bg-muted/70 px-1.5 font-mono text-[10.5px] whitespace-nowrap text-muted-foreground"
        >
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-destructive" />
          <span className="truncate text-foreground">{stoppedByName}</span>
          <span className="shrink-0">detuvo el conjunto</span>
          <button
            type="button"
            aria-label="Descartar el aviso de la falla"
            className="shrink-0 rounded-[2px] px-0.5 hover:text-foreground"
            onClick={onAcknowledgeStop}
          >
            ×
          </button>
        </span>
      )}
    </>
  );
}
