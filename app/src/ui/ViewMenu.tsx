import type { JSX } from 'react';
import { BookOpenIcon, FileTextIcon, Grid3x3Icon, LayoutTemplateIcon, MagnetIcon, Maximize2Icon, MonitorIcon, MoonIcon, PaletteIcon, PanelsTopLeftIcon, SparklesIcon, SunIcon, SunMediumIcon, Table2Icon } from 'lucide-react';
import { MenubarLabel, MenubarCheckboxItem, MenubarContent, MenubarGroup, MenubarItem, MenubarMenu, MenubarRadioGroup, MenubarRadioItem, MenubarSeparator, MenubarShortcut, MenubarSub, MenubarSubContent, MenubarSubTrigger, MenubarTrigger } from '@/components/ui/menubar';
import { setScope, type PaletteScope } from '../symbols/scope.ts';
import { setSettings, type Settings } from './settings.ts';
import { type Mode, type StyleMode } from './appearance.ts';

export interface ViewMenuProps {
  showGrid: boolean;
  setShowGrid: (value: boolean) => void;
  snap: boolean;
  setSnap: (value: boolean) => void;
  setFitToken: (update: (token: number) => number) => void;
  setSheetFitToken: (update: (token: number) => number) => void;
  hintFit: string;
  openConnections: () => void;
  openShortcuts: () => void;
  settings: Settings;
  setSheetView: (view: 'propiedades' | 'avisos') => void;
  setPropertiesOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  styleMode: StyleMode;
  setStyleMode: (style: StyleMode) => void;
  fixedMode: Mode | null;
  mode: Mode;
  setMode: (mode: Mode) => void;
  scope: PaletteScope;
}

export function ViewMenu({ showGrid, setShowGrid, snap, setSnap, setFitToken, setSheetFitToken, hintFit, openConnections, openShortcuts, settings, setSheetView, setPropertiesOpen, setSettingsOpen, styleMode, setStyleMode, fixedMode, mode, setMode, scope }: ViewMenuProps): JSX.Element {
  return (
    <MenubarMenu>
      <MenubarTrigger>Ver</MenubarTrigger>
      <MenubarContent>
        <MenubarGroup>
          <MenubarCheckboxItem checked={showGrid} onCheckedChange={(checked) => setShowGrid(checked === true)}>
            <Grid3x3Icon />
            Grilla
          </MenubarCheckboxItem>
          <MenubarCheckboxItem checked={snap} onCheckedChange={(checked) => setSnap(checked === true)}>
            <MagnetIcon />
            Snap (paso de 3)
          </MenubarCheckboxItem>
          <MenubarItem onSelect={() => setFitToken((t) => t + 1)}>
            <Maximize2Icon />
            Encuadrar
            <MenubarShortcut>{hintFit}</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => setSheetFitToken((t) => t + 1)}>
            <FileTextIcon />
            Encuadrar hoja
          </MenubarItem>
          <MenubarItem onSelect={openConnections}>
            <Table2Icon />
            Tabla de conexiones
          </MenubarItem>
          <MenubarSub>
            <MenubarSubTrigger>
              <PanelsTopLeftIcon />
              Paneles
            </MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarCheckboxItem
                checked={settings.registroSimulacion}
                onCheckedChange={(checked) => setSettings({ registroSimulacion: checked === true })}
              >
                Registro de simulación
              </MenubarCheckboxItem>
              <MenubarCheckboxItem
                checked={settings.controlesFijados}
                onCheckedChange={(checked) => setSettings({ controlesFijados: checked === true })}
              >
                Controles fijados
              </MenubarCheckboxItem>
              <MenubarCheckboxItem
                checked={settings.controlesDetectados}
                onCheckedChange={(checked) => setSettings({ controlesDetectados: checked === true })}
              >
                Mandos del circuito
              </MenubarCheckboxItem>
              {/* La sección vive dentro del Inspector: marcarla lo abre
                  en su vista de siempre. Cerrar el Inspector no la
                  apaga, y ocultarla no cierra el Inspector. */}
              <MenubarCheckboxItem
                checked={settings.conexionesInspector}
                onCheckedChange={(checked) => {
                  const visible = checked === true;
                  setSettings({ conexionesInspector: visible });
                  if (!visible) return;
                  setSheetView('propiedades');
                  setPropertiesOpen(true);
                }}
              >
                Conexiones en el Inspector
              </MenubarCheckboxItem>
            </MenubarSubContent>
          </MenubarSub>
        </MenubarGroup>
        <MenubarSeparator />
        <MenubarGroup>
          <MenubarItem onSelect={openShortcuts}>
            <BookOpenIcon />
            Atajos
          </MenubarItem>
          <MenubarItem onSelect={() => setSettingsOpen(true)}>
            <PaletteIcon />
            Configuración…
          </MenubarItem>
        </MenubarGroup>
        <MenubarSeparator />
        <MenubarLabel>Estilos</MenubarLabel>
        <MenubarRadioGroup
          value={styleMode}
          onValueChange={(value) => setStyleMode(value as StyleMode)}
        >
          <MenubarRadioItem value="moderno">
            <LayoutTemplateIcon />
            Moderno
          </MenubarRadioItem>
          <MenubarRadioItem value="clasico">
            <MonitorIcon />
            Clásico
          </MenubarRadioItem>
          <MenubarRadioItem value="neon">
            <SparklesIcon />
            Neon
          </MenubarRadioItem>
          <MenubarRadioItem value="clara">
            <SunMediumIcon />
            Clara
          </MenubarRadioItem>
        </MenubarRadioGroup>
        <MenubarSeparator />
        <MenubarLabel>Modo de color</MenubarLabel>
        <MenubarRadioGroup
          value={fixedMode ?? mode}
          onValueChange={(value) => setMode(value as Mode)}
        >
          <MenubarRadioItem value="light" disabled={fixedMode !== null}>
            <SunIcon />
            Modo día
          </MenubarRadioItem>
          <MenubarRadioItem value="dark" disabled={fixedMode !== null}>
            <MoonIcon />
            Modo noche
          </MenubarRadioItem>
        </MenubarRadioGroup>
        <MenubarSeparator />
        <MenubarCheckboxItem
          checked={scope === 'cadesimu'}
          onCheckedChange={(checked) => setScope(checked === true ? 'cadesimu' : 'all')}
        >
          Solo componentes CADe_SIMU
        </MenubarCheckboxItem>
      </MenubarContent>
    </MenubarMenu>
  );
}
