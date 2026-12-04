import { useRef } from 'react';
import type { JSX, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { XIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { DocumentId, OpenDocument } from './open-documents.ts';

export interface DocumentTabsProps {
  /** Documentos abiertos, en orden de pestaña. */
  documents: readonly OpenDocument[];
  activeId: DocumentId | null;
  onSelect: (id: DocumentId) => void;
  onClose: (id: DocumentId) => void;
}

/**
 * Pestañas de documentos abiertos.
 *
 * Cada pestaña es un control etiquetado con el nombre del documento y su
 * marca de cambios sin guardar **con palabras** (no sólo un punto de color).
 * Cerrar es un botón aparte, operable por sí mismo: la pestaña selecciona y
 * sólo el botón de cerrar cierra. Las flechas, Home y End recorren la lista.
 */
export function DocumentTabs({ documents, activeId, onSelect, onClose }: DocumentTabsProps): JSX.Element {
  const list = useRef<HTMLDivElement | null>(null);

  const moveFocus = (event: ReactKeyboardEvent<HTMLDivElement>, next: (index: number, total: number) => number): void => {
    const tabs = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? []);
    const index = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    const target = tabs[next(index, tabs.length)];
    if (!target) return;
    event.preventDefault();
    target.focus();
    const id = target.dataset.documentId;
    if (id !== undefined) onSelect(id);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    switch (event.key) {
      case 'ArrowRight':
        moveFocus(event, (index, total) => (index + 1) % total);
        break;
      case 'ArrowLeft':
        moveFocus(event, (index, total) => (index - 1 + total) % total);
        break;
      case 'Home':
        moveFocus(event, () => 0);
        break;
      case 'End':
        moveFocus(event, (_index, total) => total - 1);
        break;
      default:
        break;
    }
  };

  return (
    <div
      ref={list}
      role="tablist"
      aria-label="Documentos abiertos"
      onKeyDown={onKeyDown}
      className="document-tabs flex h-[28px] min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-[min(var(--radius-sm),4px)] border border-border/70 bg-background/40 px-1"
    >
      {documents.map((doc) => {
        const active = doc.id === activeId;
        const dirty = doc.state.dirty;
        return (
          <div
            key={doc.id}
            className={cn(
              'document-tab flex h-[24px] max-w-[220px] min-w-0 shrink-0 items-center rounded-[min(var(--radius-sm),4px)] border',
              active ? 'border-border bg-card' : 'border-transparent bg-transparent',
            )}
          >
            <button
              type="button"
              role="tab"
              id={`pestana-${doc.id}`}
              data-document-id={doc.id}
              aria-selected={active}
              aria-controls="documento-activo"
              tabIndex={active ? 0 : -1}
              title={doc.name}
              onClick={() => onSelect(doc.id)}
              className={cn(
                'flex h-full min-w-0 items-center gap-1.5 rounded-[min(var(--radius-sm),4px)] px-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span className="document-tab-name truncate font-mono text-[11px]">{doc.name}</span>
              {doc.mode === 'mixo' && (
                <span title="Proyecto cadeMixo" className="document-tab-kind shrink-0 font-mono text-[9px] text-muted-foreground">
                  mixo
                </span>
              )}
              {dirty && (
                <span className="flex shrink-0 items-center gap-1" title="Cambios sin guardar">
                  <span aria-hidden="true" className="document-tab-dirty text-[11px] text-warn">
                    ●
                  </span>
                  <span className="sr-only">sin guardar</span>
                </span>
              )}
            </button>
            <button
              type="button"
              aria-label={`Cerrar ${doc.name}`}
              title={`Cerrar ${doc.name}`}
              onClick={() => onClose(doc.id)}
              className="document-tab-close mr-1 grid size-4 shrink-0 place-items-center rounded-[min(var(--radius-sm),4px)] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <XIcon className="size-3" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
