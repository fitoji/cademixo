import type { JSX } from 'react';
import { PlayIcon, SquareIcon } from 'lucide-react';
import { MenubarContent, MenubarGroup, MenubarItem, MenubarMenu, MenubarTrigger } from '@/components/ui/menubar';
import { unlockAudio } from './sound.ts';
import { cn } from '@/lib/utils';

export interface SimulationMenuProps {
  runActive: boolean;
  documentCount: number;
  toggleSimulation: () => void;
  startAllSimulation: () => Promise<void>;
}

export function SimulationMenu({ runActive, documentCount, toggleSimulation, startAllSimulation }: SimulationMenuProps): JSX.Element {
  return (
    <MenubarMenu>
      <MenubarTrigger>Simulación</MenubarTrigger>
      <MenubarContent>
        <MenubarGroup>
          <MenubarItem
            onSelect={toggleSimulation}
            className={cn(
              runActive
                ? 'text-red-600 focus:text-red-700 dark:text-red-400 dark:focus:text-red-300'
                : 'text-green-600 focus:text-green-700 dark:text-green-400 dark:focus:text-green-300'
            )}
          >
            {runActive ? <SquareIcon /> : <PlayIcon />}
            {runActive ? 'Detener simulación' : 'Simular documento'}
            <span className="ml-auto pl-4 font-mono text-[11px] text-muted-foreground">espacio</span>
          </MenubarItem>
          {!runActive && documentCount > 1 && (
            <MenubarItem
              onSelect={() => {
                unlockAudio();
                void startAllSimulation();
              }}
            >
              <PlayIcon />
              Simular todos los documentos
            </MenubarItem>
          )}
        </MenubarGroup>
      </MenubarContent>
    </MenubarMenu>
  );
}
