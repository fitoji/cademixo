import type { JSX } from 'react';
import { MoonIcon, PlayIcon, Redo2Icon, SaveIcon, SquareIcon, SunIcon, Undo2Icon, Volume2Icon, VolumeXIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { parseStyle, type Mode, type StyleMode } from './appearance.ts';
import type { DocumentMode } from './open-documents.ts';
import { setSettings, type Settings } from './settings.ts';
import { unlockAudio } from './sound.ts';

export interface HeaderControlsProps {
  documentMode: DocumentMode;
  canUndo: boolean;
  canRedo: boolean;
  editingLocked: boolean;
  deshacer: () => void;
  rehacer: () => void;
  hintUndo: string;
  hintRedo: string;
  /** Chrome moderno: el botón de simular lleva texto además del icono. */
  floatingChrome: boolean;
  runActive: boolean;
  runName: string;
  toggleSimulation: () => void;
  settings: Settings;
  styleMode: StyleMode;
  setStyleMode: (style: StyleMode) => void;
  fixedMode: Mode | null;
  mode: Mode;
  setMode: (mode: Mode) => void;
  onSave: () => void;
}

/** Controles de la barra: deshacer/rehacer, simular, silencio, tema, modo y guardar. */
export function HeaderControls({
  documentMode,
  canUndo,
  canRedo,
  editingLocked,
  deshacer,
  rehacer,
  hintUndo,
  hintRedo,
  floatingChrome,
  runActive,
  runName,
  toggleSimulation,
  settings,
  styleMode,
  setStyleMode,
  fixedMode,
  mode,
  setMode,
  onSave,
}: HeaderControlsProps): JSX.Element {
  return (
    <>
    {documentMode === 'mixo' && (
      <Badge variant="secondary" className="h-4 shrink-0 px-1.5 text-[10px]">
        cadeMixo
      </Badge>
    )}

    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Deshacer"
          disabled={!canUndo || editingLocked}
          onClick={deshacer}
        >
          <Undo2Icon />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Deshacer ({hintUndo})</TooltipContent>
    </Tooltip>

    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Rehacer"
          disabled={!canRedo || editingLocked}
          onClick={rehacer}
        >
          <Redo2Icon />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Rehacer ({hintRedo})</TooltipContent>
    </Tooltip>

    <Separator orientation="vertical" className="mx-0.5 h-5" />

    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size={floatingChrome ? 'sm' : 'icon-sm'}
          className={cn(
            runActive
              ? 'bg-red-500/15 text-red-700 hover:bg-red-500/25 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300'
              : 'bg-green-500/15 text-green-700 hover:bg-green-500/25 hover:text-green-800 dark:text-green-400 dark:hover:text-green-300'
          )}
          aria-pressed={runActive}
          aria-label={runActive ? 'Detener simulación' : 'Simular'}
          onClick={toggleSimulation}
        >
          {/* En clásico el chrome imita CADe: el control es sólo el icono y el
              rótulo lo da el tooltip + aria-label. En moderno lleva texto.
              Refleja LA CORRIDA, no la pestaña: con A simulando y B a la
              vista, este único control detiene a A. */}
          {floatingChrome ? (
            <>
              {runActive ? <SquareIcon data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}
              {runActive ? 'Detener' : 'Simular'}
            </>
          ) : runActive ? (
            <SquareIcon />
          ) : (
            <PlayIcon />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {runActive
          ? `Detener la simulación de «${runName}» (espacio)`
          : 'Simular el documento seleccionado con la alimentación indicada (espacio)'}
      </TooltipContent>
    </Tooltip>

    {/* S9: mute maestro de todo el sonido, pegado al botón Simular. */}
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-pressed={settings.silenciado}
          aria-label={settings.silenciado ? 'Activar sonido' : 'Silenciar'}
          onClick={() => {
            // El clic es un gesto real: reactivar también desbloquea.
            unlockAudio();
            setSettings({ silenciado: !settings.silenciado });
          }}
        >
          {settings.silenciado ? <VolumeXIcon /> : <Volume2Icon />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{settings.silenciado ? 'Activar sonido' : 'Silenciar'}</TooltipContent>
    </Tooltip>

    <label htmlFor="ui-theme" className="sr-only">Tema visual</label>
    <select
      id="ui-theme"
      name="ui-theme"
      value={styleMode}
      onChange={(event) => setStyleMode(parseStyle(event.currentTarget.value))}
      className="h-7 shrink-0 rounded-md border border-input bg-background px-1.5 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <option value="moderno">Moderno</option>
      <option value="clasico">Clásico</option>
      <option value="neon">Neon</option>
      <option value="clara">Clara</option>
    </select>

    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={
            fixedMode === 'dark'
              ? 'Neon usa modo noche'
              : fixedMode === 'light'
                ? 'Clara usa modo día'
                : mode === 'dark'
                  ? 'Cambiar a modo día'
                  : 'Cambiar a modo noche'
          }
          aria-pressed={fixedMode === null && mode === 'light'}
          disabled={fixedMode !== null}
          onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}
        >
          {fixedMode === 'light' ? <SunIcon /> : fixedMode === 'dark' ? <MoonIcon /> : mode === 'dark' ? <SunIcon /> : <MoonIcon />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {fixedMode === 'dark' ? 'Neon usa modo noche' : fixedMode === 'light' ? 'Clara usa modo día' : mode === 'dark' ? 'Modo día' : 'Modo noche'}
      </TooltipContent>
    </Tooltip>

    <Separator orientation="vertical" className="mx-0.5 h-5" />

    <Button size="sm" onClick={onSave}>
      <SaveIcon data-icon="inline-start" />
      Guardar
    </Button>
    </>
  );
}
